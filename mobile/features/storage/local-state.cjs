'use strict';
const {initialState}=require('../access/model.cjs');
const {restoreLocalProfile}=require('../access/local-profile.cjs');
const key='frammanager-v2-local-state-v1';
const unavailable='Le stockage local est indisponible. Aucune donnée existante n’a été remplacée.';
function createLocalState(storage){
 let current=initialState(), ready=false, loadPromise, queue=Promise.resolve();
 function load(){
  return loadPromise??=(async()=>{
   try{
    const raw=await storage.getItem(key);
    if(raw!=null){
     const decoded=JSON.parse(raw);
     if(decoded?.schema!==1||!Array.isArray(decoded.organisations)||!Array.isArray(decoded.requests))throw new Error('Format local inconnu.');
     current=restoreLocalProfile(decoded);
    }
    ready=true;
    return current;
   }catch{throw new Error(unavailable);}
  })();
 }
 function commit(update){
  const task=queue.catch(()=>undefined).then(async()=>{
   if(!loadPromise)throw new Error('Le stockage se prépare. Réessayez dans un instant.');
   await loadPromise;
   if(!ready)throw new Error(unavailable);
   const next=update(current);
   if(next===current)return next;
   try{await storage.setItem(key,JSON.stringify(next));}
   catch{throw new Error('L’enregistrement local a échoué. Vos modifications n’ont pas été validées.');}
   current=next;
   return current;
  });
  queue=task;
  return task;
 }
 return {load,commit};
}
module.exports={createLocalState};
