const { age, actual, numeric, ratio } = require("./engine.cjs");
const { stamp, journal } = require("../reports/model.cjs");
const fields = {
  strain: "Souche",
  building: "Bâtiment",
  formula: "Formule et version",
  season: "Saison",
  area: "Surface utile (m²)",
  date: "Date de pesée (AAAA-MM-JJ)",
  weights: "Poids individuels (g, séparés par ;)",
  previous: "Pesée précédente (AAAA-MM-JJ)",
  before: "Moyenne précédente (g)",
  litres: "Eau mesurée le jour de pesée (L)",
  soldKg: "Poids vif total vendu (kg)",
  temperature: "Température mesurée (°C)",
  humidity: "Humidité relative (%)",
  incoming: "Transferts entrants cumulés",
  outgoing: "Transferts sortants cumulés",
  culled: "Réformes cumulées hors morts",
  lost: "Disparus cumulés hors morts",
  notes: "Observations et incidents",
};
function sample(text) {
  if (!text?.trim()) return {};
  const values = text
    .split(";")
    .map((x) => numeric(x, "les poids individuels"));
  if (values.some((x) => !x))
    throw Error("Poids individuels strictement positifs requis.");
  const count = values.length,
    mean = values.reduce((s, x) => s + x, 0) / count;
  const uniform =
    (values.filter((x) => Math.abs(x - mean) <= mean * 0.1 + 1e-9).length *
      100) /
    count;
  const cv =
    count > 1
      ? (Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / count) *
          100) /
        mean
      : null;
  return { mean, count, uniform, cv };
}
function reconcile(b, f) {
  const keys = ["incoming", "outgoing", "culled", "lost"];
  const entries = keys.map((k) => numeric(f[k], fields[k], true));
  if (entries.every((v) => v == null)) return null;
  if (f.noTransfers && entries.slice(0, 3).some((v) => v > 0))
    throw Error("Retirez la confirmation d’absence de transferts et réformes.");
  if (entries.includes(null))
    return {
      message:
        "Détail incomplet. Précisez les quatre mouvements, zéro compris.",
    };
  const [incoming, outgoing, culled, lost] = entries;
  const sales = Object.values(b.salesRecords ?? {});
  if (
    ![
      b.received,
      b.deaths,
      b.consumed,
      b.live,
      ...sales.map((x) => x.quantity),
    ].every(Number.isSafeInteger)
  )
    return { message: "Effectifs non vérifiables." };
  const sold = sales.reduce((sum, x) => sum + x.quantity, 0);
  const live =
    b.received +
    incoming -
    b.deaths -
    b.consumed -
    sold -
    outgoing -
    culled -
    lost;
  const gap = live - b.live;
  return {
    live,
    gap,
    sold,
    message:
      "Contrôle indépendant sur ventes datées • " +
      sold +
      " vendus • " +
      live +
      " présents calculés • écart " +
      gap +
      ". Vérifiez les anciennes ventes et les catégories de sorties. Aucun changement au rapport.",
  };
}
function metrics(b, f) {
  const audit = reconcile(b, f);
  const temperature = numeric(f.temperature, fields.temperature),
    humidity = numeric(f.humidity, fields.humidity);
  if (humidity > 100 || temperature > 100)
    throw Error("Vérifiez les unités d’ambiance.");
  if (!f.date && (temperature != null || humidity != null))
    throw Error("Date de mesure requise.");
  const r = actual(b),
    days = age(b),
    { mean, count, uniform, cv } = sample(f.weights);
  const area = numeric(f.area, fields.area),
    soldKg = numeric(f.soldKg, fields.soldKg),
    litres = numeric(f.litres, fields.litres),
    before = numeric(f.before, fields.before);
  if (area === 0 || before === 0 || soldKg === 0 || (soldKg && !r.sold))
    throw Error("Vérifiez la surface, les poids et les ventes.");
  const start = stamp(b.arrivalDate);
  const date = f.date ? stamp(f.date) : null;
  if (
    date != null &&
    (date < start || !days || (date - start) / 86400000 >= days)
  )
    throw Error("Mesure hors de la bande.");
  if ((mean || litres != null || before) && date == null)
    throw Error("Précisez la date de mesure.");
  if (Boolean(f.previous) !== Boolean(before))
    throw Error("Complétez la pesée précédente.");
  const previous = f.previous ? stamp(f.previous) : null;
  if (previous != null && (previous < start || previous >= date))
    throw Error("Vérifiez les dates de pesée.");
  const gmq =
    mean && before ? (mean - before) / ((date - previous) / 86400000) : null;
  const onDay = b.reports?.[f.date]?.sacks;
  const water = ratio(litres, onDay == null ? null : onDay * 50);
  const density =
    mean && days && (date - start) / 86400000 === days - 1
      ? ratio((mean * b.live) / 1000, area)
      : null;
  const closed =
    (!audit || (audit.gap === 0 && audit.sold === r.sold)) &&
    b.archived &&
    b.live === 0 &&
    days &&
    r.sold > 0;
  const ic = closed ? ratio(r.kg, soldKg) : null;
  const records = Object.values(b.reports ?? {});
  const viability =
    closed &&
    records.length === days &&
    records.every((x) => x.deaths != null) &&
    f.noTransfers
      ? 100 - r.mortality
      : null;
  const sales = Object.values(b.salesRecords ?? {}).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const sameDay =
    sales.length === 1 &&
    sales[0].quantity === r.sold &&
    sales[0].date === b.archivedAt?.slice(0, 10);
  const index =
    viability != null && ic && sameDay
      ? (viability * (soldKg / r.sold) * 100) / (days * ic)
      : null;
  const costs = journal(b).filter((x) => x.category === "feed");
  const feedCost =
    closed &&
    r.kg != null &&
    costs.length &&
    costs.every((x) => x.amount != null)
      ? ratio(
          costs.reduce((s, x) => s + x.amount, 0),
          soldKg,
        )
      : null;
  return {
    mean,
    count,
    uniform,
    cv,
    gmq,
    water,
    density,
    ic,
    viability,
    index,
    feedCost,
    audit,
    first: sales[0]?.date,
    last: sales.at(-1)?.date,
  };
}
module.exports = { fields, metrics, sample };

function savePoint(b, f) {
  metrics(b, f);
  if (!f.date || !f.weights?.trim()) return f;
  const point = {
    date: f.date,
    weights: f.weights,
    temperature: f.temperature ?? "",
    humidity: f.humidity ?? "",
    litres: f.litres ?? "",
    notes: f.notes ?? "",
  };
  const series = [...(f.series ?? [])];
  if (!series.length || JSON.stringify(series.at(-1)) !== JSON.stringify(point))
    series.push(point);
  return { ...f, series };
}
function timeline(b, f) {
  const revisions = new Map((f.series ?? []).map((p) => [p.date, p]));
  let last;
  return [...revisions.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => {
      const m = metrics(b, p);
      const day = 1 + (stamp(p.date) - stamp(b.arrivalDate)) / 86400000;
      const gmq = last ? (m.mean - last.mean) / (day - last.day) : null;
      last = { day, ...m };
      return { ...p, ...last, gmq };
    });
}
const targets = {
  sold: "Vendus",
  kg: "Aliment (kg)",
  revenue: "Recettes (FCFA)",
  margin: "Marge (FCFA)",
};
function freeze(quote) {
  const q = { ...quote, kg: quote.sacks == null ? null : quote.sacks * 50 };
  if (!Object.keys(targets).every((k) => Number.isFinite(q[k])))
    throw Error("Calculez un devis complet.");
  return Object.fromEntries(Object.keys(targets).map((k) => [k, q[k]]));
}
function balance(b, f, format) {
  const r = actual(b);
  const lines = [
    b.name +
      " • " +
      b.arrivalDate +
      " • " +
      (b.archived ? "archivée" : "partielle"),
    "Mortalité enregistrée " +
      format(r.mortality) +
      " % • présents " +
      format(b.live),
  ];
  const audit = reconcile(b, f);
  if (audit) lines.push(audit.message);
  const finance = require("../sales/result.cjs").getResult(b);
  const capital =
    b.participants?.length &&
    b.participants.every((p) => Number.isSafeInteger(p.capital))
      ? b.participants.reduce((s, p) => s + p.capital, 0)
      : null;
  lines.push(
    "Capital déclaré " +
      format(capital) +
      " FCFA • charges confirmées " +
      format(finance.chargesConfirmees) +
      " FCFA • postes sans prix " +
      format(finance.chargesSansPrix),
  );
  for (const row of journal(b).filter((x) =>
    ["vet", "heating"].includes(x.category),
  )) {
    lines.push(
      [
        row.date,
        row.label,
        format(row.quantity),
        row.unit,
        format(row.amount) + " FCFA",
      ]
        .filter(Boolean)
        .join(" • "),
    );
  }
  for (const [k, label] of Object.entries(targets)) {
    const gap =
      (!audit || (audit.gap === 0 && audit.sold === r.sold)) &&
      r[k] != null &&
      f.target &&
      b.archived &&
      !b.live
        ? r[k] - f.target[k]
        : null;
    lines.push(
      label +
        " • prévu " +
        format(f.target?.[k]) +
        " • réalisé " +
        format(r[k]) +
        " • écart " +
        format(gap),
    );
  }
  if (!b.archived || b.live)
    lines.push(
      "Bilan provisoire. Vérifiez les sorties et les invendus avant clôture.",
    );
  else if (r.margin == null)
    lines.push(
      "Complétez les rapports et les prix avant de comparer la marge.",
    );
  else if (f.target && (!audit || (audit.gap === 0 && audit.sold === r.sold))) {
    if (r.kg > f.target.kg)
      lines.push(
        "Pour la prochaine bande, contrôler le gaspillage et comparer les poids à âge égal.",
      );
    if (r.revenue < f.target.revenue)
      lines.push(
        "Distinguer volume vendu et prix obtenu avant de revoir les commandes.",
      );
    if (r.margin < f.target.margin)
      lines.push(
        "Réexaminer les charges et la durée de maintien avant la prochaine mise en place.",
      );
  }
  return [
    ...lines,
    ...timeline(b, f).map(
      (x) =>
        x.date +
        " • J" +
        x.day +
        " • " +
        format(x.mean) +
        " g • GMQ " +
        format(x.gmq) +
        " g/j • eau " +
        format(x.water) +
        " L/kg • " +
        (x.temperature || "—") +
        " °C • " +
        (x.humidity || "—") +
        " % • " +
        x.notes,
    ),
    f.notes || "",
  ];
}
Object.assign(module.exports, {
  reconcile,
  savePoint,
  timeline,
  freeze,
  balance,
});
