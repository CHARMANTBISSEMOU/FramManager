'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),i=require('../inventory/model.cjs'),p=require('./pharmacy.cjs'),r=require('./model.cjs');
const ids={orgId:'test-org',farmId:'test-north',bandId:'test-band'};
const {orgId:o,farmId:f,bandId:b}=ids,d='2024-01-03',d2='2024-01-04';
const farm=(s,id=f)=>a.orgOf(s,o).farms.find(x=>x.id===id);
const band=s=>farm(s).bands[0];
const stock=s=>farm(s).inventory.vet;
const draft=(s,date,data)=>a.updateBand(s,o,f,b,x=>r.saveDraft(x,date,data),'band.reports.write');
const row=(s,date,qty)=>({...p.select({id:'row',quantity:qty},p.choices(s,ids)[0],date)});
const save=(s,scope=d,start=0)=>p.save(s,ids,scope,()=>String(++start));
function fixture(){
 let s={...a.initialState(),session:'owner'};
 s=a.createCompany(s,{id:o,name:'Organisation fictive'});
 s=a.createFarm(s,o,{id:f,name:'Ferme nord'});
 s=a.createFarm(s,o,{id:'south',name:'Ferme sud'});
 s=a.createBand(s,o,f,{id:b,name:'Bande fictive',type:'Type fictif',arrivalDate:'2024-01-01',received:10});
 s=a.addFarmCatalogItem(s,o,f,'vetProducts','PRODUIT NORD').state;
 s=a.addFarmCatalogItem(s,o,f,'vetProducts','Ancien libellé').state;
 s=i.setModuleEnabled(s,o,'vet',true);
 for(const [farm,id,name] of [[f,'north-product','Produit Nord'],['south','south-product','Produit Sud']]){
  s=i.addItem(s,o,farm,'vet',{id,name,unit:'flacon'});
  s=i.setPrice(s,o,farm,'vet',id,{id:'price',effectiveDate:d,amount:farm===f?'800':'300'});
 }
 return i.recordMovement(s,o,f,'vet','north-product',{id:'in',date:'2024-01-02',quantity:'5',direction:'in',reason:'Stock de test'});
}
test('catalogue de la ferme et anciens libellés sans doublon ; stock et prix enregistrés avec le rapport',()=>{
 let s=fixture();
 assert.deepEqual(p.choices(s,ids).map(x=>x.name),['Produit Nord','Ancien libellé']);
 const v=row(s,d,'1,5');
 assert.equal(v.unit,'flacon');assert.equal(v.price,'800');
 s=save(draft(s,d,{products:[v]}));
 assert.equal(i.availableMilli(stock(s),'north-product'),3500);
 assert.equal(i.availableMilli(farm(s,'south').inventory.vet,'south-product'),0);
 assert.equal(r.journal(band(s))[0].amount,1200);
 assert.equal(save(s),s);
 assert.deepEqual(p.choices(s,{...ids,bandId:'incorrect'}),[]);
});
test('une correction ajuste la différence, conserve le prix et peut retirer la dernière ligne',()=>{
 let s=fixture();
 s=save(draft(s,d,{products:[row(s,d,'2')]}));
 s=i.setPrice(s,o,f,'vet','north-product',{id:'new',effectiveDate:d,amount:'900'});
 const prior=r.draftShape(band(s),d).products[0];
 assert.equal(p.select(prior,p.choices(s,ids)[0],d).price,'800');
 s=save(draft(s,d,{products:[{...prior,quantity:'1'}]}),d,1);
 assert.equal(stock(s).movements.at(-1).deltaMilli,1000);
 assert.throws(()=>i.reverseMovement(s,o,f,'vet',stock(s).movements.at(-1).id,{id:'rev',date:d,reason:'test'}),/rapport/);
 s=save(draft(s,d,{products:[]}),d,2);
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
 assert.equal(r.journal(band(s)).length,0);
});
test('un lot incomplet ne valide rien si le stock manque ; deux jours et un vide fonctionnent',()=>{
 let s=fixture();
 s=draft(s,d,{products:[row(s,d,'2')]});
 s=draft(s,d2,{products:[row(s,d2,'4')]});
 s=draft(s,'2024-01-05',{products:[]});
 const scope={start:d,end:'2024-01-05'};
 assert.throws(()=>save(s,scope),/Produit Nord.*2024-01-04/);
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
 assert.equal(Object.keys(r.records(band(s))).length,0);
 assert.equal(Object.keys(r.reportDrafts(band(s))).length,3);
 s=save(draft(s,d2,{products:[row(s,d2,'3')]}),scope);
 assert.equal(Object.keys(r.records(band(s))).length,2);
 assert.equal(i.availableMilli(stock(s),'north-product'),0);
});
test('gestionnaire de la bande peut enregistrer, sans gérer le stock ni croiser les fermes',()=>{
 let s=fixture();
 const org=a.orgOf(s,o);
 s={...s,session:'writer',organisations:[{...org,members:[...org.members,{id:'writer',active:true,role:'manager',farms:[f],bands:[b]}]}]};
 assert.equal(i.canEdit(s,o,f,'vet'),false);
 assert.throws(()=>save(draft(s,d,{products:[{id:'row',name:'Produit Sud',quantity:'1',catalogId:'south-product',unit:'flacon'}]})),/cette ferme/);
 s=save(draft(s,d,{products:[row(s,d,'1')]}));
 assert.equal(i.availableMilli(stock(s),'north-product'),4000);
 assert.throws(()=>save({...s,session:null}),/non autorisée/);
});
test('le rapport manuel reste possible module désactivé, prix vide différent de zéro',()=>{
 let s=i.setModuleEnabled(fixture(),o,'vet',false);
 assert.equal(p.choices(s,ids).some(x=>x.item),false);
 s=save(draft(s,d,{products:[{id:'manual',name:'Produit ponctuel',quantity:'1',price:''}]}));
 assert.equal(r.journal(band(s))[0].amount,null);
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
});
