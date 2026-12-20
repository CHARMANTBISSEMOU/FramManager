'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),m=require('./model.cjs'),r=require('./recipes.cjs');
const compose={id:'belgo',name:'Belgo test',ingredients:[{id:'mais',name:'Maïs',packKg:1},{id:'son',name:'Son',packKg:40}],
 stages:[{id:'pre',name:'Pré-démarrage',from:1,to:15,quantities:{mais:100,son:''}},
 {id:'fin',name:'Finition',from:16,to:'',quantities:{mais:80,son:20}}]};
function state(){
 let s=m.create({...a.initialState(),session:'pid'},{id:'mag',name:'Dépôt test'});
 for(const o of ['org1','org2','org3']){
  s=a.createCompany(s,{id:o,name:o});
  s=a.createFarm(s,o,{id:'farm',name:'Ferme test'});
  s=a.createBand(s,o,'farm',{id:'band',name:'Bande test',type:'chair',arrivalDate:'2026-10-10',received:100});
 }
 return r.saveRecipe(s,'mag',compose);
}
const select=orgId=>({orgId,farmId:'farm',bandId:'band'});
const lookup=(s,orgId)=>a.orgOf(s,orgId).farms[0].bands[0];
const input={id:'test1',formulaId:'belgo',prices:{mais:'150',son:'4500'},effectiveDate:'2026-10-05',targets:[select('org1'),select('org2')]};
test('ingrédients communs, quantité indépendante et prix par unité d’achat',()=>{
 const recipe=r.parseRecipe(compose),calc=r.valueRecipe(recipe,input.prices);
 assert.equal(recipe.stages[0].quantities.son,0);
 assert.equal(recipe.stages[1].quantities.son,20);
 assert.deepEqual(calc.totals.map(x=>[x.kg,x.bags,x.amount,x.to]),[[100,2,7500,15],[100,2,7125,null]]);
 const missing=r.valueRecipe(recipe,{mais:'150',son:''}).totals;
 assert.equal(missing[0].amount,7500);
 assert.equal(missing[1].amount,null);
 assert.deepEqual(missing[1].missing,['Son']);
 assert.equal(r.valueRecipe(recipe,{mais:'150',son:'0'}).totals[1].amount,6000);
});
test('prix daté avant arrivée, même tarif pour deux entreprises et tiers non modifié',()=>{
 const s=r.saveTariff(state(),'mag',input);
 const b=lookup(s,'org1'),other=lookup(s,'org2'),none=lookup(s,'org3');
 assert.equal(m.reference(s,b,'2026-10-09'),null);
 assert.equal(m.reference(s,b,'2026-10-10').price,7500);
 assert.equal(m.reference(s,other,'2026-10-25').price,7125);
 assert.equal(m.reference(s,other,'2026-10-25').tariffCode,1);
 assert.equal(m.reference(s,none,'2026-10-25'),null);
 assert.throws(()=>r.saveTariff(s,'mag',input),/déjà/);
 assert.throws(()=>r.saveTariff(s,'mag',{...input,id:'outside',targets:[select('hors-scope')]}),/accessible/);
});
test('correction de recette ou sauvegarde historique ne réécrit pas le prix appliqué',()=>{
 let s=r.saveTariff(state(),'mag',input);
 s=r.saveRecipe(s,'mag',{...compose,stages:compose.stages.map(x=>({...x,quantities:{mais:100,son:0}}))});
 s=r.saveTariff(s,'mag',{...input,id:'test2',prices:{mais:'400'},targets:[]});
 const b=lookup(s,'org1');assert.equal(m.reference(s,b,'2026-10-25').price,7125);
 s=r.saveTariff(s,'mag',{...input,id:'test3',effectiveDate:'2026-11-01',prices:{mais:'400'},targets:[select('org1')]});
 assert.equal(m.reference(s,lookup(s,'org1'),'2026-10-25').tariffCode,1);
 assert.equal(m.reference(s,lookup(s,'org1'),'2026-11-01').price,20000);
 assert.equal(m.reference(s,lookup(s,'org1'),'2026-11-01').tariffCode,3);
 assert.equal(m.reference(s,lookup(s,'org2'),'2026-11-01').tariffCode,1);
});
test('nouvelle application valorise les rapports couverts sans changer la quantité ni un prix manuel',()=>{
 let s=state();
 s=a.updateBand(s,'org1','farm','band',b=>({...b,feedOverrides:[{from:1,to:2,price:42}],reports:{
  '2026-10-11':{date:'2026-10-11',sacks:1,feedRate:{source:'band',price:42}},
  '2026-10-12':{date:'2026-10-12',sacks:2,feedRate:{price:50}},
 }}));
 s=r.saveTariff(s,'mag',input);
 const b=lookup(s,'org1');
 assert.equal(b.reports['2026-10-11'].feedRate.price,42);
 assert.equal(b.reports['2026-10-12'].sacks,2);
 assert.equal(b.reports['2026-10-12'].feedRate.tariffCode,1);
});
test('les deux noms et le jour partagé apparaissent avant et après validation',()=>{
 const stages=compose.stages.map((x,i)=>i===1?{...x,from:'15',to:'28'}:x);
 assert.deepEqual(r.ageConflicts(stages).map(x=>[x.left,x.right,x.start,x.end]),[['pre','fin',15,15]]);
 assert.throws(()=>r.parseRecipe({...compose,stages}),/Pré-démarrage \(J1 à J15\) et Finition \(J15 à J28\) se chevauchent au jour 15/);
 assert.match(r.ageConflicts([{id:'a',name:'Lancement',from:'1',open:true},{id:'b',name:'Finition',from:'20',to:'25'}])[0].message,/du jour 20 au jour 25/);
 assert.equal(r.ageConflicts([{id:'a',from:'2',to:''},{id:'b',from:'2',to:'10'}]).length,0);
});
