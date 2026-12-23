const { stamp, addDays } = require("../reports/model.cjs");
const stock = require("../inventory/model.cjs"),
  feed = require("../feed/model.cjs");
function split({ start, end, delay, out, revenue }, rows = []) {
  const events = [];
  let paid = out,
    received = revenue;
  for (const row of rows) {
    stamp(row.date);
    const amount = Number(row.amount);
    if (
      !/^\d+$/.test(row.amount) ||
      !Number.isSafeInteger(amount) ||
      amount <= 0
    )
      throw Error("Montant de tranche invalide.");
    if (row.advance && (!row.incoming || row.date >= end))
      throw Error("Un acompte doit précéder la vente.");
    if (row.incoming) {
      if (row.date < end && !row.advance)
        throw Error("Identifiez cet encaissement comme acompte.");
      received -= amount;
    } else {
      if (row.date < start) throw Error("Paiement avant le début.");
      paid -= amount;
    }
    if (paid < 0 || received < 0)
      throw Error("Les tranches dépassent le total prévu.");
    events.push([row.date, row.incoming ? amount : -amount]);
  }
  return [...events, [start, -paid], [addDays(end, delay), received]];
}
function tariffs(state, orgId, farmId, date) {
  if (!date) return [];
  try {
    stamp(date);
  } catch {
    return [];
  }
  const rows = [];
  if (stock.canRead(state, orgId, farmId, "feed")) {
    const data = stock.list(state, orgId, farmId, "feed");
    for (const item of data.items.filter(
      (x) => !x.archived && x.unit === "sac",
    )) {
      const price = stock.priceAt(item, date);
      rows.push({
        name: item.name + " • ferme • " + (price?.effectiveDate ?? date),
        amount: price?.amount,
        available: stock.availableMilli(data, item.id) / 1000,
      });
    }
  }
  for (const store of feed.mine(state))
    for (const formula of store.formulas) {
      try {
      if (formula.recipe || formula.priceStages || (store.tariffs??[]).some(t=>t.formulaId===formula.id)) {
        const row = require("./formula.cjs").current(store, formula, date);
        if (row) rows.push(row);
        continue;
      }
      const price = feed.quote(store, formula.id, date);
      if (price)
        rows.push({
          name:
            store.name +
            " • " +
            formula.name +
            " • version " +
            price.version.effectiveDate +
            " • tarif au " +
            date,
          amount: price.amount,
          missing: price.missing,
        });
      } catch {
        rows.push({name:store.name+" • "+formula.name,unavailable:"Tarif historique non exploitable. Vérifiez la formule dans le Magasin ou utilisez une estimation manuelle."});
      }
    }
  return rows;
}
module.exports = { split, tariffs };
