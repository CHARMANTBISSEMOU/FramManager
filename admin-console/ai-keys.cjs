'use strict';
const {randomUUID}=require('node:crypto');
const {PROVIDERS,safeKey,textOutputId}=require('./ai-providers.cjs');
const ID=/^[a-f0-9]{32}$/;
const LABEL=/^[\p{L}\p{M}\p{N} ._-]{2,64}$/u;
const testDelay=30000;
const catalogTTL=24*60*60*1000;
const reject=(status,message)=>{throw Object.assign(new Error(message),{status});};
const idOk=id=>typeof id==='string'&&ID.test(id);
const absent=()=>reject(404,'Clé introuvable.');
const conflict=()=>reject(409,'Opération incompatible avec l’état de cette clé.');
const unavailable=()=>reject(503,'Configuration IA indisponible.');
function metadata(r){
 if(!r||!idOk(r.id)||!PROVIDERS.includes(r.provider)||!LABEL.test(r.label)||!Number.isSafeInteger(r.createdAt))return null;
 return {id:r.id,provider:r.provider,label:r.label,active:r.active===true&&r.state==='ready',createdAt:r.createdAt,
  ...(Number.isSafeInteger(r.updatedAt)?{updatedAt:r.updatedAt}:{}),
  ...(Number.isSafeInteger(r.lastTestAt)?{lastTestAt:r.lastTestAt}:{}),
  ...(['ok','failed'].includes(r.lastTestStatus)?{lastTestStatus:r.lastTestStatus}:{}),
  ...(r.model&&textOutputId(r.model)?{model:r.model}:{})};
}
function createAiKeys({store,vault,transport,now=Date.now,newId=()=>randomUUID().replaceAll('-',''),maxKeys=256}){
 if(!store||!vault||!transport||!Number.isSafeInteger(maxKeys)||maxKeys<11||maxKeys>1000)throw new TypeError('Gestion IA non configurée.');
 async function exact(id){if(!idOk(id))absent();const row=await store.get(id);if(!metadata(row))absent();return row;}
 async function change(id,actor,action,transform){
  if(!idOk(id))absent();
  return store.mutate(id,{actor,action,at:now()},r=>{if(!metadata(r))absent();return transform(r);});
 }
 return {
  list:async()=>({keys:(await store.list(maxKeys)).filter(x=>x.state!=='provisioning').map(metadata).filter(Boolean),...(store.readPurposes?{purposes:await store.readPurposes()}:{})}),
  async assignPurpose(id,purpose,actor){if(!idOk(id)||!['incidents','avicole'].includes(purpose))reject(400,'Service invalide.');if(!store.assignPurpose)unavailable();await store.assignPurpose(id,purpose,{actor,action:'ai.key.assign',at:now()});return {purpose,id};},
  async purpose(purpose){if(!['incidents','avicole'].includes(purpose))reject(400,'Service invalide.');return (await store.readPurposes?.())?.[purpose]??null;},
  async add({provider,label,apiKey},actor){
   if(typeof label!=='string'||!LABEL.test(label.trim())||!PROVIDERS.includes(provider)||!safeKey(apiKey)||label.includes(apiKey))
    reject(400,'Fournisseur, libellé ou clé invalide.');
   const id=newId(),at=now();if(!idOk(id))unavailable();
   // Réserver une place avant d'allouer le secret; l'état initial n'est jamais utilisable.
   await store.reserve({id,provider,label:label.trim(),state:'provisioning',active:false,createdAt:at,updatedAt:at},{actor,action:'ai.key.reserve',at},maxKeys);
   try{await vault.put(id,apiKey);}
   catch{ // Si le coffre est indisponible, le provisionnement demeure inaccessible et auditable.
    try{await change(id,actor,'ai.key.failed',r=>({...r,state:'failed',active:false,updatedAt:now()}));}catch{}
    unavailable();
   }
   const fin=await change(id,actor,'ai.key.add',r=>{if(r.state!=='provisioning')conflict();return {...r,state:'ready',updatedAt:now()};});
   return {key:metadata(fin)};
  },
  async test(id,actor){
   const started=now();
   const row=await change(id,actor,'ai.key.test',r=>{
    if(r.state!=='ready')conflict();
    if(r.lastAttemptAt!==undefined&&started-r.lastAttemptAt<testDelay)reject(429,'Attendez avant de retester cette clé.');
    return {...r,lastAttemptAt:started,updatedAt:started};
   });
   let models;
   try{
    models=await transport.list(row.provider,await vault.read(id));
    if(!Array.isArray(models)||models.length>240||models.some(m=>!textOutputId(m?.id)))throw Error();
   }catch(e){
    await change(id,actor,'ai.key.test.failed',r=>{
     if(r.state!=='ready'||r.lastAttemptAt!==started)conflict();
     return {...r,lastTestAt:now(),lastTestStatus:'failed',active:false,updatedAt:now()};
    });
    reject(e?.status===429?429:502,'Clé ou catalogue non vérifié auprès du fournisseur.');
   }
   const testedAt=now(), catalog=[...new Set(models.map(m=>m.id))];
   await change(id,actor,'ai.key.test.ok',r=>{
    if(r.state!=='ready'||r.lastAttemptAt!==started)conflict();
    const retains=typeof r.model==="string"&&catalog.includes(r.model);
    return {...r,model:retains?r.model:null,active:retains&&r.active===true,catalog,lastTestAt:testedAt,lastTestStatus:'ok',updatedAt:testedAt};
   });
   return {models:catalog.map(id=>({id,label:id})),testedAt};
  },
  async selectModel(id,model,actor){
   if(!textOutputId(model))reject(400,'Modèle invalide.');
   const row=await change(id,actor,'ai.key.model',r=>{
    if(r.state!=='ready'||r.lastTestStatus!=='ok'||now()-r.lastTestAt>catalogTTL||!Array.isArray(r.catalog)||!r.catalog.includes(model))conflict();
    return {...r,model,active:r.model===model&&r.active===true,updatedAt:now()};
   });
   return {key:metadata(row)};
  },
  async activate(id,active,actor){
   if(typeof active!=='boolean')reject(400,'État invalide.');
   const r=await change(id,actor,active?'ai.key.activate':'ai.key.disable',r=>{
    if(r.state!=='ready'||(active&&(!r.model||r.lastTestStatus!=='ok'||now()-r.lastTestAt>catalogTTL||!r.catalog?.includes(r.model))))conflict();
    return {...r,active,updatedAt:now()};
   });
   return {key:metadata(r)};
  },
  async remove(id,actor){
   await change(id,actor,'ai.key.removing',r=>({...r,state:'deleting',active:false,updatedAt:now()}));
   try{await vault.remove(id);}catch{unavailable();}
   await store.remove(id,{actor,action:'ai.key.delete',at:now()});
  },
  async useForAnalysis(id,act){
   const row=await exact(id);
   if(row.state!=='ready'||!row.active||row.lastTestStatus!=='ok'||!textOutputId(row.model)||!row.catalog?.includes(row.model))conflict();
   let key;
   try{key=await vault.read(id);}catch{unavailable();}
   const current=await exact(id);
   if(current.state!=='ready'||!current.active||current.model!==row.model||current.updatedAt!==row.updatedAt||current.lastTestStatus!=='ok')conflict();
   return act({provider:row.provider,model:row.model,key});
  }
 };
}
module.exports={createAiKeys,idOk};
