'use strict';
const c=require('./context.cjs');
function draftKey(identity,value){
 const x=c.anchor(value);
 if(typeof identity!=='string'||!/^(online|local)-[A-Za-z0-9_-]{1,128}$/.test(identity))throw Error('Compte du brouillon invalide.');
 return 'frammanager.context.chat.draft.'+[identity,x.orgId,x.farmId,x.bandId,x.kind,x.date].join('.');
}
function valid(d){return !!d&&c.validMessageId(d.id)&&typeof d.text==='string'&&d.text.length<=2000&&typeof d.attempted==='boolean';}
function createDraftStore(storage){
 // Queue per exact account + scope + date across component mounts. The
 // app's ordinary Back gesture can unmount immediately; fresh readers must
 // wait for the outstanding write rather than seeing an older draft.
 const pending=new Map();
 function sequence(key,work){
  const task=(pending.get(key)??Promise.resolve()).catch(()=>{}).then(work);
  pending.set(key,task);
  const clear=()=>{if(pending.get(key)===task)pending.delete(key);};
  task.then(clear,clear);return task;
 }
 return {
  load:key=>sequence(key,async()=>{const raw=await storage.getItem(key);if(!raw)return null;const value=JSON.parse(raw);if(!valid(value))throw Error('Brouillon local illisible.');return value;}),
  save:(key,value)=>{if(!valid(value))return Promise.reject(Error('Brouillon local invalide.'));return sequence(key,()=>storage.setItem(key,JSON.stringify(value)));},
  clear:key=>sequence(key,()=>storage.removeItem(key)),
 };
}
module.exports={draftKey,createDraftStore};
