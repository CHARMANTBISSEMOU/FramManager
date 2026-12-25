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

test('contrat Magasin : achat, inventaire et prévision ne publient pas de tarif ni ne bloquent les rapports',()=>{
 const ops=require('../storeOps/model.cjs'),forecast=require('../feedForecast/model.cjs');
 const reports=require('../reports/model.cjs'),p=require('../reports/pharmacy.cjs');
 const day1='2026-10-10',day2='2026-10-11',day3='2026-10-12';
 let s=state();
 const saveDay=(state,orgId,date,sacks,id)=>{
  const next=a.updateBand(state,orgId,'farm','band',b=>reports.saveDraft(b,date,{sacks}),'band.reports.write');
  return p.save(next,{orgId,farmId:'farm',bandId:'band'},date,()=>id);
 };
 // First reports may be saved before a price or certified stock count exists.
 for(const org of ['org1','org2','org3'])s=saveDay(s,org,day1,'2','r1');
 assert.equal(reports.journal(lookup(s,'org1'))[0].amount,null);
 let store=m.mine(s)[0],formula=store.formulas[0];
 const maize=ops.recipeStockItem(store,formula.recipe.ingredients[0]);
 const bran=ops.recipeStockItem(store,formula.recipe.ingredients[1]);
 s=ops.recordBatch(s,'mag','purchase',{id:'test-buy',date:day1,rows:[
  {ingredientId:maize.id,quantity:250,mode:'unit',amount:170},
  {ingredientId:bran.id,quantity:2,mode:'total',amount:10000}
 ]});
 s=ops.recordBatch(s,'mag','count',{id:'test-count',date:day2,rows:[
  {ingredientId:maize.id,quantity:120}, // no required price
  {ingredientId:bran.id,quantity:1,mode:'unit',amount:5200}
 ]});
 store=m.mine(s)[0];
 const predicted=forecast.batch(store,formula,16,2,day2,ops.stockAt);
 assert.deepEqual(predicted.ingredients.map(x=>[x.needKg,x.stockKg,x.shortKg]),[[80,120,0],[20,40,0]]);
 assert.equal(predicted.cost,16200);
 assert.equal(ops.lastPurchase(store,bran.id,day2).unitPrice,5000);
 assert.equal(ops.lastValuation(store,bran.id,day2).unitPrice,5200);
 assert.equal(m.reference(s,lookup(s,'org1'),day2),null);
 assert.equal(reports.journal(lookup(s,'org1'))[0].amount,null);
 s=r.saveTariff(s,'mag',{...input,effectiveDate:day2});
 for(const org of ['org1','org2','org3'])s=saveDay(s,org,day3,'25','r2'); // > recorded stock, not blocked
 assert.deepEqual(['org1','org2','org3'].map(org=>reports.journal(lookup(s,org)).map(row=>row.amount)),[
  [187500,null],[187500,null],[null,null]
 ]);
 assert.equal(ops.stockAt(m.mine(s)[0],maize.id,day3),120);
 assert.equal(ops.stockAt(m.mine(s)[0],bran.id,day3),1);
});
test('un tarif récent préremplit tous ses prix, zéro et vide distincts, puis s’applique aux seules bandes cochées',()=>{
 let s=r.saveTariff(state(),'mag',input);
 let store=m.mine(s)[0],formula=store.formulas[0];
 const draft=r.initialTariffDraft(store,formula,'2026-11-01');
 assert.deepEqual(draft.prices,{mais:'150',son:'4500'});
 assert.equal(draft.previous.code,1);
 assert.deepEqual(r.valueRecipe(formula.recipe,{...draft.prices,mais:'160'}).totals.map(x=>x.amount),[8000,7525]);
 const second={...input,id:'new-tariff',effectiveDate:'2026-11-01',prices:{...draft.prices,mais:'160'},targets:[select('org1')]};
 s=r.saveTariff(s,'mag',second);
 assert.equal(m.reference(s,lookup(s,'org1'),'2026-10-25').price,7125);
 assert.equal(m.reference(s,lookup(s,'org1'),'2026-11-01').price,7525);
 assert.equal(m.reference(s,lookup(s,'org2'),'2026-11-01').price,7125);
 assert.equal(m.reference(s,lookup(s,'org3'),'2026-11-01'),null);
 s=r.saveTariff(s,'mag',{...input,id:'blank-zero',prices:{mais:'0',son:''},targets:[]});
 store=m.mine(s)[0];formula=store.formulas[0];
 assert.deepEqual(r.initialTariffDraft(store,formula,'2026-11-01').prices,{mais:'0',son:''});
 s=r.saveRecipe(s,'mag',{...compose,ingredients:compose.ingredients.map(i=>i.id==='mais'?{...i,packKg:50}:i)});
 store=m.mine(s)[0];formula=store.formulas[0];
 const changed=r.initialTariffDraft(store,formula,'2026-11-01');assert.deepEqual(changed.prices,{mais:'',son:''});
 assert.equal(changed.sources.mais.kind,'changed');assert.equal(changed.sources.son.kind,'missing');
});
test('un premier tarif propose les derniers prix de stock connus, sans publier ni modifier les bandes',()=>{
 let s=state();const ops=require('../storeOps/model.cjs');
 let store=m.mine(s)[0],formula=store.formulas[0];
 const item=ops.recipeStockItem(store,formula.recipe.ingredients[0]);
 s=ops.recordBatch(s,'mag','purchase',{id:'test-stock',date:'2026-10-10',rows:[{ingredientId:item.id,quantity:'3',mode:'total',amount:'451'}]});
 store=m.mine(s)[0];formula=store.formulas[0];
 const draft=r.initialTariffDraft(store,formula,'2026-10-10');
 assert.deepEqual(draft.prices,{mais:'150',son:''});
 assert.equal(draft.sources.mais.kind,'purchase');assert.equal(draft.sources.mais.rounded,true);
 assert.equal(r.initialTariffDraft(store,formula,'2026-10-09').prices.mais,'');
 assert.equal(m.reference(s,lookup(s,'org1'),'2026-10-10'),null);
});

test('une formule locale sur ferme liée est reprise comme prix au sac, sans inventer les ingrédients',()=>{
 let s=state();
 s={...s,moduleLinkRequests:[{kind:'feed',status:'accepted',source:{storeId:'mag'},target:{orgId:'org1',farmId:'farm'}}]};
 s=a.updateBand(s,'org1','farm','band',b=>({...b,feedChanges:[{id:'manual',name:'Recette locale',day:1,stages:[{from:1,override:9000},{from:15,override:10000}]}]}));
 const scope=r.localPriceFormulas(s,'mag')[0];
 assert.equal(scope.name,'Recette locale');assert.deepEqual(scope.stages.map(x=>x.amount),[9000,10000]);
 s=r.importLocalFormula(s,'mag',scope,'imported');
 const f=m.mine(s)[0].formulas.find(x=>x.id==='imported');
 assert.deepEqual(r.priceStageDraft(m.mine(s)[0],f),{'age-1':'9000','age-2':'10000'});
 s=r.saveTariff(s,'mag',{id:'local-tariff',formulaId:f.id,prices:{'age-1':'7000','age-2':'8000'},effectiveDate:'2026-10-12',targets:[select('org1')]});
 const settings=require('../bandSettings/model.cjs');
 assert.equal(settings.bandReference(s,lookup(s,'org1'),2,'2026-10-11').price,9000);
 assert.equal(settings.bandReference(s,lookup(s,'org1'),3,'2026-10-12').price,7000);
 assert.equal(settings.bandReference(s,lookup(s,'org1'),15,'2026-10-24').price,8000);
 assert.equal(r.localPriceFormulas({...s,session:'stranger'},'mag').length,0);
});
test('réutiliser un tarif sauvegardé revalorise les rapports à la date choisie et pas les autres bandes',()=>{
 const reports=require('../reports/model.cjs');
 let s=state();const mk=(date)=>({date,sacks:2,heating:null,products:[],feedRate:{price:1000}});
 for(const org of ['org1','org2'])s=a.updateBand(s,org,'farm','band',b=>({...b,reports:{
  '2026-10-10':mk('2026-10-10'),'2026-10-11':mk('2026-10-11'),'2026-10-12':mk('2026-10-12')
 }}));
 s=r.saveTariff(s,'mag',{...input,targets:[]});
 s=r.applySavedTariff(s,'mag','test1','2026-10-11',[select('org1')]);
 assert.deepEqual(reports.journal(lookup(s,'org1')).map(x=>x.amount),[15000,15000,2000]);
 assert.deepEqual(reports.journal(lookup(s,'org2')).map(x=>x.amount),[2000,2000,2000]);
 const p=reports.feedPeriods(lookup(s,'org1'));
 assert.deepEqual(p.map(x=>[x.firstDay,x.lastDay,x.days,x.quantity,x.amount,x.code]),[[1,1,1,2,2000,null],[2,3,2,4,30000,1]]);
 assert.equal(r.linkedFarmRows(s,'mag').length,1);
 assert.equal(m.mine(s)[0].tariffs.length,1);
});
test('un changement de tarif au milieu d’un âge crée une nouvelle période, puis le nouvel âge',()=>{
 const reports=require('../reports/model.cjs');let s=r.saveTariff(state(),'mag',input);
 s=r.saveTariff(s,'mag',{...input,id:'other',effectiveDate:'2026-10-13',prices:{mais:'160',son:'4500'},targets:[select('org1')]});
 const b=lookup(s,'org1');
 const dates=['2026-10-10','2026-10-11','2026-10-13','2026-10-14','2026-10-25'];
 const records=Object.fromEntries(dates.map(date=>[date,{date,sacks:2,heating:null,products:[],feedRate:m.reference(s,b,date)}]));
 const p=reports.feedPeriods({...b,reports:records});
 assert.deepEqual(p.map(x=>[x.age,x.code,x.quantity,x.amount]),[['Pré-démarrage',1,4,30000],['Pré-démarrage',2,4,32000],['Finition',2,2,15050]]);
 assert.equal(p.reduce((n,x)=>n+x.amount,0),reports.journal({...b,reports:records}).reduce((n,x)=>n+x.amount,0));
});

test('date de référence 25 décembre : application rétroactive au 24, autonome pour chaque bande',()=>{
 const reports=require('../reports/model.cjs');
 const mk=date=>({date,sacks:2,heating:null,products:[],feedRate:{price:1000}});
 const dates=['2026-12-23','2026-12-24','2026-12-25','2026-12-26'];
 let s=state();
 for(const org of ['org1','org2','org3'])s=a.updateBand(s,org,'farm','band',b=>({...b,arrivalDate:'2026-12-22',sacks:8,reports:Object.fromEntries(dates.map(d=>[d,mk(d)]))}));
 s=r.saveTariff(s,'mag',{...input,effectiveDate:'2026-12-25',targets:[select('org1')]});
 const original=JSON.stringify(s.feedStores),org1=JSON.stringify(lookup(s,'org1'));
 assert.equal(r.applicationDate(lookup(s,'org2'),'mag',s.feedStores[0].tariffs[0],'2026-12-24','2026-12-25'),'2026-12-24');
 assert.throws(()=>r.applySavedTariff(s,'mag','test1','2026-02-30',[select('org2')]),/date valide/);
 s=r.applySavedTariff(s,'mag','test1','2026-12-24',[select('org2')]);
 assert.equal(JSON.stringify(lookup(s,'org1')),org1);
 assert.equal(JSON.stringify(s.feedStores),original);
 assert.deepEqual(reports.journal(lookup(s,'org2')).map(x=>x.amount),[15000,15000,15000,2000]);
 assert.deepEqual(reports.journal(lookup(s,'org3')).map(x=>x.amount),[2000,2000,2000,2000]);
 s=r.applySavedTariff(s,'mag','test1','2026-12-24',[select('org1')]);
 assert.equal(lookup(s,'org1').reports['2026-12-24'].feedRate.price,7500);
 assert.equal(lookup(s,'org1').reports['2026-12-23'].feedRate.price,1000);
 assert.equal(r.applicationDate(lookup(s,'org1'),'mag',s.feedStores[0].tariffs[0],null,'2026-12-25'),'2026-12-24');
 assert.equal(reports.feedPeriods(lookup(s,'org1')).filter(p=>p.code===1).length,1);
 // Un tarif ultérieur explicite est prioritaire ; l'ancien ne modifie pas les autres dates.
 s=r.saveTariff(s,'mag',{...input,id:'another',effectiveDate:'2026-12-26',prices:{mais:'200',son:'4500'},targets:[select('org2')]});
 s=r.applySavedTariff(s,'mag','test1','2026-12-23',[select('org2')]);
 assert.equal(lookup(s,'org2').reports['2026-12-23'].feedRate.price,7500);
 assert.equal(lookup(s,'org2').reports['2026-12-26'].feedRate.price,10000);
});
