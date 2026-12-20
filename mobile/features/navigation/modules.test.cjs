'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),stock=require('../inventory/model.cjs');
const {entries,accessibleFarms,allowedOrgs,mayShowBar}=require('./modules.cjs');
const home={name:'home'};
let s=a.createCompany({...a.initialState(),session:'owner'},{id:'o',name:'Société fictive'});
s=a.createFarm(s,'o',{id:'f',name:'Ferme fictive'});
const labels=(state,route=home)=>entries(state,route).map(x=>x.label);
test('onglets séparés : uniquement accueil et modules actifs',()=>{
 assert.deepEqual(labels(s),['Accueil']);
 const feed=stock.setModuleEnabled(s,'o','feed',true);
 assert.deepEqual(labels(feed),['Accueil','Magasin']);
 const both=stock.setModuleEnabled(feed,'o','vet',true);
 assert.deepEqual(labels(both),['Accueil','Magasin','Pharmacie']);
 const pharmacy=stock.setModuleEnabled(both,'o','feed',false);
 assert.deepEqual(labels(pharmacy),['Accueil','Pharmacie']);
 assert.deepEqual(labels(both,{name:'company',orgId:'other'}),['Accueil']);
});
test('choix d’une ferme sans fuite vers une autre entreprise ou profil sans droit',()=>{
 const x=stock.setModuleEnabled(s,'o','vet',true);
 assert.deepEqual(accessibleFarms(x,home,'vet')[0].route,{name:'inventory-list',orgId:'o',farmId:'f',kind:'vet'});
 assert.deepEqual(accessibleFarms({...x,session:'guest'},home,'vet'),[]);
 assert.deepEqual(allowedOrgs({...x,session:null},home,'vet'),[]);
 assert.equal(mayShowBar({name:'sales-edit'}),false);
 assert.equal(mayShowBar({name:'feed-recipe-edit'}),false);
});
