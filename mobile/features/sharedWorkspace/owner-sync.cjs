'use strict';
const access=require('../access/model.cjs');
const {getBand,localRecord,localKeys,localCanonical,keyOf,noteSynced,receiveRecord,revisedLocally}=require('./reconcile.cjs');
const {collectPages}=require('../publicDirectory/alerts.cjs');
const {rightFor}=require('./records.cjs');
// Limit shared data strictly to the explicit grants. This scope is derived from
// confirmed owner-side requests and never inferred from the public directory.
function scopesFor(state,requests,uid){
 const byKey=new Map();
 for(const row of requests){
  const org=access.orgOf(state,row.orgId);
  if(row.status!=='accepted'||!row.grant||org?.owner!==state.session||org.directoryOnlineUid!==uid)continue;
  for(const [farmId,f] of Object.entries(row.grant.farms)){
   const local=org.farms.find(x=>x.id===farmId);
   if(!local)continue;
   for(const bandId of Object.keys(f.bands)){
    if(!local.bands.some(b=>b.id===bandId&&!b.archived))continue;
    const scope={orgId:org.id,farmId,bandId},key=Object.values(scope).join('/');
    const found=byKey.get(key)??{scope,kinds:new Set()};
    for(const kind of ['report','sale','expense'])if(row.grant.rights.includes(rightFor(kind)))found.kinds.add(kind);
    byKey.set(key,found);
   }
  }
 }
 return [...byKey.values()].map(x=>({...x,kinds:[...x.kinds]}));
}
function stableOperation(b,kind,date,encoded){
 const mutation=(b.localOutbox??[]).filter(x=>x.kind===kind&&x.key===date).at(-1)?.id;
 if(typeof mutation==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(mutation))return mutation;
 // Old records may predate the outbox. A stable identifier makes retries safe.
 let a=2166136261,c=2246822519;
 for(let i=0;i<encoded.length;i++){a=Math.imul(a^encoded.charCodeAt(i),16777619);c=Math.imul(c^encoded.charCodeAt(i),3266489917);}
 return 'history-'+kind+'-'+date.slice(0,45)+'-'+(a>>>0).toString(36)+'-'+(c>>>0).toString(36);
}
async function syncOwnerScope({api,scope,kind,uid,getState,commit,alive=()=>true}){
 const result={received:0,sent:0,conflicts:[]};
 // list remote data before attempting outgoing changes. No last-write-wins.
 const received=await collectPages(async c=>{const page=await api.list(scope,kind,c,uid);for(const x of page.invalid??[])result.conflicts.push({scope,kind,...x});return page;});
 const remoteByDate=new Map(received.map(x=>[x.date,x]));
 for(const record of received){
  if(!alive())return result;
  try{
   await commit(s=>{if(!alive())throw Error('Compte changé');const next=receiveRecord(s,scope,record);if(next!==s)result.received++;return next;});
  }catch(e){if(e.code==='conflict')result.conflicts.push({scope,kind,date:record.date,error:e.message});else throw e;}
 }
 const band=getBand(getState(),scope);
 if(!band)return result;
 const dates=localKeys(band,kind);
 for(const date of dates){
  if(!alive())return result;
  const current=getBand(getState(),scope);
  if(!current||!revisedLocally(current,kind,date)||result.conflicts.some(c=>c.date===date))continue;
  const encoded=localCanonical(current,kind,date),row=localRecord(current,kind,date),meta=current.sharedRevisions?.[keyOf(kind,date)],remote=remoteByDate.get(date);
  if(remote&&(!meta||remote.revision!==meta.revision))continue;
  try{
   const confirmed=await api.save(scope,kind,date,row,stableOperation(current,kind,date,encoded),meta?.revision??null,uid);
   if(!alive())return result;
   // Don’t acknowledge an edit made while the network request was pending.
   await commit(s=>{const b=getBand(s,scope);if(!alive()||!b||localCanonical(b,kind,date)!==encoded)return s;return noteSynced(s,scope,confirmed);});
   result.sent++;
  }catch(e){if(e.code==='conflict')result.conflicts.push({scope,kind,date,error:e.message});else throw e;}
 }
 return result;
}
module.exports={scopesFor,syncOwnerScope,stableOperation};
