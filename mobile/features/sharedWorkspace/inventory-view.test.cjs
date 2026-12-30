'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),a=require('../access/model.cjs'),inv=require('../inventory/model.cjs');
const {createLocalProfile}=require('../access/local-profile.cjs'),{farmStock,cleanStock}=require('./inventory-view.cjs'),{buildGrant}=require('./grant.cjs'),{stockScopesFor}=require('./owner-sync.cjs');
test('farm-level stock projection is scoped, shows negative declared balance and never copies receipts',()=>{
 const scope={orgId:'org',farmId:'farm'};
 let s=createLocalProfile(a.initialState(),'local-owner-inventory','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise'});s=a.updatePublicProfile(s,'org',{published:true,description:'Fiche',onlineUid:'cloud-owner'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});s=inv.setModuleEnabled(s,'org','feed',true);
 s=inv.addItem(s,'org','farm','feed',{id:'feed-item',name:'Aliment fictif',unit:'sac'});
 s=inv.setPrice(s,'org','farm','feed','feed-item',{id:'price-fake',effectiveDate:'2026-12-01',amount:15000});
 s=inv.recordMovement(s,'org','farm','feed','feed-item',{id:'movement-fake',date:'2026-12-02',direction:'out',quantity:3,reason:'Déclaration fictive'});
 const stock=farmStock(s,scope,'2026-12-03');
 assert.deepEqual(stock,{feed:{enabled:true,items:[{id:'feed-item',name:'Aliment fictif',unit:'sac',stockMilli:-3000,price:15000}]},vet:{enabled:false,items:[]}});
 assert.deepEqual(cleanStock({...stock,feed:{enabled:true,items:[{...stock.feed.items[0],supplier:'Private',receipt:'file://private'}]}}),stock);
 const org=a.orgOf(s,'org'),custom={...org,roles:[...org.roles,{id:'stock-reader',label:'Magasinier',rights:['farm.inventory.manage']}]};
 const grant=buildGrant(custom,s.session,'stock-reader',['farm'],[]);
 assert.deepEqual(grant.rights,['farm.inventory.view','farm.inventory.manage']);
 assert.deepEqual(stockScopesFor(s,[{orgId:'org',status:'accepted',grant}],'cloud-owner'),[scope]);
 assert.deepEqual(stockScopesFor(s,[{orgId:'org',status:'revoked',grant}],'cloud-owner'),[]);
 assert.throws(()=>farmStock(s,{...scope,farmId:'other'},'2026-12-03'),/non autorisée/);
});
test('pharmacy projection uses canonical purchased quantity and rate, never shares receipt',()=>{
 const scope={orgId:'org',farmId:'farm'};
 let s=createLocalProfile(a.initialState(),'local-owner-pharmacy','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise'});s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});s=inv.setModuleEnabled(s,'org','vet',true);
 s=inv.createVetProduct(s,'org','farm',{id:'vet-stock',name:'Soluté fictif',purchaseMode:'bulk',measure:'ml',quantity:'100',total:'1500',effectiveDate:'2026-12-01',boughtOn:'2026-12-01'});
 const [item]=farmStock(s,scope,'2026-12-02').vet.items;
 assert.equal(item.name,'Soluté fictif');assert.equal(item.stockMilli,100000);assert.equal(item.priceRate,'15');assert.equal(item.unit,'ml');assert.equal(item.receipt,undefined);
});
