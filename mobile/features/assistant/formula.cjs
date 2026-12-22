const recipes = require("../feed/recipes.cjs");
const ops = require("../storeOps/model.cjs");
const { stamp } = require("../reports/model.cjs");
function current(store, formula, date) {
  const tariff = (store.tariffs ?? [])
    .filter((t) => t.formulaId === formula.id && t.effectiveDate <= date)
    .sort(
      (a, b) =>
        b.effectiveDate.localeCompare(a.effectiveDate) || b.code - a.code,
    )[0];
  if (!tariff) return null;
  const { inputs, totals, code, effectiveDate } = tariff;
  const recipe = tariff.recipe ?? formula.recipe;
  const name =
    store.name +
    " • " +
    tariff.formulaName +
    " • tarif " +
    code +
    " du " +
    effectiveDate;
  // A price-only tariff is a valid quote reference, not a known composition.
  if(!recipe && !inputs.length)return {name,date,code,effectiveDate,ingredients:[],legacy:true,priceOnly:true,compatible:false,stages:totals.map(x=>({...x,quantities:null}))};
  if(!recipe)return null;
  const calculated = recipes.valueRecipe(
    recipe,
    Object.fromEntries(inputs.map((x) => [x.id, x.amount])),
  );
  const compatible =
    JSON.stringify(calculated.inputs) === JSON.stringify(inputs) &&
    JSON.stringify(calculated.totals) === JSON.stringify(totals);
  const ingredients = inputs.map((x) => {
    const item = ops.recipeStockItem(store, x);
    return { ...x, stock: item ? ops.stockAt(store, item.id, date) : null };
  });
  return {
    name,
    date,
    code,
    effectiveDate,
    ingredients,
    legacy: !tariff.recipe,
    compatible,
    stages: totals.map((x, i) => ({
      ...x,
      quantities: compatible ? recipe.stages[i].quantities : null,
    })),
  };
}
function select(row, end) {
  const days = end ? (stamp(end) - stamp(row.date)) / 86400000 + 1 : Infinity;
  if (days < 1) throw Error("Vérifiez la période.");
  const stages = row.stages.filter((x) => x.from <= days);
  if (
    !stages.length ||
    stages.some((x, i) => x.from !== (i ? stages[i - 1].to + 1 : 1)) ||
    (stages.at(-1).to ?? Infinity) < days
  )
    throw Error(
      "Les âges ne couvrent pas le cycle. Précisez la date de fin ou adaptez la formule.",
    );
  return {
    recipe: { ...row, stages, end: end || "" },
    phases: stages.map((x) => ({
      name: x.name + " J" + x.from + "–" + (x.to ?? "fin"),
      pack: "50",
      amount: x.amount == null ? "" : String(x.amount),
      grams: "",
    })),
  };
}
// Aggregate the same ingredient across all phases before rounding purchases.
function procurement(recipe, detail) {
  if (!recipe.compatible) throw Error("Composition historique non vérifiable.");
  return recipe.ingredients.map((item) => {
    const kg = detail.reduce((sum, x, i) => {
      const stage = recipe.stages[i];
      return sum + (x.kg * (stage.quantities[item.id] ?? 0)) / stage.kg;
    }, 0);
    const grams = Math.ceil(kg * 1000 - 1e-7);
    const pack = Math.round(item.packKg * 1000);
    const missing = Math.max(0, grams - Math.round((item.stock ?? 0) * pack));
    const units = pack === 1000 ? missing / 1000 : Math.ceil(missing / pack);
    if (
      !Number.isSafeInteger(grams) ||
      !Number.isSafeInteger(pack) ||
      pack <= 0 ||
      (units && item.amount == null)
    )
      throw Error("Vérifiez les unités et prix de " + item.name);
    const cost = Math.round(units * (item.amount ?? 0));
    if (!Number.isSafeInteger(cost)) throw Error("Coût trop élevé.");
    return { ...item, kg: grams / 1000, units, cost };
  });
}
module.exports = { current, select, procurement };
function manual(form) {
  const { recipe, phases } = form.blend;
  if (recipe.date !== form.start || recipe.end !== (form.end || ""))
    throw Error("Période modifiée. Resélectionnez la formule.");
  if (!/^\d+$/.test(form.initial) || +form.initial < 1 || +form.initial > 1e6)
    throw Error("Précisez les poussins reçus pour calculer la formule.");
  const detail = phases.map((p, i) => {
    if (
      !/^\d+$/.test(p.grams) ||
      +p.grams <= 0 ||
      +p.grams > 1e9 ||
      recipe.stages[i].amount == null
    )
      throw Error("Complétez la phase " + p.name);
    const grams = Number(form.initial) * Number(p.grams);
    return {
      name: p.name,
      kg: grams / 1000,
      expense: Number(
        (BigInt(grams) * BigInt(recipe.stages[i].amount) + 25000n) / 50000n,
      ),
    };
  });
  return {
    detail,
    food: detail.reduce((a, x) => a + x.expense, 0),
    feed: detail.reduce((a, x) => a + x.kg, 0).toFixed(3),
    purchases: recipe.priceOnly ? null : procurement(recipe, detail),
  };
}
module.exports.manual = manual;
