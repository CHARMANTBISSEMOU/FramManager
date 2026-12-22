// The provider may choose an operation. Only the phone evaluates it.
const tools = {
  feedPrice: "feed",
  salePrice: "market",
  liquidity: "cost",
  margin: "cost",
};
function validate(plan, cards) {
  if (plan === undefined) return;
  if (
    !plan ||
    !Object.hasOwn(tools, plan.tool) ||
    !cards.some((x) => x.id === tools[plan.tool]) ||
    typeof plan.tool !== "string" ||
    Object.keys(plan).length !== 1
  )
    throw Error("Analyse non justifiée");
}
function analyse(plan, question, scenarios, format) {
  if (!plan) return [];
  const price = ["feedPrice", "salePrice"].includes(plan.tool);
  const rates = [
    ...question.matchAll(/(?:^|\s)([+-]?\d{1,3}(?:[.,]\d{1,2})?)\s*%/g),
  ];
  const delta =
    rates.length === 1 && /^[+-]/.test(rates[0][1])
      ? Number(rates[0][1].replace(",", "."))
      : null;
  if (price && (delta === null || Math.abs(delta) > 100))
    return [
      "Précisez une variation signée en pourcentage, par exemple −10 % avec le signe clavier -.",
    ];
  const lines = [];
  for (const q of scenarios) {
    if (q.error || q.margin == null) continue;
    const lead = "Scénario " + q.slot + " • ";
    if (plan.tool === "liquidity") {
      if (q.timeline)
        lines.push(
          lead +
            "solde minimal de " +
            format(q.timeline.minimum.balance) +
            " FCFA le " +
            q.timeline.minimum.day +
            " • financement avec réserve " +
            format(q.timeline.withReserve) +
            " FCFA.",
        );
    } else if (plan.tool === "margin") {
      lines.push(
        lead +
          format(q.revenue) +
          " FCFA acquis moins " +
          format(q.cost) +
          " FCFA imputés donnent " +
          format(q.margin) +
          " FCFA.",
      );
    } else {
      const feed = plan.tool === "feedPrice";
      const base = feed ? q.food : q.revenue;
      if (!Number.isFinite(base)) continue;
      const change = Math.round((base * delta) / 100);
      lines.push(
        lead +
          (feed ? "coût alimentaire consommé" : "recettes") +
          " " +
          format(delta) +
          " % • marge simulée " +
          format(q.margin + (feed ? -change : change)) +
          " FCFA au lieu de " +
          format(q.margin) +
          " FCFA. Quantités et autres postes constants, hors effet sur les échéances.",
      );
    }
  }
  return lines.length
    ? lines
    : ["Complétez le devis et les échéances pour chiffrer cette hypothèse."];
}
module.exports = { validate, analyse };
