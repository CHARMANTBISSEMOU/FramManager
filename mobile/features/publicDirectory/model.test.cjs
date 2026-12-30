'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const access=require('../access/model.cjs'),{createLocalProfile}=require('../access/local-profile.cjs');
const {project,mergeDirectory,parseCard}=require('./model.cjs');
const {createPublicDirectory}=require('./transport.cjs');
const user={uid:'owner-verified',emailVerified:true,email:'owner@example.invalid'};
function fixture(){
 let state=createLocalProfile(access.initialState(),'local-directory-fake','Fictif');
 state=access.createCompany(state,{id:'org-fictive',name:'Entreprise fictive',published:true,description:'Description publique',registered:'Décembre 2026'});
 return access.createFarm(state,'org-fictive',{id:'farm',name:'Ferme confidentielle'});
}
test('projection publique minimale ; compte vérifié et propriétaire seulement ; aucune donnée métier',()=>{
 const state=fixture(),id='org-fictive',card=project(state,id,user);
 assert.deepEqual(card,{id,name:'Entreprise fictive',description:'Description publique',registered:'Décembre 2026',published:true});
 assert(!JSON.stringify(card).includes('Ferme confidentielle'));
 assert.throws(()=>project({...state,session:'unrelated'},id,user),/propriétaire/);
 assert.throws(()=>project(state,id,{...user,emailVerified:false}),/vérifiée/);
 assert.throws(()=>project({...state,cloudBackupMeta:{uid:'other'}},id,user),/associé/);
 assert.throws(()=>project({...state,cloudResetPending:{uid:user.uid}},id,user),/associé/);
 assert.throws(()=>project(state,id,user,'x'.repeat(241)),/informations/);
 const changed=access.updatePublicProfile(state,id,{published:true,description:'Autre',onlineUid:user.uid});
 assert.equal(changed.organisations[0].directoryOnlineUid,user.uid);
 assert.deepEqual(changed.organisations[0].farms,state.organisations[0].farms);
 assert.equal(access.updatePublicProfile(changed,id,{published:false}).organisations[0].directoryOnlineUid,null);
});
test('téléphone vide : projection distante, fusion sans doublons, fiche non publiée ignorée',()=>{
 const state=fixture(),card=project(state,'org-fictive',user);
 assert.deepEqual(mergeDirectory([], [card]),[{...card,online:true}]);
 assert.equal(mergeDirectory(access.directory(state),[card]).length,1);
 assert.equal(mergeDirectory(access.directory(state),[])[0].online,false);
 assert.equal(parseCard('org-fictive',{published:{booleanValue:false}}),null);
});
test('transport : requête publique sans jeton limitée, publication atomique et vérifiée, retrait et compte changé',async()=>{
 const card=project(fixture(),'org-fictive',user),requests=[],docs=new Map();
 let current=user,epoch=0;
 const auth={getCurrentUser:()=>current,getSessionVersion:()=>epoch,getIdToken:async()=>'fictitious-token'};
 const reply=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 const fetchImpl=async(url,opts)=>{
  requests.push({url,opts});const body=opts.body?JSON.parse(opts.body):null;
  if(url.endsWith(':runQuery'))return reply([...docs.values()].filter(d=>d.fields.published?.booleanValue).map(document=>({document})));
  if(url.endsWith(':commit')){for(const w of body.writes)docs.set(w.update.name,w.update);return reply({writeResults:[]});}
  const name=url.slice(url.indexOf('projects/'));
  if(opts.method==='DELETE'){docs.delete(name);return reply({});}
  return docs.has(name)?reply(docs.get(name)):reply({},404);
 };
 const transport=createPublicDirectory({projectId:'demo-frammanager',auth,fetchImpl});
 assert.deepEqual(await transport.list(),{cards:[],next:null});
 assert.equal(requests[0].opts.headers.Authorization,undefined);
 assert.equal(JSON.parse(requests[0].opts.body).structuredQuery.limit,30);
 assert.deepEqual(await transport.publish(card,user.uid),card);
 const write=JSON.parse(requests.find(r=>r.url.endsWith(':commit')).opts.body).writes;
 assert.equal(write.length,2);
 assert.deepEqual(Object.keys(write[1].update.fields).sort(),['description','name','published','registered']);
 assert(!JSON.stringify(write[1]).includes(user.uid));
 assert.deepEqual((await transport.list()).cards,[card]);
 await transport.publish({...card,name:'Nouveau nom'},user.uid);
 assert.equal((await transport.get(card.id)).name,'Nouveau nom');
 assert.equal(await transport.remove(card.id,user.uid),true);assert.equal(await transport.get(card.id),null);
 current={...user,uid:'other'};epoch++;
 await assert.rejects(transport.publish(card,user.uid),/compte/);
});
