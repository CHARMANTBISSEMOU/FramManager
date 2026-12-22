const kb = require("./knowledge.cjs"),
  { actual } = require("./engine.cjs");
const format = (x) =>
  x == null ? "inconnu" : Number(x.toFixed(2)).toLocaleString("fr-FR");
function compare(rows) {
  const options = rows.filter(
    (x) =>
      !x.error &&
      x.margin != null &&
      x.timeline &&
      x.days &&
      x.kg > 0 &&
      !x.missing.length,
  );
  if (options.length < 2)
    return "Comparaison suspendue. Complétez au moins deux scénarios, dates, poids et trésorerie compris.";
  const viable = options.filter((x) => x.timeline.withReserve === 0);
  if (!viable.length)
    return "Chaque scénario complet nécessite un financement supplémentaire pour préserver la réserve.";
  const [best, second] = viable.sort((a, b) => b.margin - a.margin);
  return (
    "Parmi les options finançables, " +
    best.slot +
    " présente une marge de " +
    format(best.margin) +
    " FCFA sur " +
    best.days +
    " jours" +
    (second
      ? " soit " +
        format(best.margin - second.margin) +
        " FCFA de plus que " +
        second.slot
      : "") +
    ". " +
    (best.margin <= 0 ? "Aucune marge positive parmi ces options. " : "") +
    "Classement selon les hypothèses saisies. Vérifiez durée, souche, invendus et équilibre nutritionnel."
  );
}
function respond({
  question,
  history = [],
  scenarios = [],
  slot,
  band,
  remote,
}) {
  history = history.filter((turn) => !turn.slot || turn.slot === slot);
  const candidates = kb.search(question, history);
  if (remote?.lesson && kb.clinical(question))
    throw Error("Orientation clinique locale uniquement");
  const sources = remote
    ? kb.validate(remote, kb.cards)
    : candidates.slice(0, 2);
  const q = scenarios.find((x) => x.slot === slot);
  const facts = require("./sensitivity.cjs").analyse(
    remote?.plan,
    question,
    scenarios,
    format,
  );
  if (band && sources.length) {
    try {
      const r = actual(band);
      facts.push(
        "Rapports • " +
          band.name +
          " • " +
          r.coverage +
          " jours renseignés, " +
          format(r.mortality) +
          " % de mortalité enregistrée, " +
          format(r.kg) +
          " kg d’aliment, " +
          format(r.sold) +
          " ventes. " +
          (band.archived ? "Bande clôturée." : "Données partielles."),
      );
    } catch {
      facts.push("Rapports incomplets.");
    }
  }
  const ids = sources.map((x) => x.id);
  if (q && ids.some((x) => ["cost", "market", "feed"].includes(x))) {
    facts.push(
      "Simulation " +
        slot +
        " • marge " +
        format(q.margin) +
        " FCFA, déficit " +
        format(q.timeline?.need) +
        " FCFA, IC " +
        format(q.ic) +
        ".",
    );
    if (scenarios.filter((s) => s.margin != null).length > 1)
      facts.push(compare(scenarios));
  }
  if (kb.clinical(question))
    facts.unshift(
      "Demandez un avis vétérinaire. En cas de détresse ou de mortalité brutale, contactez immédiatement un vétérinaire et ouvrez la consultation en Pharmacie.",
    );
  if (q?.timeline && ids.includes("cost")) {
    const { minimum, need, withReserve } = q.timeline;
    facts.push(
      "Le " +
        minimum.day +
        ", le solde descend à " +
        format(minimum.balance) +
        " FCFA. " +
        (need > 0 && q.margin > 0
          ? "Les recettes attendues arrivent trop tard pour financer tous les paiements, même avec une marge positive. "
          : "") +
        "Pour préserver la réserve, il faut financer " +
        format(withReserve) +
        " FCFA.",
    );
  }
  const follow = sources.find((x) => x.id === remote?.follow) ?? sources[0];
  return {
    question,
    slot,
    lessonSource: remote?.follow,
    lesson: remote?.lesson,
    at: new Date().toISOString(),
    mode: remote?.unsupported
      ? "Hors du référentiel"
      : remote
        ? "Sélection IA contrôlée"
        : "Recherche documentaire locale",
    facts,
    refs: sources.map((x) => ({
      id: x.id,
      revision: x.revision,
      claim: x.summary,
      citation: kb.cite(x),
    })),
    follow:
      remote?.lesson?.question ??
      (q?.missing?.length && ids.includes("cost")
        ? "Quelle valeur retenir pour « " + q.missing[0] + " » ?"
        : (follow?.follow ??
          "Je manque de références pertinentes. Précisez la souche, le marché, l’alimentation ou le bâtiment.")),
    section: follow?.section,
  };
}
function client({
  url,
  auth,
  fetchImpl = globalThis.fetch,
  timeout = 12000,
  local = false,
} = {}) {
  return async function send({
    question,
    org,
    farm,
    band,
    history = [],
    signal,
  }) {
    if (
      !url ||
      !(
        /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url) ||
        (local && /^http:\/\/127\.0\.0\.1:\d+$/.test(url))
      )
    )
      throw Error("Service non configuré");
    const epoch = auth.getSessionVersion(),
      user = auth.getCurrentUser();
    if (!user?.emailVerified || signal?.aborted)
      throw Error("Connexion requise");
    const ctrl = new AbortController(),
      cancel = () => ctrl.abort(),
      timer = setTimeout(cancel, timeout);
    signal?.addEventListener("abort", cancel);
    try {
      const token = await auth.getIdToken();
      if (epoch !== auth.getSessionVersion() || ctrl.signal.aborted)
        throw Error("Session terminée");
      const result = await fetchImpl(url + "/v1/dialogue", {
        method: "POST",
        redirect: "error",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({
          question,
          org,
          farm,
          band,
          previous: history.slice(-2).flatMap((x) => x.refs.map((r) => r.id)),
        }),
      });
      if (!result.ok) throw Error("Service indisponible");
      const value = await result.json();
      if (ctrl.signal.aborted || epoch !== auth.getSessionVersion())
        throw Error("Session terminée");
      kb.validate(value, kb.cards);
      return value;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  };
}
module.exports = { respond, compare, client };
