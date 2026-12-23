'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),i=require('../inventory/model.cjs'),p=require('./pharmacy.cjs'),r=require('./model.cjs'),cat=require('../inventory/categories.cjs');
const day='2024-03-01', nextDay='2024-03-02',scope={orgId:'org',farmId:'farm',bandId:'band'};
const f=s=>a.orgOf(s,'org').farms[0],b=s=>f(s).bands[0],data=s=>i.list(s,'org','farm','vet');
function fixture(){
 let s=a.createCompany({...a.initialState(),session:'owner'},{id:'org',name:'Entreprise fictive'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme fictive'});s=a.createBand(s,'org','farm',{id:'band',name:'Bande fictive',type:'Chair',arrivalDate:day,received:100});
 return i.setModuleEnabled(s,'org','vet',true);
}
const save=(s,date,products,id,other={})=>p.save(a.updateBand(s,'org','farm','band',band=>r.saveDraft(band,date,{...other,products}),'band.reports.write'),scope,date,()=>id,true);
test('création depuis rapport : 2 L = 2 000 ml ; prix d’achat et total chauffage dès saisie',()=>{
 let s=fixture();
 const created=p.createAndSelect(s,scope,day,day,{purchaseMode:'bulk',name:'Produit liquide',category:'Antioxydants',measure:'L',quantity:'2',total:'6000'},'liquide',{products:[{id:'row',name:'',quantity:''}]},'row');s=created.state;
 assert.equal(data(s).items[0].category,'Antioxydants');assert.equal(data(s).items[0].unit,'ml');
 assert.equal(i.availableMilli(data(s),'liquide'),2000000);
 assert(cat.choices(data(s).items).includes('Antioxydants'));
 const line={...created.draft.products[0],quantity:'100',price:'999999'};// bogus report-rate ignored
 assert.equal(r.heatingTotal({fuel:{type:'Gaz',quantity:'2,5',price:'2000'}}),5000);
 assert.equal(r.heatingTotal({fuel:{type:'Gaz',quantity:'2',price:''}}),null);
 s=save(s,day,[line],'r1',{fuel:{type:'Gaz',quantity:'2,5',price:'2000'}});
 assert.equal(r.journal(b(s)).find(x=>x.category==='vet').amount,300);
 assert.equal(b(s).reports[day].heating,5000);assert.equal(i.availableMilli(data(s),'liquide'),1900000);
 assert.equal(r.totalCharges(b(s)),5300);
 s=i.setPrice(s,'org','farm','vet','liquide',{id:'later',effectiveDate:day,amount:'99'});
 assert.equal(r.journal(b(s)).find(x=>x.category==='vet').amount,300); // confirmed cost immutable
});
test('achat sans prix : stock en g et rapport en attente, complément depuis pharmacie sans double mouvement',()=>{
 let s=fixture();
 const create=p.createAndSelect(s,scope,day,day,{purchaseMode:'bulk',name:'Autre produit',category:'',measure:'kg',quantity:'2'},'solid',{products:[{id:'row',quantity:''}]},'row');s=create.state;
 assert.equal(data(s).items[0].category,'');assert.equal(data(s).items[0].unit,'g');
 s=save(s,day,[{...create.draft.products[0],quantity:'100'}],'r2');
 assert.equal(r.journal(b(s))[0].amount,null);assert.equal(i.availableMilli(data(s),'solid'),1900000);
 const count=data(s).movements.length;
 s=i.completeVetPurchasePrice(s,'org','farm','solid','solid',{id:'priced',total:'4000'});
 assert.equal(r.journal(b(s))[0].amount,200);assert.equal(data(s).movements[0].receipt.amountTotal,4000);
 assert.equal(data(s).movements.length,count);assert.equal(i.availableMilli(data(s),'solid'),1900000);
 assert.equal(r.totalCharges(b(s)),200);
 assert.throws(()=>i.completeVetPurchasePrice(s,'org','farm','solid','solid',{id:'again',total:'9000'}),/déjà/);
});
test('achats ultérieurs : prix daté, quantité toujours g/ml et pas de prix saisi dans rapport',()=>{
 let s=fixture();
 s=i.createVetProduct(s,'org','farm',{id:'p',name:'Produit test',purchaseMode:'bulk',measure:'ml',category:'Vitamines',boughtOn:day,effectiveDate:day});
 s=i.vetPurchase(s,'org','farm','p',{id:'purchase',date:nextDay,quantity:'1.5',measure:'L',total:'3000'});
 const choice=p.choices(s,scope).find(x=>x.item?.id==='p');
 const row=p.select({id:'a',quantity:'50'},choice,nextDay);
 s=save(s,nextDay,[row],'r3');assert.equal(r.journal(b(s))[0].amount,100);
 assert.equal(i.availableMilli(data(s),'p'),1450000);
 assert.throws(()=>save(s,day,[{id:'old',name:'Ancien produit',quantity:'1',unit:'kg',price:'99'}],'r4'),/g ou ml/);
 s=save(s,day,[{id:'old',name:'Produit ponctuel',quantity:'1',unit:'g',price:'99'}],'r5');
 assert.equal(r.journal(b(s)).find(x=>x.productId==='old').amount,null);
 assert.equal(b(s).reports[day].products[0].unit,'g');
});
