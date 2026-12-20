'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),m=require('./model.cjs');
const ids=['org','farm','band'];
const d1='2026-11-01',d2='2026-11-02',d3='2026-11-03',d4='2026-11-04',d6='2026-11-06';
const fuel=(quantity,price,type='Bois')=>({type,quantity:String(quantity),price:String(price)});
const band=s=>a.orgOf(s,ids[0]).farms[0].bands[0];
function fixture(){
 let s=a.createCompany({...a.initialState(),session:'owner'},{id:'org',name:'Organisation fictive'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme fictive'});
 s=a.createBand(s,'org','farm',{id:'band',name:'Bande fictive',type:'Type fictif',arrivalDate:d1,received:50});
 return a.updateBand(s,...ids,b=>{
  b=m.saveReport(b,d1,{fuel:fuel(2,500),sacks:'1',deaths:'1',products:[{id:'p',name:'Produit fictif',quantity:'2',price:'10'}]},'r1');
  b=m.saveReport(b,d2,{observations:'Sans chauffage'},'r2');
  b=m.saveReport(b,d4,{fuel:fuel(1,1000,'Gaz')},'r4');
  b=m.saveReport(b,d6,{heating:'1200'},'r6');
  b=m.addExpense(b,{id:'receipt',category:'heating',date:d3,label:'Achat distinct',amount:'300'});
  return m.saveDraft(b,d1,{...m.draftShape(b,d1),observations:'Note non encore enregistrée'});
 });
}
test('suivant parcourt les jours de chauffage saisis, pas les jours vides ni les achats manuels',()=>{
 const b=band(fixture());
 assert.deepEqual(m.heatingDays(b),[d1,d4,d6]);
 assert.deepEqual(m.heatingPosition(b,d1),{position:1,total:3,previous:null,next:d4});
 assert.deepEqual(m.heatingPosition(b,d4),{position:2,total:3,previous:d1,next:d6});
 assert.deepEqual(m.heatingPosition(b,d6),{position:3,total:3,previous:d4,next:null});
 assert.equal(m.heatingPosition(b,d2),null);assert.equal(m.heatingPosition(b,d3),null);
});
test('enregistrer puis suivant modifie les coûts en place et préserve les autres lignes et le brouillon',()=>{
 const before=band(fixture());
 let after=m.editHeating(before,d1,{fuel:fuel(3,500)},'fix-1',before.reports[d1].rev);
 after=m.editHeating(after,d4,{fuel:fuel(2,1000,'Gaz')},'fix-4',after.reports[d4].rev);
 const newRows=m.journal(after).filter(x=>x.category==='heating');
 assert.equal(newRows.length,4);
 assert.deepEqual(newRows.map(x=>x.amount),[1200,2000,300,1500]);
 assert.equal(m.totalCharges(after)-m.totalCharges(before),1500);
 assert.equal(after.reports[d1].products,before.reports[d1].products);
 assert.equal(after.reports[d1].sacks,before.reports[d1].sacks);
 assert.equal(after.live,before.live);
 assert.equal(after.reports[d2],before.reports[d2]);
 assert.equal(after.reportDrafts[d1].observations,'Note non encore enregistrée');
 assert.equal(after.reportDrafts[d1].fuel.quantity,'3');
 assert.equal(after.localOutbox.length,before.localOutbox.length+2);
 assert.equal(m.editHeating(after,d4,{fuel:fuel(2,1000,'Gaz')},'fix-4',1),after);
});
test('anciens montants compatibles et aucun enregistrement si saisie invalide ou version périmée',()=>{
 const b=band(fixture());
 const out=m.editHeating(b,d6,{legacyAmount:'1400'},'fix-6',1);
 assert.equal(out.reports[d6].heating,1400);
 assert.equal(out.reports[d6].fuel,null);
 assert.equal(m.editHeating(out,d6,{legacyAmount:'1400'},'noop',2),out);
 assert.throws(()=>m.editHeating(out,d6,{legacyAmount:'1200'},'stale',1),/a changé/);
 assert.throws(()=>m.editHeating(b,d4,{fuel:{type:'Gaz',quantity:'2',price:''}},'bad',1),/obligatoire/);
 assert.throws(()=>m.editHeating(b,d2,{fuel:fuel(2,4)},'absent',1),/Aucun chauffage/);
 assert.throws(()=>m.editHeating({...b,archived:true},d4,{fuel:fuel(2,4)},'archived',1),/lecture seule/);
});
test('un comptable autorisé corrige le coût, pas le reste du rapport',()=>{
 const s=fixture(),org=a.orgOf(s,'org');
 const accountant={...s,session:'user',organisations:[{...org,members:[...org.members,{id:'user',role:'accountant',active:true,farms:['farm'],bands:['band']}]}]};
 assert.equal(a.can(org,'user','band.reports.write'),false);
 const next=a.updateBand(accountant,...ids,x=>m.editHeating(x,d1,{fuel:fuel(4,500)},'expense-heating',1),'band.expenses.write');
 assert.equal(band(next).reports[d1].deaths,1);
 assert.equal(band(next).reports[d1].heating,2000);
 assert.throws(()=>a.updateBand({...accountant,session:'stranger'},...ids,x=>m.editHeating(x,d1,{fuel:fuel(4,500)},'restricted',1),'band.expenses.write'));
});
