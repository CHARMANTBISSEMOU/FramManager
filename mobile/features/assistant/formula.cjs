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
  if(!Array.isArray(totals)||!totals.length||!Array.isArray(inputs)||
    totals.some(t=>!t||typeof t.name!=="string"||!Number.isSafeInteger(t.from)||t.from<1||
      (t.to!=null&&(!Number.isSafeInteger(t.to)||t.to<t.from))||
      (t.amount!=null&&(!Number.isSafeInteger(t.amount)||t.amount<0))))
    throw Error("Tarif historique incomplet ou incohérent.");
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
  if(!recipe && !inputs.length)return {name,date,code,effectiveDate,finishedBags:ops.stockAt(store,{formulaId:formula.id},date),ingredients:[],legacy:true,priceOnly:true,compatible:false,stages:totals.map(x=>({...x,quantities:null}))};
  if(!recipe)throw Error("Composition historique non disponible.");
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
      ...(row.priceOnly && row.stages.length===1 && row.finishedBags!=null ? {stock:String(Math.round(row.finishedBags*50000)/1000)}:{}),
    })),
  };
}
// Aggregate the same ingredient across all phases before rounding purchases.
function procurement(recipe, detail) {
  if (!recipe.compatible) throw Error("Composition historique non vérifiable.");
  return recipe.ingredients.map((item) => {
    let kg = 0;
    const cumulative = detail.map((x, i) => {
      const stage = recipe.stages[i];
      kg += (x.kg * (stage.quantities[item.id] ?? 0)) / stage.kg;
      return Math.max(0, Math.ceil(kg * 1000 - 1e-7));
    });
    const grams = cumulative[cumulative.length - 1] ?? 0;
    const pack = Math.round(item.packKg * 1000);
    const opening = item.stock == null ? null : Math.round(item.stock * pack);
    if(opening!==null&&(!Number.isSafeInteger(opening)||opening<0))throw Error("Stock invalide • "+item.name);
    const missing = Math.max(0, grams - (opening??0));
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
    const bought = Math.round(units * pack);
    // One purchase before the first phase. Round cumulative demand only.
    const movements = cumulative.map((used, i) => {
      const previous = cumulative[i - 1] ?? 0;
      return {
        phase: detail[i].name,
        startKg: opening == null ? null : (opening + bought - previous) / 1000,
        usedKg: (used - previous) / 1000,
        endKg: opening == null ? null : (opening + bought - used) / 1000,
      };
    });
    return { ...item, movements, kg: grams / 1000, units, cost, openingKg: opening===null?null:opening/1000,
      missingKg:missing/1000,boughtKg:bought/1000,leftKg:opening===null?null:(opening+bought-grams)/1000 };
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
    const openingKg = recipe.priceOnly ? require("./engine.cjs").numeric(p.stock,"le stock de la phase") : null;
    const bags=openingKg==null?null:Math.ceil(Math.max(0,grams-Math.round(openingKg*1000))/50000);
    return {
      name: p.name,
      kg: grams / 1000,
      ...(recipe.priceOnly?{openingKg,bags,paid:bags==null?null:bags*recipe.stages[i].amount,left:bags==null?null:(Math.round(openingKg*1000)+bags*50000-grams)/1000}:{}),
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
