"use strict";
const { actual, age, ratio, numeric } = require("./engine.cjs");
const { reconcile, fields } = require("./measures.cjs");
const { journal, addDays } = require("../reports/model.cjs");
const { getResult } = require("../sales/result.cjs");

// No database lookup here. The caller supplies only the authorised farm's
// current classification. Never substitute a current price for a report cost.
function families(b, categories, format) {
  if (!categories) return [];
  const totals = new Map();
  for (const row of journal(b)) {
    if (row.category !== "vet") continue;
    const product = b.reports[row.date].products.find(
      (x) => x.id === row.productId,
    );
    const key = categories.get(product?.catalogId) || "Non classé";
    const group = totals.get(key) || { cost: 0, missing: 0 };
    if (Number.isSafeInteger(row.amount)) group.cost += row.amount;
    else group.missing++;
    totals.set(key, group);
  }
  if (!totals.size) return [];
  return [
    "Pharmacie • catégories actuelles, dépenses des rapports déjà incluses si chiffrées",
    ...Array.from(
      totals,
      ([name, x]) =>
        name +
        " • " +
        (x.missing
          ? "coût incomplet, lignes sans prix " + x.missing
          : format(x.cost) + " FCFA"),
    ),
    "Ces dépenses ne prouvent aucune efficacité et ne justifient aucun traitement.",
  ];
}

function compareBand(b, data, q, categories, format) {
  if (!b.archived || b.live !== 0)
    return [
      "Bande partielle ou sujets restants. Attendez la clôture pour comparer.",
    ];
  const r = actual(b),
    days = age(b),
    audit = reconcile(b, data);
  const sales = Object.values(b.salesRecords ?? {});
  const lines = families(b, categories, format);
  if (
    !days ||
    !(r.sold > 0) ||
    (audit && (audit.gap !== 0 || audit.sold !== r.sold)) ||
    !sales.length ||
    sales.some(
      (x) =>
        !Number.isSafeInteger(x.quantity) ||
        x.quantity <= 0 ||
        !x.date ||
        x.date < b.arrivalDate ||
        x.date > b.archivedAt.slice(0, 10),
    ) ||
    sales.reduce((s, x) => s + x.quantity, 0) !== r.sold
  )
    return [
      ...lines,
      "Ventes datées absentes ou effectifs à rapprocher. Comparaison suspendue.",
    ];
  const reports = Object.values(b.reports ?? {}).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const covered =
    reports.length === days &&
    reports.every((x, i) => x.date === addDays(b.arrivalDate, i));
  const verified = (key) =>
    covered &&
    reports.every((x) => Number.isSafeInteger(x[key]) && x[key] >= 0) &&
    reports.reduce((s, x) => s + x[key], 0) === b[key];
  const deaths = verified("deaths") && b.received > 0;
  const feed =
    covered && reports.every((x) => Number.isFinite(x.sacks) && x.sacks >= 0)
      ? r.kg
      : null;
  const kg = numeric(data.soldKg, fields.soldKg);
  const feedMissing =
    feed > 0 &&
    !journal(b).some((x) => x.category === "feed" && x.amount != null);
  const costs =
    r.margin == null || feed == null || feedMissing
      ? null
      : getResult(b).chargesConfirmees;
  const margin = costs == null ? null : r.margin;
  const expectedFeed = q.sacks == null ? null : q.sacks * 50;
  const pair = (label, observed, expected) => {
    const delta =
      observed == null || expected == null ? null : expected - observed;
    lines.push(
      label +
        " • " +
        format(observed) +
        " → " +
        format(expected) +
        (delta == null
          ? ""
          : " • écart " + (delta > 0 ? "+" : "") + format(delta)),
    );
  };
  lines.push(
    "Rapports et ventes → hypothèses du projet • écart = projet moins historique",
  );
  pair("Durée (jours)", days, q.days);
  pair("Sujets vendus", r.sold, q.sold);
  pair(
    "Part vendue (%)",
    ratio(100 * r.sold, b.received),
    ratio(q.sold == null ? null : 100 * q.sold, q.initial),
  );
  lines.push(
    "Mortalité observée • " +
      (deaths ? format(r.mortality) + " %" : "relevés incomplets") +
      ". La part non vendue prévue ne mesure pas la mortalité.",
  );
  pair(
    "Aliment par poussin reçu (kg)",
    ratio(feed, b.received),
    ratio(expectedFeed, q.initial),
  );
  pair("Poids vif par vendu (kg)", ratio(kg, r.sold), ratio(q.kg, q.sold));
  pair("Aliment par kg vif vendu (kg)", ratio(feed, kg), q.ic);
  for (const [label, value, planned] of [
    ["Recettes", r.revenue, q.revenue],
    ["Charges", costs, q.cost],
    ["Marge", margin, q.margin],
  ]) {
    pair(
      label + " par vendu (FCFA)",
      ratio(value, r.sold),
      ratio(planned, q.sold),
    );
    pair(label + " par kg vif (FCFA)", ratio(value, kg), ratio(planned, q.kg));
  }
  pair("Marge totale (FCFA)", margin, q.margin);
  if (
    margin != null &&
    q.margin != null &&
    q.sold > 0 &&
    q.revenue != null &&
    q.cost != null
  ) {
    const volume = ((q.sold - r.sold) * margin) / r.sold;
    const price = q.revenue - (q.sold * r.revenue) / r.sold;
    const expense = (q.sold * costs) / r.sold - q.cost;
    lines.push(
      "Comment lire l’écart de marge ? À marge historique par vendu constante, le changement de volume représente " +
        format(volume) +
        " FCFA. Sur le volume du projet, la variation de recette par vendu représente " +
        format(price) +
        " FCFA et celle des charges par vendu " +
        format(expense) +
        " FCFA. Ces trois contributions sont comptables. Vérifiez notamment les poids et les débouchés.",
    );
  }
  if (b.feedCostMode === "manual")
    lines.push(
      "Les charges historiques incluent les achats manuels d’aliment. Vérifiez les stocks reportés avant de les comparer aux consommations du projet.",
    );
  if (!kg)
    lines.push(
      "Renseignez le poids vif total vendu dans les mesures pour comparer au kilo.",
    );
  if (costs == null)
    lines.push(
      "Vérifiez les rapports et les postes sans prix avant de comparer les marges.",
    );
  if (days !== q.days)
    lines.push(
      "Durées différentes ou inconnues. Examinez les jours supplémentaires avant de comparer la consommation.",
    );
  else if (
    feed != null &&
    deaths &&
    b.received > 0 &&
    q.initial &&
    expectedFeed != null
  ) {
    const benchmark = (feed * q.initial) / b.received;
    lines.push(
      "À consommation identique par poussin reçu, il faudrait " +
        format(benchmark) +
        " kg pour " +
        format(q.initial) +
        " poussins. Écart du projet • " +
        format(expectedFeed - benchmark) +
        " kg. Vérifiez la souche, le poids visé et les pertes avant de modifier les quantités.",
    );
  }
  return lines;
}
module.exports = { compareBand };
