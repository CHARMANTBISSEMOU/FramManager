const { stamp, addDays } = require("../reports/model.cjs");
const prompts = [
  [
    "strain",
    "Quelle souche le couvoir vous propose-t-il ?",
    ["Ross", "Cobb", "Hubbard Premium", "Inconnue"],
    "Ne transposez pas les objectifs d’une autre souche.",
  ],
  ["supplier", "Quel couvoir et quelle référence exacte ?"],
  ["zone", "Dans quelle zone climatique se trouve la ferme ?"],
  ["building", "Quel bâtiment sera utilisé ?"],
  [
    "air",
    "Comment est renouvelé l’air ?",
    ["Ouvert", "Ventilation mécanique", "Mixte", "Inconnu"],
  ],
  [
    "water",
    "L’eau est-elle disponible en continu ?",
    ["Oui", "Non", "Inconnu"],
  ],
  ["litter", "Quel est l’état de la litière ?", ["Sèche", "Humide", "Inconnu"]],
  [
    "fuel",
    "Quelle énergie est disponible ?",
    ["Bois", "Gaz", "Électricité", "Autre"],
    "Comparez disponibilité, coût et solution de secours.",
  ],
  [
    "heater",
    "Quel type d’appareil est prévu ?",
    ["Radiant", "Air chaud", "Autre"],
    "Le radiant est un appareil. Sa source d’énergie dépend de la notice. Faites vérifier l’installation.",
  ],
  ["backup", "Quelle solution de secours en cas de rupture ?"],
  ["days", "Combien de jours de chauffage prévoyez-vous ?"],
  ["unit", "Quelle unité de combustible achetez-vous ?"],
  ["quantity", "Combien d’unités pour toute la période ?"],
  ["price", "Quel prix par unité en FCFA ?"],
  [
    "prevention",
    "Quelles mesures sont prévues ?",
    ["Eau contrôlée", "Accès limité", "Nettoyage", "Suivi vétérinaire"],
    "Cochez uniquement les mesures confirmées.",
  ],
  ["protocol", "Quelle référence de protocole a validé le vétérinaire ?"],
  ["health", "Quel budget sanitaire reste à payer (FCFA) ?"],
  [
    "channel",
    "À qui vendrez-vous ?",
    ["Collecteur", "Détail", "Restauration", "Marché"],
  ],
  ["orders", "Combien de sujets font l’objet de commandes fermes ?"],
  ["pace", "Combien de sujets pouvez-vous vendre chaque jour ?"],
  ["season", "Quelle période de vente ciblez-vous ?"],
  ["risk", "Quelles incertitudes doivent encore être levées ?"],
];
function number(raw, label, decimal = false) {
  const s = String(raw ?? "")
    .trim()
    .replace(",", ".");
  if (!(decimal ? /^\d+(\.\d{1,3})?$/ : /^\d+$/).test(s) || +s > 1e9)
    throw Error("Vérifiez " + label);
  return +s;
}
function extras(p = {}) {
  const heat =
    p.quantity || p.price
      ? Math.round(
          number(p.quantity, "la quantité de combustible", true) *
            number(p.price, "le prix du combustible"),
        )
      : null;
  const health = p.health ? number(p.health, "le budget sanitaire") : null;
  const total = (heat ?? 0) + (health ?? 0);
  if (!Number.isSafeInteger(total)) throw Error("Budget hors limites");
  return { heat, health, total };
}
function lines(p = {}) {
  return prompts
    .filter(([key]) => p[key]?.length)
    .map(
      ([key, label]) =>
        label + " " + (Array.isArray(p[key]) ? p[key].join(", ") : p[key]),
    );
}
function batches(form) {
  if (!form.lots?.length) return null;
  const rows = form.lots
    .map((r, i) => {
      stamp(r.date);
      const heads = number(r.heads, "les têtes"),
        weight = number(r.weight, "le poids vif", true),
        price = number(r.price, "le tarif"),
        delay = number(r.delay, "le délai");
      if (
        !heads ||
        !weight ||
        delay > 3650 ||
        r.date < form.start ||
        r.date > form.end
      )
        throw Error("Lot " + (i + 1) + " incohérent avec le calendrier.");
      const revenue = Number(
        (BigInt(heads) *
          BigInt(price) *
          BigInt(r.byKg ? Math.round(weight * 1000) : 1000) +
          500n) /
          1000n,
      );
      return {
        ...r,
        heads,
        weight,
        price,
        kg: heads * weight,
        revenue,
        due: addDays(r.date, delay),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const total = (k) => rows.reduce((s, x) => s + x[k], 0);
  if (rows.at(-1).date !== form.end)
    throw Error("La dernière vente doit correspondre à la fin du cycle.");
  if (
    form.plan &&
    (total("heads") !== Number(form.sold) ||
      rows.some(
        (x) => x.weight > Number(String(form.weight).replace(",", ".")),
      ))
  )
    throw Error(
      "Alignez les lots sur le nombre vendable et le poids plafond du bâtiment.",
    );
  return {
    rows,
    heads: total("heads"),
    kg: total("kg"),
    revenue: total("revenue"),
  };
}
function settle(lots, form, out) {
  let remaining = out,
    advance = 0;
  const events = (form.installments ?? []).map((x) => {
    stamp(x.date);
    const amount = number(x.amount, "le règlement");
    if (!amount) throw Error("Tranche nulle");
    if (x.incoming) {
      if (!x.advance || x.date >= lots.rows[0].date)
        throw Error(
          "Avec des lots, saisissez uniquement les acomptes avant la première vente. Utilisez le délai de chaque lot pour le reste.",
        );
      advance += amount;
    } else {
      remaining -= amount;
      if (x.date < form.start || remaining < 0)
        throw Error("Décaissement incompatible");
    }
    return [x.date, x.incoming ? amount : -amount];
  });
  if (advance > lots.revenue) throw Error("Acomptes supérieurs aux ventes.");
  events.push([form.start, -remaining]);
  for (const row of [...lots.rows].sort((a, b) => a.due.localeCompare(b.due))) {
    const applied = Math.min(advance, row.revenue);
    advance -= applied;
    row.balance = row.revenue - applied;
    events.push([row.due, row.balance]);
  }
  return events;
}
module.exports = { prompts, extras, lines, batches, settle };
