'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),i=require('../inventory/model.cjs'),r=require('./model.cjs'),p=require('./pharmacy.cjs');
const {getResult,pdfSource}=require('../sales/result.cjs'),forecast=require('../vetForecast/model.cjs').forecast,{html}=require('../vetForecast/pdf.cjs');
const day='2024-03-01',today='2024-03-02',o='org',f='farm';
const route=bandId=>({orgId:o,farmId:f,bandId}), farm=s=>a.orgOf(s,o).farms[0],data=s=>i.list(s,o,f,'vet');
function fixture(){
 let s=a.createCompany({...a.initialState(),session:'owner'},{id:o,name:'Élevage démo'});
 s=a.createFarm(s,o,{id:f,name:'Ferme du Nord'});return i.setModuleEnabled(s,o,'vet',true);
}
const createBand=(s,id,n=100)=>a.createBand(s,o,f,{id,name:'Bande '+id,type:'chair',arrivalDate:day,received:n});
let idx=0;
function useReport(s,id,amount){
 const choice=p.choices(s,route(id)).find(x=>x.item?.id==='article');
 const line=p.select({id:'row',quantity:String(amount)},choice,day);
 s=a.updateBand(s,o,f,id,x=>r.saveDraft(x,day,{products:[line]}),'band.reports.write');
 return p.save(s,route(id),day,()=>String(++idx));
}
test('5 boîtes de 1 kg → stock g → trois rapports et coût historique → prévision et sources PDF',()=>{
 let s=i.createVetProduct(fixture(),o,f,{purchaseMode:'package',id:'article',name:'Produit Exemple',type:'boîte',measure:'kg',count:'5',capacity:'1',unitPrice:'4500',effectiveDate:day,boughtOn:day});
 for(const id of ['a','b','c']){
  s=useReport(createBand(s,id),id,125);
  const band=farm(s).bands.find(x=>x.id===id);
  assert.equal(r.totalCharges(band),563);
  assert.equal(getResult(band).chargesConfirmees,563);
  assert.equal(pdfSource(band,'band').result.charges,563);
  s=a.archiveBand(s,o,f,id,day);
 }
 assert.equal(i.availableMilli(data(s),'article'),4625000);
 s=i.editVetProduct(s,o,f,'article',{id:'pack-edit',name:'Produit Exemple',measure:'g',type:'boîte',capacity:'500',effectiveDate:today});
 assert.equal(r.totalCharges(farm(s).bands[0]),563);
 const q=forecast(s,{...route(),today,type:'chair',subjects:4000});
 assert.ok(!q.error,q.error);
 assert.deepEqual(q.rows[0],{id:'article',name:'Produit Exemple',unit:'g',available:4625,expected:5000,missing:375,depletion:1,packs:1,cost:4500});
 assert.match(html(q),/Produit Exemple/);assert.match(html(q),/4[\s\u202f]500 FCFA/);
});
test('sans stock le rapport reste valorisable ; article archivé restitue seulement les quantités déjà sorties',()=>{
 let s=i.createVetProduct(fixture(),o,f,{purchaseMode:'bulk',id:'article',name:'Produit Exemple',measure:'ml',unitPrice:'10',effectiveDate:day});
 s=useReport(createBand(s,'zero'),'zero',2);
 assert.equal(i.availableMilli(data(s),'article'),-2000);assert.equal(r.totalCharges(farm(s).bands[0]),20);
 s=i.vetCount(s,o,f,'article',{id:'count',date:day,quantity:'25',reason:'Comptage réel'});
 s=useReport(createBand(s,'active'),'active',25);
 assert.equal(i.availableMilli(data(s),'article'),0);
 s=i.setArchived(s,o,f,'vet','article',true);
 const old=farm(s).bands.find(x=>x.id==='active');
 s=a.updateBand(s,o,f,'active',x=>r.saveDraft(x,day,{...r.draftShape(old,day),products:[]}),'band.reports.write');
 s=p.save(s,route('active'),day,()=>String(++idx));
 assert.equal(i.availableMilli(data(s),'article'),25000);
 assert.equal(r.totalCharges(farm(s).bands.find(x=>x.id==='active')),0);
});
