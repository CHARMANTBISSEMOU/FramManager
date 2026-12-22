const { numeric } = require("./engine.cjs");
const { stamp } = require("../reports/model.cjs");
const { profile } = require("../inventory/profile.cjs");
const {
  availableMilli,
  applicableVetPrice,
} = require("../inventory/model.cjs");
// A logistical snapshot for a single event. No administration or stock mutation.
function supply(plan, inventory, today) {
  if (!plan.itemId) return null;
  const item = inventory.items.find((x) => x.id === plan.itemId && !x.archived);
  if (!item || item.unit !== plan.unit)
    throw Error("Produit ou unité modifiés. Vérifiez la fiche.");
  const requested = numeric(plan.quantity, "la quantité totale du protocole");
  if (!requested) throw Error("Recopiez la quantité totale prévue.");
  stamp(plan.due);
  const available = availableMilli(inventory, item.id, today) / 1000;
  const expiry = profile(item).expiry;
  let warning = "";
  if (!expiry) warning = "Péremption inconnue";
  else
    try {
      if (stamp(expiry) <= Math.max(stamp(plan.due), stamp(today)))
        warning = "Péremption atteinte à cette date";
    } catch {
      warning = "Péremption invalide";
    }
  const missing =
    warning && available > 0
      ? null
      : Math.max(0, Math.round((requested - available) * 1000) / 1000);
  const price = applicableVetPrice(item, today);
  const packs =
    missing != null && price?.packaging
      ? Math.ceil(missing / price.packaging.capacity)
      : null;
  const cost =
    missing === 0
      ? 0
      : missing == null || !price
        ? null
        : Math.ceil((packs ?? missing) * price.amount);
  return {
    today,
    name: item.name,
    unit: item.unit,
    requested,
    available,
    missing,
    packs,
    cost: Number.isSafeInteger(cost) ? cost : null,
    warning,
  };
}
module.exports = { supply };
