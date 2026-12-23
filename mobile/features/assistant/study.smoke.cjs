// Run from screens.smoke.cjs. The inputs are fictional and use the domain
// commands for setup and the mounted farm screen for all three estimates.
const assert = require("node:assert/strict");
const feed = require("../feed/model.cjs"),
  recipes = require("../feed/recipes.cjs"),
  ops = require("../storeOps/model.cjs");
const { labels } = require("./sizing.cjs");
const start = "2026-01-01",
  end = "2026-02-10";
function seed(state) {
  state = structuredClone(state);
  state.organisations[0].farms[0].bands.push(require("./prior.fixture.cjs").prior());
  let next = feed.create(state, { id: "s", name: "Magasin école" });
  next = recipes.saveRecipe(next, "s", {
    id: "f",
    name: "Essai chair",
    ingredients: [
      { id: "m", name: "Maïs", packKg: 1 },
      { id: "b", name: "Son", packKg: 40 },
    ],
    stages: [
      { id: "a", name: "Pré", from: 1, to: 15, quantities: { m: 100 } },
      {
        id: "b",
        name: "Fin",
        from: 16,
        to: null,
        quantities: { m: 80, b: 20 },
      },
    ],
  });
  next = recipes.saveTariff(next, "s", {
    id: "v",
    formulaId: "f",
    effectiveDate: start,
    prices: { m: 300, b: 10000 },
  });
  for (const [id, name, packKg, quantity] of [
    ["x", "Maïs", 1, 120],
    ["y", "Son", 40, 1],
  ]) {
    const ingredientId = ops.recipeStockItem(next.feedStores[0], {
      name,
      packKg,
    }).id;
    next = ops.record(next, "s", "count", {
      id,
      ingredientId,
      date: start,
      quantity,
    });
  }
  // A damaged historical record must never close the study or hide valid choices.
  next={...next,feedStores:next.feedStores.map(store=>store.id!=="s"?store:{
    ...store,formulas:[...store.formulas,{id:"legacy-incomplete",name:"Ancien tarif incomplet",versions:[],priceStages:[]}],
    tariffs:[...store.tariffs,{id:"legacy-bad",code:2,formulaId:"legacy-incomplete",formulaName:"Ancien tarif incomplet",effectiveDate:start,totals:[]}]
  })};
  return require("../inventory/model.cjs").createVetProduct(next, "o", "f", {
    id: "veta",
    category: "Vitamines",
    name: "Vitamine fictive",
    purchaseMode: "bulk",
    measure: "g",
    quantity: "500",
    total: "10000",
    effectiveDate: start,
    boughtOn: start,
  });
}
async function exercise({
  mount,
  press,
  fill,
  control,
  read,
  output,
  snapshot,
}) {
  const before = snapshot();
  await mount("../access/AccessScreens", "farm");
  await press("Assistant expert avicole");
  const expected = [];
  for (const [slot, count, first, last, loss, price, delay] of [
    ["A", 1000, 600, 2700, 5, 3300, 10],
    ["B", 1000, 700, 2800, 7, 3400, 14],
    ["C", 900, 600, 2600, 4, 3200, 21],
  ]) {
    await press("Scénario " + slot);
    await fill("Formule ou projet", "Projet " + slot);
    await fill("Source des tarifs et date", "Tarifs fictifs du 01/01/2026");
    await press("Calculer l’effectif selon mon budget");
    await fill("Début (AAAA-MM-JJ)", start);
    await fill("Vente (AAAA-MM-JJ)", end);
    for (const [key, val] of Object.entries({
      capital: 2300000,
      reserve: 100000,
      capacity: count,
      weight: 2,
      fixed: 100000,
      equipment: 20000,
      depreciation: 15000,
      chick: 650,
      unit: 350,
      loss,
    }))
      await fill(labels[key], String(val));
    await press("Détailler une charge");
    await fill(
      "Poste et unité (chauffage, santé, transport…)",
      "Prévention • budget indicatif",
    );
    await fill("Quantité prévue", "1");
    await fill("Prix unitaire (FCFA)", "10000");
    await press("Étape suivante");
    assert.match(read(),/Ancientarifincomplet.*Tarifhistoriquenonexploitable/);
    await press("Magasin école • Essai chair • tarif 1 du " + start);
    await fill("Pré J1–15 • g par poussin", String(first));
    await fill("Fin J16–fin • g par poussin", String(last));
    await press("Étape suivante");
    await fill("Prix par tête (FCFA)", String(price));
    await fill("Délai de paiement après vente (jours)", String(delay));
    if (slot === "B") {
      await press("Ajouter un acompte client");
      await fill("Date de tranche (AAAA-MM-JJ)", "2026-01-15");
      await fill("Montant de tranche (FCFA)", "300000");
    }
    await press("Enregistrer les scénarios");
    // Independent check using physical quantities and purchase units.
    const early = (count * first) / 1000,
      late = (count * last) / 1000;
    const maize = early + late * 0.8,
      bran = late * 0.2;
    const food = maize * 300 + bran * 250;
    const packs = Math.ceil((bran - 40) / 40);
    const purchases = (maize - 120) * 300 + packs * 10000;
    const revenue = ((count * (100 - loss)) / 100) * price;
    const margin = revenue - food - count * 1000 - 125000;
    const final = 2300000 + revenue - count * 1000 - 130000 - purchases;
    assert.ok(
      read().includes("marge" + margin + "FCFA"),
      slot + " marge " + margin,
    );
    assert.ok(
      read().includes("solde" + final + "FCFA"),
      slot + " solde " + final,
    );
    expected.push({
      slot,
      food,
      purchases,
      revenue,
      margin,
      final,
      rest: 40 + packs * 40 - bran,
      first,
    });
    await press("Étape précédente");
    await press("Étape précédente");
  }
  await press("Fermer • Assistant expert avicole");
  await press("Assistant expert avicole");
  await press("Comparer au projet • École 2025");
  assert.match(read(), /Vitamines•1000FCFA/);
  assert.match(read(), /Mortalitéobservée•4%/);
  assert.match(read(), /Renseignezlepoidsviftotal/);
  await press("Mesures et bilan • École 2025");
  await fill("Poids vif total vendu (kg)", "192");
  await press("Enregistrer les mesures");
  await press("Fermer • Assistant expert avicole");
  await press("Assistant expert avicole");
  await press("Comparer au projet • École 2025");
  for (const { slot, first } of expected) {
    await press("Scénario " + slot);
    const text=read();
    assert.ok(text.includes("Recettesparkgvif(FCFA)•1500→"+({A:1650,B:1700,C:1600})[slot]));
    assert.ok(text.includes("Chargesparvendu(FCFA)•2000→"));
    assert.ok(text.includes("Margeparkgvif(FCFA)•500→"));
    assert.ok(text.includes("ilfaudrait"+(slot==="C"?2880:3200)+"kg"));
    await press("Étape suivante");
    assert.equal(
      control("Field", "Pré J1–15 • g par poussin").value,
      String(first),
    );
    await press("Étape précédente");
  }
  await fill(
    "Votre message",
    "Comment comparer la marge et le coût des aliments ?",
  );
  await press("Envoyer et enregistrer hors ligne");
  assert.match(read(), /FAO/);
  await press("Partager le PDF • Devis prévisionnel");
  const html = output(),
    pages = html.split('<section class="scenario-page">');
  assert.equal(pages.length, 4);
  for (const [i, e] of expected.entries()) {
    const doc = pages[i + 1].replace(/\s/g, "");
    assert.ok(doc.includes("Scénario" + e.slot));
    for (const key of ["food", "purchases", "revenue", "margin", "final"])
      assert.ok(doc.includes(e[key] + "FCFA"), e.slot + " " + key);
    const rows = [...pages[i + 1].matchAll(/<tr>(.*?)<\/tr>/g)].map(
      ([, row]) => row.replace(/<[^>]+>|\s/g, ""),
    );
    const son = [540, 560, 468][i];
    const available = son + e.rest;
    assert.ok(rows.includes("PréJ1–15Son" + available + "kg0kg" + available + "kg"));
    assert.ok(rows.includes("FinJ16–finSon" + available + "kg" + son + "kg" + e.rest + "kg"));
    if (e.slot === "B") {
      assert.ok(rows.includes("2026-01-15300000FCFA0FCFA494000FCFA"));
      assert.ok(rows.includes("2026-02-242862000FCFA0FCFA3356000FCFA"));
    }
    assert.doesNotMatch(doc, /Sacsàacheter|Achatalimentfini/);
  }
  if (process.env.FRAM_QA_HTML)
    require("node:fs").writeFileSync(process.env.FRAM_QA_HTML, html);
  await mount("../inventory/Inventory", "inventory-list");
  await press("Vétérinaire IA");
  assert.match(read(), /Vitaminefictive.*Vitamines/);
  assert.equal(snapshot(), before);
  await press("Fermer • Vétérinaire IA");
  console.log("Étude comparative fictive", expected);
}
module.exports = { seed, exercise };
