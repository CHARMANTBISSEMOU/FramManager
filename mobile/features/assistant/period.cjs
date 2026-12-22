const { stamp } = require("../reports/model.cjs");
// Treat each completed flock as one observation regardless of scale.
function market(bands, end) {
  stamp(end);
  const observations = [];
  for (const band of bands) {
    if (!band.archived || band.live !== 0 || band.type !== "Poulets de chair")
      continue;
    const sales = Object.values(band.salesRecords ?? {}).filter(
      (x) =>
        x.date < end &&
        x.date.slice(5, 7) === end.slice(5, 7) &&
        Number.isSafeInteger(x.net) &&
        x.net >= 0 &&
        Number.isSafeInteger(x.quantity) &&
        x.quantity > 0,
    );
    if (!sales.length) continue;
    const heads = sales.reduce((s, x) => s + x.quantity, 0);
    observations.push({
      price: sales.reduce((s, x) => s + x.net, 0) / heads,
      heads,
      years: sales.map((x) => x.date.slice(0, 4)),
    });
  }
  const years = new Set(observations.flatMap((x) => x.years)).size;
  const prices = observations.map((x) => x.price).sort((a, b) => a - b);
  const count = prices.length;
  const median =
    count >= 3 && years >= 2
      ? Math.round(
          (prices[Math.floor((count - 1) / 2)] +
            prices[Math.floor(count / 2)]) /
            2,
        )
      : null;
  if (median == null) return { count, years, median };
  const sold = observations.map((x) => x.heads).sort((a, b) => a - b);
  return {
    count,
    years,
    median,
    low: Math.floor(prices[0]),
    high: Math.ceil(prices.at(-1)),
    volume: Math.round(
      (sold[Math.floor((count - 1) / 2)] + sold[Math.floor(count / 2)]) / 2,
    ),
  };
}
function html(title, lines) {
  const escape = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return (
    '<!doctype html><html lang="fr"><meta charset="utf-8"><style>body{font:15px/1.55 sans-serif;margin:36px;color:#18384b}p{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>' +
    escape(title) +
    "</h1>" +
    lines.map((x) => "<p>" + escape(x) + "</p>").join("") +
    "</html>"
  );
}
module.exports = { market, html };
