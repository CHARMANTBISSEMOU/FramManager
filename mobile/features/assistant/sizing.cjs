// Money in whole FCFA, feed in grams. All ceilings are user inputs.
const labels = {
  capital: "Budget disponible (FCFA)",
  reserve: "Réserve à conserver (FCFA)",
  capacity: "Places disponibles dans le bâtiment",
  area: "Surface utile (m², facultatif)",
  density: "Limite validée (kg/m², facultatif)",
  weight: "Poids cible (kg)",
  fixed: "Charges fixes à payer (FCFA)",
  equipment: "Matériel à acheter (FCFA)",
  depreciation: "Amortissement de la bande (FCFA)",
  chick: "Prix du poussin (FCFA)",
  unit: "Autres charges par poussin hors aliment (FCFA)",
  loss: "Part non vendue prévue (%)",
  orders: "Débouché maximal (têtes vendues, facultatif)",
};
const phaseLabels = {
  grams: "Aliment par poussin reçu (g)",
  pack: "Poids du sac (kg)",
  amount: "Prix du sac (FCFA)",
};
function value(raw, label, decimal = false, optional = false) {
  const s = String(raw ?? "")
    .trim()
    .replace(",", ".");
  if (!s && optional) return null;
  if (!s) throw Error("À préciser • " + label);
  if (!(decimal ? /^\d+(\.\d{1,3})?$/ : /^\d+$/).test(s) || Number(s) > 1e9)
    throw Error("Vérifiez • " + label);
  return decimal ? Math.round(Number(s) * 1000) : Number(s);
}
function sizing(input) {
  const v = {};
  for (const [k, label] of Object.entries(labels))
    v[k] = value(
      input[k],
      label,
      ["area", "density", "weight", "loss"].includes(k),
      ["area", "density", "orders", "capacity"].includes(k),
    );
  if (input.project?.include)
    v.fixed += require("./project.cjs").extras(input.project).total;
  const costs=[];
  for (const charge of input.charges ?? []) {
    const qty = value(charge.qty, "Quantité de charge", true);
    const unitPrice = value(charge.price, "Prix de charge");
    if (!charge.name?.trim()) throw Error("Précisez la charge et son unité.");
    const total = Number((BigInt(qty) * BigInt(unitPrice) + 500n) / 1000n);
    if (!Number.isSafeInteger(v.fixed + total))
      throw Error("Charge trop élevée.");
    costs.push({name:charge.name,quantity:qty/1000,price:unitPrice,total});
    v.fixed += total;
  }
  if (v.weight === 0 || v.loss > 100000)
    throw Error("Vérifiez le poids et le pourcentage non vendu.");
  if ((v.area == null) !== (v.density == null))
    throw Error("Indiquez ensemble surface et limite validée.");
  if (v.capacity == null && v.area == null)
    throw Error("Précisez les places ou la surface avec une limite validée.");
  const bounds = [];
  if (v.capacity != null) bounds.push(["places", v.capacity]);
  if (v.area != null)
    bounds.push([
      "surface",
      Number((BigInt(v.area) * BigInt(v.density)) / (1000n * BigInt(v.weight))),
    ]);
  const capacity = Math.min(...bounds.map((x) => x[1]));
  if (capacity > 1e6)
    throw Error("Maximum pris en charge • 1 000 000 de places.");
  if (!input.phases?.length) throw Error("Ajoutez une phase alimentaire.");
  if (
    input.recipe &&
    (input.recipe.stages.length !== input.phases.length ||
      input.phases.some(
        (p, i) =>
          p.pack !== "50" ||
          input.recipe.stages[i].amount == null ||
          Number(p.amount) !== input.recipe.stages[i].amount,
      ))
  )
    throw Error("Tarif incomplet ou modifié. Sélectionnez une formule valide.");
  const phases = input.phases.map((p, i) => {
    const row = { name: p.name?.trim() || "Phase " + (i + 1) };
    for (const [k, label] of Object.entries(phaseLabels))
      row[k] = value(p[k], row.name + " • " + label, k === "pack");
    if (!row.pack || !row.grams)
      throw Error(row.name + " • masses strictement positives requises.");
    row.known = String(p.stock??"").trim()!=="";
    row.stock = row.known ? value(p.stock, "stock initial", true) : 0;
    return row;
  });
  function estimate(count) {
    const sold = Math.floor((count * (100000 - v.loss)) / 100000);
    let grams = 0,
      food = 0,
      buy = 0;
    const detail = phases.map((p) => {
      const used = count * p.grams,
        bags = Math.ceil(Math.max(0, used - p.stock) / p.pack);
      grams += used;
      const paid = bags * p.amount;
      if (
        !Number.isSafeInteger(
          paid + buy + v.fixed + v.equipment + count * (v.chick + v.unit),
        )
      )
        throw Error("Coût hors limites. Vérifiez les unités.");
      buy += paid;
      // Round consumption cost to the nearest FCFA per phase.
      const expense = Number(
        (BigInt(used) * BigInt(p.amount) + BigInt(Math.floor(p.pack / 2))) /
          BigInt(p.pack),
      );
      food += expense;
      return {
        name: p.name,
        openingKg:p.known?p.stock/1000:null,
        bags,
        paid,
        expense,
        kg: used / 1000,
        left: (p.stock + bags * p.pack - used) / 1000,
      };
    });
    const purchases = input.recipe && !input.recipe.priceOnly
      ? require("./formula.cjs").procurement(input.recipe, detail)
      : null;
    if (purchases) buy = purchases.reduce((sum, x) => sum + x.cost, 0);
    const base = v.fixed + count * (v.chick + v.unit),
      out = base + buy + v.equipment;
    if (!Number.isSafeInteger(out)) throw Error("Montant trop élevé.");
    const free = v.capital - out - v.reserve;
    return {
      count,
      sold,
      food,
      detail,
      purchases,
      feed: grams / 1000,
      costs:[
       {name:"Poussins",quantity:count,price:v.chick,total:count*v.chick},
       {name:"Autres frais par sujet",quantity:count,price:v.unit,total:count*v.unit},
       {name:"Charges fixes",quantity:1,price:Number(input.fixed),total:Number(input.fixed)},
       ...costs,
       {name:"Amortissement",quantity:1,price:v.depreciation,total:v.depreciation}
      ],
      other: base + v.depreciation,
      out,
      free,
    };
  }
  const reasons = (row) => [
    ...bounds.filter(([, limit]) => row.count > limit).map(([name]) => name),
    ...(row.free < 0 ? ["budget"] : []),
    ...(v.orders != null && row.sold > v.orders ? ["débouché"] : []),
  ];
  let low = 0,
    high = capacity;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (reasons(estimate(mid)).length) high = mid - 1;
    else low = mid;
  }
  const next = estimate(low + 1);
  const options = [
    ...new Set([low, Math.floor(low * 0.9), Math.floor(low * 0.75)]),
  ]
    .filter(Boolean)
    .map(estimate);
  return {
    max: low,
    capacity,
    limits: reasons(next),
    shortfall: Math.max(0, -next.free),
    options,
    estimate,
    reasons,
  };
}
function resolvePlan(form) {
  if (!form.plan) return null;
  if (
    form.plan.recipe &&
    (form.plan.recipe.date !== form.start ||
      form.plan.recipe.end !== (form.end || ""))
  )
    throw Error("Période modifiée. Resélectionnez la formule.");
  const result = sizing({ ...form.plan, project: form.project });
  const count = value(
    form.plan.selected ?? String(result.max),
    "Effectif retenu",
  );
  if (!count || count > result.max)
    throw Error("Effectif indisponible. Choisissez un effectif admissible.");
  const row = result.estimate(count);
  if (row.feed > 1e9 || row.other > 1e9)
    throw Error("Montant ou quantité hors limites du devis.");
  return {
    row,
    result,
    values: {
      ...form,
      capital: form.plan.capital,
      weight: form.plan.weight,
      initial: String(count),
      sold: String(row.sold),
      feed: String(row.feed),
      other: String(row.other),
      out: String(row.out),
    },
  };
}
module.exports = { labels, phaseLabels, sizing, resolvePlan };
