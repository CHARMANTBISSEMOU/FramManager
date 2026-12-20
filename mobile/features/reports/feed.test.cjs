'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),inv=require('../inventory/model.cjs'),m=require('../bandSettings/model.cjs'),r=require('./model.cjs'),reports=require('./pharmacy.cjs');
const ids={orgId:'org',farmId:'north',bandId:'band'};
const {orgId:o,farmId:f,bandId:b}=ids, d1='2024-01-01',d2='2024-01-02',d3='2024-01-03';
function fixture(){
 let s=a.createCompany({...a.initialState(),session:'test'},{id:o,name:'Organisation fictive'});
 for(const f of ['north','south']){
  s=a.createFarm(s,o,{id:f,name:'Ferme '+f});
  s=a.createBand(s,o,f,{id:b,name:'Bande '+f,type:'Type fictif',arrivalDate:d1,received:20});
 }
 s=inv.setModuleEnabled(s,o,'feed',true);
 for(const [f,id,amount] of [['north','early','100'],['north','later','150'],['south','south-only','300']]){
  s=inv.addItem(s,o,f,'feed',{id,name:'Aliment '+id,unit:'sac'});
  s=inv.setPrice(s,o,f,'feed',id,{id:'base-price',effectiveDate:d1,amount});
  s=inv.recordMovement(s,o,f,'feed',id,{id:'in-'+id,date:d1,quantity:'10',direction:'in',reason:'Entrée de test'});
 }
 return s;
}
const farm=(s,id=f)=>a.orgOf(s,o).farms.find(x=>x.id===id);
const band=(s,id=f)=>farm(s,id).bands[0];
const catalog=s=>farm(s).inventory.feed.items;
const formula=(id,day,extra={})=>({id,name:'Formule locale',day,stages:[{from:1,itemId:'early'}, {from:3,itemId:'later',...extra}]});
const apply=(s,input)=>a.updateBand(s,o,f,b,x=>m.confirmFormula(x,input,catalog(s)));
const save=(s,date,value,id)=>reports.save(a.updateBand(s,o,f,b,x=>r.saveDraft(x,date,{sacks:value})),ids,date,()=>id);
const charges=s=>r.journal(band(s)).sort((x,y)=>x.date.localeCompare(y.date)).map(x=>x.amount);
const stock=(s,id='early')=>inv.availableMilli(farm(s).inventory.feed,id);
test('les saisies utilisent le stade à l’âge réel et le prix daté uniquement dans leur ferme',()=>{
 let s=apply(fixture(),formula('initial',1));
 s=save(s,d2,'1,5','d2');
 s=save(s,d3,'2','d3');
 assert.deepEqual(charges(s),[150,300]);
 assert.deepEqual([stock(s),stock(s,'later')],[8500,8000]);
 assert.throws(()=>apply(s,{id:'invalid',name:'Autre ferme',day:1,stages:[{from:1,itemId:'south-only'}]}),/cette ferme/);
 assert.equal(inv.availableMilli(farm(s,'south').inventory.feed,'south-only'),10000);
});
test('nouveau prix du catalogue ne réécrit pas les rapports ; revalorisation confirmée à partir du jour choisi',()=>{
 let s=apply(fixture(),formula('initial',1));
 s=save(save(save(s,d1,'1','m1'),d2,'2','m2'),d3,'1','m3');
 s=inv.setPrice(s,o,f,'feed','later',{id:'new-price',effectiveDate:d3,amount:'200'});
 assert.deepEqual(charges(s),[100,200,150]);
 s=apply(s,formula('future',5,{override:'300'}));
 const correction=formula('correction',2,{override:'180'});
 const preview=m.verifyFormula(band(s),correction,catalog(s));
 assert.equal(preview.delta,30);
 assert.deepEqual(preview.reports.map(x=>x.day),[2,3]);
 const before=farm(s).inventory.feed.movements;
 s=apply(s,correction);
 assert.deepEqual(charges(s),[100,200,180]);
 assert.equal(farm(s).inventory.feed.movements,before);
 assert.equal(m.entryAt(m.history(band(s)),6).id,'correction');
 s=save(JSON.parse(JSON.stringify(s)),d3,'2','edit');
 assert.deepEqual(charges(s),[100,200,360]);
 assert.equal(stock(s,'later'),8000);
});
test('échec de stock atomique et correction à la baisse ; pas de coût fictif avant configuration',()=>{
 let s=fixture();
 s=save(s,d1,'1','missing');
 assert.deepEqual(charges(s),[null]);
 assert.equal(stock(s),10000);
 s=apply(s,formula('initial',1));
 assert.deepEqual(charges(s),[100]);
 assert.equal(stock(s),10000);
 assert.throws(()=>save(s,d2,'11','large'),/Stock insuffisant.*Aliment early/);
 assert.equal(r.records(band(s))[d2],undefined);
 s=save(s,d2,'2','valid');
 s=save(s,d2,'0','clear');
 assert.equal(stock(s),10000);
 assert.deepEqual(charges(s),[100,0]);
});
test('Magasin désactivé : prix propre à la bande possible et aucune sortie de stock',()=>{
 let s=inv.setModuleEnabled(fixture(),o,'feed',false);
 s=a.updateBand(s,o,f,b,x=>m.confirmFormula(x,{id:'manual',name:'Prix manuel',day:1,stages:[{from:1,override:'90'}]},[]));
 s=save(s,d1,'1,5','manual-report');
 assert.deepEqual(charges(s),[135]);
 assert.equal(stock(s),10000);
});
