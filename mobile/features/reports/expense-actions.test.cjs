'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('./model.cjs'),a=require('../access/model.cjs'),ph=require('./pharmacy.cjs'),inv=require('../inventory/model.cjs');
const route={orgId:'org',farmId:'farm',bandId:'band'},d='2026-12-20';
const getBand=s=>s.organisations[0].farms[0].bands[0],getInv=s=>s.organisations[0].farms[0].inventory;
function fixture(){
 let s=a.createCompany({...a.initialState(),session:'tester'},{id:'org',name:'Entreprise test'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme test'});
 s=a.createBand(s,'org','farm',{id:'band',name:'Bande test',type:'chair',arrivalDate:d,received:100});
 for(const kind of ['feed','vet'])s=inv.setModuleEnabled(s,'org',kind,true);
 s=inv.addItem(s,'org','farm','feed',{id:'feed',name:'Aliment test',unit:'sac'});
 s=inv.addItem(s,'org','farm','vet',{id:'vet',name:'Vitamine test',unit:'g'});
 s=inv.addItem(s,'org','farm','vet',{id:'other',name:'Autre produit',unit:'g'});
 for(const [kind,id,quantity] of [['feed','feed','20'],['vet','vet','500'],['vet','other','50']]){
  s=inv.recordMovement(s,'org','farm',kind,id,{id:'in-'+id,date:d,quantity,direction:'in',reason:'Achat test'});
 }
 s=a.updateBand(s,'org','farm','band',b=>({...b,live:95,deaths:4,consumed:1,sacks:3,reports:{[d]:{date:d,rev:1,deaths:4,consumed:1,sacks:3,feedStockId:'feed',feedRate:{price:8000,itemId:'feed'},heating:4000,fuel:{type:'Gaz',quantity:2,price:2000},observations:'à conserver',products:[{id:'p',name:'Vitamine test',catalogId:'vet',unit:'g',quantity:100,price:10},{id:'p2',name:'Autre produit',catalogId:'other',unit:'g',quantity:10,price:3}]}}}));
 const farm=s.organisations[0].farms[0];
 farm.inventory={...farm.inventory,...Object.fromEntries(['vet','feed'].map(kind=>[kind,inv.reconcileReports(farm.inventory[kind],'band',[getBand(s).reports[d]],s.session,kind)]))};
 return s;
}
const correction=(s,key,input,id)=>{const b=getBand(s),row=m.journal(b).find(x=>x.id===key);return ph.changeReportCharge(s,route,row,input,id,b.reports[d].rev);};
test('dépense manuelle modifiée et supprimée sans duplication ni perte du justificatif ou des autres lignes',()=>{
 let b=getBand(fixture());
 b=m.addExpense(b,{id:'one',category:'misc',date:d,label:'Transport',amount:'3000',attachment:'photo'});
 b=m.addExpense(b,{id:'two',category:'heating',date:d,label:'Gaz',amount:'2000'});
 const original=b.manualExpenses[0],before=m.totalCharges(b);
 b=m.changeManualExpense(b,'one',{date:d,label:'Transport corrigé',amount:'4500'},'edit-one',original);
 assert.equal(b.manualExpenses.length,2);assert.equal(b.manualExpenses[0].attachment,'photo');assert.equal(m.totalCharges(b),before+1500);
 assert.throws(()=>m.changeManualExpense(b,'one',null,'stale',original),/a changé/);
 b=m.changeManualExpense(b,'one',null,'delete-one',b.manualExpenses[0]);
 assert.deepEqual(b.manualExpenses.map(x=>x.id),['two']);assert.equal(m.totalCharges(b),before-3000);
 assert.equal(b.localOutbox.at(-1).payload.deleted,true);
});
test('aliment et pharmacie : correction et suppression ciblées avec restitution de stock et prix historique inchangé',()=>{
 let s=fixture();assert.equal(inv.availableMilli(getInv(s).feed,'feed'),17000);assert.equal(inv.availableMilli(getInv(s).vet,'vet'),400000);
 s=correction(s,d+'/feed',{quantity:'2,5'},'edit-feed');
 assert.equal(getBand(s).sacks,2.5);assert.equal(getBand(s).reports[d].feedRate.price,8000);assert.equal(inv.availableMilli(getInv(s).feed,'feed'),17500);
 s=correction(s,d+'/feed',null,'delete-feed');
 assert.equal(getBand(s).reports[d].sacks,null);assert.equal(getBand(s).sacks,0);assert.equal(inv.availableMilli(getInv(s).feed,'feed'),20000);
 s=correction(s,d+'/p',{quantity:'40'},'edit-vet');
 assert.equal(getBand(s).reports[d].products[0].price,10);assert.equal(inv.availableMilli(getInv(s).vet,'vet'),460000);
 s=correction(s,d+'/p',null,'delete-vet');
 assert.deepEqual(getBand(s).reports[d].products.map(x=>x.id),['p2']);assert.equal(inv.availableMilli(getInv(s).vet,'vet'),500000);assert.equal(inv.availableMilli(getInv(s).vet,'other'),40000);
 assert.equal(getBand(s).reports[d].heating,4000);assert.equal(getBand(s).reports[d].observations,'à conserver');assert.equal(getBand(s).live,95);
 s=correction(s,d+'/heating',null,'delete-heat');
 assert.equal(getBand(s).reports[d].heating,null);assert.equal(getBand(s).reports[d].fuel,null);assert.equal(getBand(s).reports[d].deaths,4);
 assert.equal(m.journal(getBand(s)).length,1);
});
test('protéger les brouillons et refuser une correction devenue obsolète',()=>{
 let b=getBand(fixture());const row=m.journal(b).find(x=>x.id===d+'/feed');
 b=m.saveDraft(b,d,{...m.draftShape(b,d),sacks:'9',observations:'brouillon'});
 assert.throws(()=>m.changeReportExpense(b,row,null,'delete',1),/brouillon/);
 assert.throws(()=>m.changeReportExpense(b,row,null,'stale',0),/rapport a changé/);
 b=m.saveDraft(b,d,{...m.draftShape(b,d),sacks:'3',observations:'brouillon'});
 b=m.changeReportExpense(b,row,{quantity:'2'},'ok',1);
 assert.equal(b.reportDrafts[d].observations,'brouillon');assert.equal(b.reportDrafts[d].sacks,'2');assert.equal(b.reports[d].observations,'à conserver');
});
