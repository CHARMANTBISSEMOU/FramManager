const { references, numeric } = require("./engine.cjs");
const { stamp } = require("../reports/model.cjs");
const questions = {
  symptoms: "Signes et comportement",
  since: "Depuis quand ?",
  affected: "Nombre atteint",
  breathing: "Respiration",
  droppings: "Fientes",
  changes: "Changements récents (eau, aliment, ambiance)",
  follow: "Évolution",
  confirmed: "Conclusion du vétérinaire et protocole suivi",
};
const alerts = [
  "Mortalité brutale",
  "Détresse respiratoire",
  "Contagion suspectée",
  "Aggravation ou absence d’amélioration",
];
function orient(form, band) {
  const reports = Object.values(band.reports ?? {}).sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const recent = reports.slice(0, 3);
  const marked = alerts.filter((k) => form[k]);
  const urgent =
    marked.length > 0 ||
    recent.some((x) => x.deaths > 0) ||
    /mort|meur|respir|étouff|contagi|aggrav|empir|sans amélioration|pas d.amélioration|décès|suffoqu/i.test(
      [form.symptoms, form.follow, form.breathing].join(" "),
    );
  const missing = Object.keys(questions)
    .filter(
      (k) => k !== "confirmed" && (!form[k]?.trim() || form[k] === "Inconnu"),
    )
    .map((k) => questions[k]);
  return {
    urgent,
    basis:
      "Signal de prudence local v2, non validé cliniquement. Une mortalité positive dans un des trois derniers rapports suffit à déclencher une alerte. Aucun diagnostic.",
    marked,
    missing,
    source: references.health,
    message: urgent
      ? "Contactez immédiatement un vétérinaire. En cas de suspicion contagieuse, prévenez aussi les services vétérinaires."
      : "Urgence indéterminée. Demandez un avis vétérinaire. Si mortalité brutale, détresse respiratoire ou aggravation, contactez-le immédiatement.",
    hypothesis: [
      recent.length >= 2 &&
      recent[0].sacks != null &&
      recent[1].sacks != null &&
      recent[0].sacks < recent[1].sacks
        ? "Moins de sacs au dernier rapport. Vérifiez la durée couverte, l’effectif restant et l’accès à l’eau et à l’aliment avant de conclure à une baisse de consommation individuelle."
        : "",
      form.changes && form.changes !== "Inconnu"
        ? "Comparez la date du changement déclaré au début des signes. La chronologie seule ne prouve pas la cause."
        : "",
      urgent
        ? "Une origine infectieuse ne peut être exclue sans examen professionnel."
        : "",
      "Un changement d’ambiance ou d’alimentation et une maladie peuvent donner des signes similaires. Notez les changements et faites examiner la bande. Aucun diagnostic ni traitement proposé.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
function reminder(form, b) {
  if (
    !form.agreement ||
    !["origin", "version", "professional", "event", "due", "approved"].every(
      (k) => form[k]?.trim(),
    )
  )
    throw Error(
      "Renseignez le protocole, sa version et l’accord du vétérinaire.",
    );
  if (stamp(form.due) < Math.max(stamp(form.approved), stamp(b.arrivalDate)))
    throw Error("Échéance antérieure à l’accord ou à l’arrivée.");
  if (b.archived) throw Error("Bande terminée");
  return Object.fromEntries(
    [
      "origin",
      "version",
      "professional",
      "event",
      "due",
      "approved",
      "agreement",
    ].map((k) => [k, form[k]]),
  );
}
function record(form, b) {
  const n =
    form.affected === "Inconnu"
      ? null
      : numeric(form.affected, questions.affected, true);
  if (n > b.received) throw Error("Nombre atteint supérieur aux entrées.");
  return { form, at: new Date().toISOString(), assessment: orient(form, b) };
}
function answer(question, q) {
  const ask = question.toLowerCase();
  if (/sant|malad|mort|perte|dose|trait|vacc|antib|diarr|respir/.test(ask))
    return (
      "Consultez un vétérinaire et ouvrez Pharmacie › Vétérinaire IA. En cas de mortalité soudaine ou de détresse, contactez-le immédiatement. " +
      references.health
    );
  if (/aliment|formule|conversion/.test(ask))
    return (
      "Comparez à âge et souche semblables. IC = kg consommés / kg vifs vendus. IC prévu : " +
      (q?.ic?.toFixed(2) ?? "complétez les quantités et le poids") +
      ". Un prix bas ne garantit pas l’équilibre nutritionnel. Calcul local v1."
    );
  if (/effectif|combien de poussins|capacité/.test(ask))
    return q?.plan
      ? q.plan.count +
          " poussins retenus, avec " +
          q.plan.free +
          " FCFA libres après réserve. Le maximum tient compte des sacs entiers, des places et des débouchés saisis."
      : q?.error ||
          "À l’étape Projet, choisissez Calculer l’effectif selon mon budget puis précisez les charges et les phases alimentaires.";
  if (/budget|capital|trésor/.test(ask))
    return (
      "Besoin supplémentaire = déficit cumulé maximal après capital. " +
      (q?.timeline
        ? q.timeline.need + " FCFA. "
        : "Précisez dates, paiements et ventes. ") +
      references.economy
    );
  if (/vente|marge|rentab|prix|bilan/.test(ask))
    return (
      "Marge = ventes acquises moins charges imputées. " +
      (q?.margin != null
        ? q.margin + " FCFA prévus. "
        : "Chiffrez aliment, autres charges et ventes. ") +
      "Après clôture, vérifiez invendus et prix manquants. " +
      references.economy
    );
  return "Réponse locale indisponible. Essayez « Quel budget ? », « Comparer les formules » ou « Quelle marge ? ». Aucun effet saisonnier supposé.";
}
// Only a fixed topic may cross this interface. Never render generated advice.
async function topicHint(topic, provider = null) {
  const topics = ["budget", "formule", "marge"];
  if (!provider || !topics.includes(topic)) return null;
  let timer;
  try {
    const hint = await Promise.race([
      provider.suggest(topic),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 1500);
      }),
    ]);
    return topics.includes(hint) ? hint : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
module.exports = {
  questions,
  alerts,
  orient,
  record,
  reminder,
  answer,
  topicHint,
};
