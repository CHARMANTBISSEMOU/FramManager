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
  notes: "Observations de clôture",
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
function metrics(b, f) {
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
  const closed = b.archived && b.live === 0 && days && r.sold > 0;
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
    first: sales[0]?.date,
    last: sales.at(-1)?.date,
  };
}
module.exports = { fields, metrics, sample };
