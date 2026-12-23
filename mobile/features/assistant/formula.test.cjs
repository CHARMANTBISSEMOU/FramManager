const test = require("node:test"),
  assert = require("node:assert/strict");
const recipe = require("../feed/recipes.cjs"),
  feed = require("../feed/model.cjs"),
  ops = require("../storeOps/model.cjs"),
  { quote } = require("./engine.cjs"),
  { tariffs } = require("./finance.cjs"),
  { select } = require("./formula.cjs");
test("Belgo, inventaire par unité partagé entre phases sans écriture", () => {
  const start = "2026-01-01";
  let state = feed.create(
    { session: "s", organisations: [] },
    { id: "s", name: "Dépôt" },
  );
  state = recipe.saveRecipe(state, "s", {
    id: "f",
    name: "Belgo",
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
  state = recipe.saveTariff(state, "s", {
    id: "v",
    formulaId: "f",
    effectiveDate: start,
    prices: { m: 150, b: 4500 },
  });
  const ingredientId = ops.recipeStockItem(state.feedStores[0], {
    name: "Maïs",
    packKg: 1,
  }).id;
  state = ops.record(state, "s", "count", {
    id: "x",
    ingredientId,
    date: start,
    quantity: 120,
  });
  const original = JSON.stringify(state);
  assert.deepEqual(tariffs(state, "o", "f", "2025-12-31"), []);
  const blend = select(tariffs(state, "o", "f", start)[0]);
  blend.phases.forEach((p) => (p.grams = "1000"));
  const q = quote({ blend, start, initial: 100 });
  assert.equal(q.food, 29250);
  assert.deepEqual(
    q.blend.purchases.map((x) => [x.units, x.cost]),
    [
      [60, 9000],
      [1, 4500],
    ],
  );
  assert.equal(JSON.stringify(state), original);
  delete state.feedStores[0].tariffs[0].recipe;
  assert.equal(tariffs(state, "o", "f", start)[0].compatible, true);
  assert.deepEqual(
    tariffs({ ...state, session: "intrus" }, "o", "f", start),
    [],
  );
});

test("tarif de bande repris dans le Magasin : le devis calcule les sacs, sans inventer une composition",()=>{
 const start="2026-01-01";
 const store={id:"s",owner:"s",name:"Magasin",formulas:[{id:"f",name:"Ancien tarif",versions:[],priceStages:[{id:"j",name:"Tous âges",from:1,to:null,amount:8000}]}],tariffs:[{id:"t",formulaId:"f",code:3,formulaName:"Ancien tarif",effectiveDate:start,inputs:[],totals:[{id:"j",name:"Tous âges",from:1,to:null,amount:8000}]}]};
 const state={session:"s",organisations:[],feedStores:[store]};
 const t=tariffs(state,"o","f",start)[0];assert.equal(t.priceOnly,true);
 const blend=select(t);blend.phases[0].grams="3000";
 const q=quote({blend,start,initial:100});assert.equal(q.food,48000);assert.equal(q.sacks,6);assert.equal(q.blend.purchases,null);
 assert.deepEqual(tariffs({...state,session:"intrus"},"o","f",start),[]);
});

test("tarif seul • la consommation ne donne pas un achat sans inventaire",()=>{
 const {document}=require("./pdf.cjs"),start="2026-01-01";
 const row={name:"Finition",date:start,priceOnly:true,stages:[{name:"Fin",from:1,to:null,amount:8000}]};
 const scenario=(finishedBags)=>{
 const blend=select({...row,finishedBags});blend.phases[0].grams="3100";
 const form={blend,start,initial:100},result=quote(form);
 const html=document("Contrôle",[],{scenarios:[{slot:"A",form,result}]}).replace(/\s/g,"");
 assert.ok(html.includes("6,2</td>"));
 assert.equal(result.food,49600);
 return html;
 };
 assert.match(scenario(null),/Achatnetnonestimé/);
 assert.match(scenario(0),/7<\/td><tdclass="amount">56000FCFA/);
 assert.match(scenario(2),/5<\/td><tdclass="amount">40000FCFA<\/td><tdclass="">40kg/);
 assert.match(scenario(7),/0<\/td><tdclass="amount">0FCFA<\/td><tdclass="">40kg/);
});

test("un ancien tarif incomplet n'empêche ni un autre tarif valide ni le devis manuel",()=>{
 const start="2026-01-01";
 const store={id:"s",owner:"s",name:"Magasin",formulas:[
  {id:"bad",name:"Ancienne formule",versions:[],priceStages:[]},
  {id:"good",name:"Tarif valide",versions:[],priceStages:[]}
 ],tariffs:[
  {formulaId:"bad",code:2,formulaName:"Ancienne formule",effectiveDate:start,totals:[{id:"j",name:"Tous âges",from:1,to:null,amount:8000}]},
  {formulaId:"good",code:3,formulaName:"Tarif valide",effectiveDate:start,inputs:[],totals:[{id:"j",name:"Tous âges",from:1,to:null,amount:9000}]}
 ]};
 const state={session:"s",organisations:[],feedStores:[store]},before=JSON.stringify(state);
 const rows=tariffs(state,"o","f",start);
 assert.equal(rows.length,2);assert.match(rows[0].unavailable,/non exploitable/);
 assert.equal(rows[1].priceOnly,true);
 const choice=select(rows[1]);choice.phases[0].grams="3000";
 assert.equal(quote({start,initial:100,blend:choice}).food,54000);
 assert.equal(quote({start,initial:100,feed:300,rate:180}).food,54000);
 assert.equal(JSON.stringify(state),before);
});
