'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),stock=require('../inventory/model.cjs');
const {entries,accessibleFarms,allowedOrgs,mayShowBar,tabColumns}=require('./modules.cjs');
const home={name:'home'};
let s=a.createCompany({...a.initialState(),session:'owner'},{id:'o',name:'Société fictive'});
s=a.createFarm(s,'o',{id:'f',name:'Ferme fictive'});
const labels=(state,route=home)=>entries(state,route).map(x=>x.label);
test('Magasin indépendant, Pharmacie active, paramètres toujours en bas',()=>{
 assert.deepEqual(labels(s),['Accueil','Magasin','Chat','Alertes','Paramètres']);
 const feed=stock.setModuleEnabled(s,'o','feed',true);
 assert.deepEqual(labels(feed),['Accueil','Magasin','Chat','Alertes','Paramètres']);
 const both=stock.setModuleEnabled(feed,'o','vet',true);
 assert.deepEqual(labels(both),['Accueil','Magasin','Pharmacie','Chat','Alertes','Paramètres']);
 assert.deepEqual(labels(both,{name:'company',orgId:'other'}),['Accueil','Magasin','Pharmacie','Chat','Alertes','Paramètres']);
 assert.deepEqual(entries(both,{name:'farm',orgId:'o',farmId:'f'}).find(x=>x.kind==='feed').route,{name:'module-hub',kind:'feed'});
 assert.deepEqual(labels({...s,session:null}),['Accueil','Chat','Alertes','Paramètres']);
});
test('choix d’une ferme sans fuite vers une autre entreprise ou profil sans droit',()=>{
 const x=stock.setModuleEnabled(s,'o','vet',true);
 assert.deepEqual(accessibleFarms(x,home,'vet')[0].route,{name:'inventory-list',orgId:'o',farmId:'f',kind:'vet'});
 assert.deepEqual(accessibleFarms({...x,session:'guest'},home,'vet'),[]);
 assert.deepEqual(allowedOrgs({...x,session:null},home,'vet'),[]);
 assert.equal(mayShowBar({name:'sales-edit'}),false);
 assert.equal(mayShowBar({name:'feed-recipe-edit'}),false);
});

test('les six icônes restent visibles, en passant sur plusieurs rangées sur écran étroit ou avec texte agrandi',()=>{
 assert.equal(tabColumns(392,6,1),6);
 assert.equal(tabColumns(320,6,1),3);
 assert.equal(tabColumns(392,6,1.4),3);
 assert.equal(tabColumns(280,6,2),2);
 assert.equal(tabColumns(420,4,1),4);
});
