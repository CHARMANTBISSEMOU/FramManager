const test=require('node:test'),assert=require('node:assert/strict');
const m=require('./model.cjs'),ops=require('../storeOps/model.cjs');
const formula={id:'f',recipe:{ingredients:[{id:'a',name:'Maïs',packKg:50},{id:'b-ref',name:'Soja',packKg:25}],stages:[
 {from:1,to:1,name:'Démarrage',quantities:{a:60,'b-ref':40}},
 {from:2,to:null,name:'Croissance',quantities:{a:80,'b-ref':20}},
]}};
const when='2026-03-02';
const store={formulas:[formula],ingredients:[{id:'a',name:'Maïs',unit:'kg'},{id:'b',name:'Soja',unit:'sac',packKg:25}],
 operations:[{date:'2026-03-01',sequence:1,ingredientId:'a',kind:'purchase',quantity:75},{date:when,sequence:2,ingredientId:'b',kind:'count',quantity:2},{date:'2026-03-03',sequence:3,ingredientId:'a',kind:'count',quantity:1000}],
 tariffs:[{formulaId:'f',effectiveDate:when,inputs:[{id:'a',packKg:50,amount:10000},{id:'b-ref',packKg:25,amount:7500}]}]};
test('besoin des sacs, quantité réalisable et stock/manque convertis sans modifier le magasin',()=>{
 const before=JSON.stringify(store),a=m.batch(store,formula,'1','3',when,ops.stockAt);
 assert.deepEqual(a.ingredients.map(x=>[x.needKg,x.stockKg,x.shortKg]),[[90,75,15],[60,50,10]]);
 assert.equal(a.complete,2);assert.equal(a.cost,36000);assert.equal(JSON.stringify(store),before);
});
test('sans prix ou stock ils restent inconnus ; ne pas les traiter comme zéro',()=>{
 const a=m.batch({...store,tariffs:[],operations:[]},formula,'2','2',when,ops.stockAt);
 assert.equal(a.cost,null);assert.equal(a.complete,null);assert.equal(a.ingredients[0].shortKg,null);
});
const history=(id,heads,multiply=1)=>({id,band:{archived:true,received:heads,arrivalDate:'2026-03-01',reports:{'2026-03-01':{sacks:heads*.01*multiply},'2026-03-02':{sacks:0},'2026-03-04':{sacks:heads}}}});
test('moyenne par sujet, zéro distinct du jour manquant, origine calendaire et historique borné',()=>{
 const a=m.profile([history('1',100),history('2',1000,2),history('3',500,3)],1000);
 assert.equal(a.days,2);assert.equal(a.rows[0].bags,20);assert.equal(a.rows[1].bags,0);
 assert.throws(()=>m.profile([history('1',100),history('1',100),history('3',100)],1000),/distinctes/);
 assert.throws(()=>m.profile([history('1',100),history('2',100)],1000),/trois ou quatre/);
});
test('stades par âge et PDF de la même prévision sans HTML injecté',()=>{
 const a=m.estimate(store,formula,[{age:1,bags:1},{age:2,bags:2}],when,ops.stockAt);
 assert.deepEqual(a.ingredients.map(x=>x.needKg),[110,40]);
 const pdf=m.pdf(a,{store:'<Magasin>',formula:'Ma formule',when,selected:['Archive'],mode:'Bande',head:500});
 assert.match(pdf,/&lt;Magasin&gt;/);assert.match(pdf,/Croissance/);assert.match(pdf,/Archive/);assert.doesNotMatch(pdf,/<Magasin>/);
});

test('une vraie recette et ses achats alimentent le devis dans les bonnes unités',()=>{
 const empty={id:'s',owner:'o',formulas:[formula],ingredients:[],tariffs:[]};
 const maïs=ops.recipeStockItem(empty,formula.recipe.ingredients[0]);
 const soja=ops.recipeStockItem(empty,formula.recipe.ingredients[1]);
 const next=ops.recordBatch({session:'o',feedStores:[empty]},'s','purchase',{
  id:'achat',date:when,rows:[{ingredientId:maïs.id,quantity:2,mode:'total',amount:14000},{ingredientId:soja.id,quantity:3,mode:'unit',amount:5000}],
 }).feedStores[0];
 const estimate=m.batch(next,formula,'1','3',when,ops.stockAt);
 assert.deepEqual(estimate.ingredients.map(x=>[x.needKg,x.stockKg,x.shortKg]),[[90,100,0],[60,75,0]]);
 assert.equal(estimate.complete,3);
 assert.equal(estimate.cost,24600);
});

test('une consommation explicitement à zéro ne réclame aucun prix, ingrédient ou stock',()=>{
 const only=[{age:3,bags:0}];
 const f={...formula,recipe:{...formula.recipe,stages:[{
  from:1,to:1,name:'Démarrage',quantities:{a:100,'b-ref':0}
 },{from:2,to:2,name:'Croissance',quantities:{a:0,'b-ref':100}}]}};
 const depot={...store,formulas:[f],tariffs:[{formulaId:'f',effectiveDate:when,inputs:[{id:'a',packKg:50,amount:10000}]}]};
 const rows=[{age:1,bags:2},{age:2,bags:0},...only];
 const mixed=m.estimate(depot,f,rows,when,ops.stockAt);
 assert.equal(mixed.cost,20000);
 assert.deepEqual(mixed.ingredients.map(x=>x.name),['Maïs']);
 assert.deepEqual(mixed.rows.map(x=>x.stage),['Démarrage','Croissance','Aucune consommation']);
 const zero=m.estimate(depot,f,only,when,ops.stockAt);
 assert.equal(zero.cost,0);
 assert.equal(zero.complete,null,'Aucun ingrédient requis, donc pas de capacité déduite');
 assert.deepEqual(zero.ingredients,[]);
 assert.throws(()=>m.estimate(depot,f,[{age:3,bags:1}],when,ops.stockAt),/Aucun stade/);
});
