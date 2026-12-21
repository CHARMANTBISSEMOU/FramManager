'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),g=require('./agent-contract.cjs');
let state=a.createCompany({...a.initialState(),session:'test-owner'},{id:'test-company',name:'Entreprise fictive'});
state=a.createFarm(state,'test-company',{id:'test-farm',name:'Ferme fictive'});
state=a.createBand(state,'test-company','test-farm',{id:'test-band',name:'Bande fictive',arrivalDate:'2025-01-01',type:'Chairs',received:100});
const route={name:'band',orgId:'test-company',farmId:'test-farm',bandId:'test-band'};
const provider=actionId=>({version:g.version,actionId});
test('payload neutre sans données d’entreprise ni identifiants de contexte',()=>{
 const turn=g.start(state,route),serialized=JSON.stringify(turn.payload);
 assert.deepEqual(Object.keys(turn.payload),['version','actions']);
 assert.doesNotMatch(serialized,/fictive|test-company|test-band|test-owner/);
 assert.ok(turn.payload.actions.some(x=>x.id==='report-period'));
});
test('un fournisseur ne peut envoyer ni route, ni contenu ni commande inconnue',()=>{
 const turn=g.start(state,route);
 for(const bad of [null,['report-period'],{version:1,actionId:'report-period',route:'settings'},provider('../unknown'),{version:2,actionId:'sales'}, {version:1,get actionId(){throw Error('non exécuté');}}])
  assert.equal(g.propose(turn,bad,state,route).reason,'invalid');
 assert.equal(g.propose(turn,provider('ajouter-mouvement'),state,route).reason,'denied');
 const archived=a.archiveBand(state,route.orgId,route.farmId,route.bandId,'2026-01-20T12:00:00Z');
 assert.equal(g.propose(turn,provider('report-period'),archived,route).reason,'denied');
});
test('confirmation locale obligatoire, contexte et droits revérifiés, pas de rejeu',()=>{
 const turn=g.start(state,route),p=g.propose(turn,provider('report-period'),state,route);
 assert.equal(g.confirm(turn,{...p},state,route),null);
 assert.equal(g.confirm(turn,p,{...state,session:null},route),null);
 assert.equal(g.confirm(turn,p,state,{...route,storeId:'other'}),null);
 assert.deepEqual(g.confirm(turn,p,state,route),{...route,name:'report-period'});
 assert.equal(g.confirm(turn,p,state,route),null);
 const next=g.propose(turn,provider('report-period'),state,route);
 const archived=a.archiveBand(state,route.orgId,route.farmId,route.bandId,'2026-01-20T12:00:00Z');
 assert.equal(g.confirm(turn,next,archived,route),null);
});
