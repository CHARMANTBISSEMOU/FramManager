'use strict';
const access=require('../access/model.cjs');
const {getBand,localRecord,localKeys,localCanonical,keyOf,noteSynced,receiveRecord,revisedLocally}=require('./reconcile.cjs');
const {collectPages}=require('../publicDirectory/alerts.cjs');
const {rightFor,encodePayload}=require('./records.cjs');
const {auditVersions}=require('./audit.cjs');
const encodeRemote=row=>encodePayload(row.kind,row.date,row.payload);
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
    const b=local.bands.find(b=>b.id===bandId);if(!b)continue;
    const scope={orgId:org.id,farmId,bandId},key=Object.values(scope).join('/');
    const found=byKey.get(key)??{scope,kinds:new Set()};
    for(const kind of ['report','sale','expense'])if(row.grant.rights.includes(rightFor(kind)))found.kinds.add(kind);
    if(row.grant.rights.includes('band.result'))found.kinds.add('result');
    byKey.set(key,found);
   }
  }
 }
 return [...byKey.values()].map(x=>({...x,kinds:['report','sale','expense','result'].filter(k=>x.kinds.has(k))}));
}
function stockScopesFor(state,requests,uid){
 const result=new Map();
 for(const row of requests){
  const org=access.orgOf(state,row.orgId);
  if(row.status!=='accepted'||!row.grant?.rights.includes('farm.inventory.view')||org?.owner!==state.session||org.directoryOnlineUid!==uid)continue;
  for(const farmId of Object.keys(row.grant.farms))if(org.farms.some(f=>f.id===farmId))result.set(org.id+'/'+farmId,{orgId:org.id,farmId});
 }
 return [...result.values()];
}
function statusScopesFor(state,requests,uid){
 const statuses=new Map();
 for(const row of requests){
  const org=access.orgOf(state,row.orgId);
  if(row.status!=='accepted'||!row.grant||org?.owner!==state.session||org.directoryOnlineUid!==uid)continue;
  for(const [farmId,f] of Object.entries(row.grant.farms)){
   const local=org.farms.find(x=>x.id===farmId);if(!local)continue;
   for(const bandId of Object.keys(f.bands)){
    const band=local.bands.find(b=>b.id===bandId),trashed=local.trashedBands?.some(t=>t.band.id===bandId);
    if(!band&&!trashed)continue; // absence on an incomplete device is not proof of removal.
    const scope={orgId:org.id,farmId,bandId};
    statuses.set(Object.values(scope).join('/'),{scope,status:trashed?'removed':band.archived?'archived':'active'});
   }
  }
 }
 return [...statuses.values()];
}
function stableOperation(b,kind,date,encoded){
 const mutation=(b.localOutbox??[]).filter(x=>x.kind===kind&&x.key===date).at(-1)?.id;
 if(typeof mutation==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(mutation))return mutation;
 // Old records may predate the outbox. A stable identifier makes retries safe.
 let a=2166136261,c=2246822519;
 for(let i=0;i<encoded.length;i++){a=Math.imul(a^encoded.charCodeAt(i),16777619);c=Math.imul(c^encoded.charCodeAt(i),3266489917);}
 return 'history-'+kind+'-'+date.slice(0,45)+'-'+(a>>>0).toString(36)+'-'+(c>>>0).toString(36);
}
async function loadScope(api,scope,kind,uid,cache){
 if(!cache||!api.listChanges){
  const invalid=[];const items=await collectPages(async c=>{const page=await api.list(scope,kind,c,uid);invalid.push(...(page.invalid??[]));return page;});
  return {items,invalid};
 }
 // Cache lives only within the currently authenticated owner session.
 // It is replaced only after every page is confirmed; failures retain the prior watermark.
 const records=new Map(cache.items??[]),bad=new Map(cache.invalid??[]),since=cache.watermark??null;
 let cursor=null,watermark=since;
 for(let n=0;n<100;n++){
  const page=await api.listChanges(scope,kind,since,cursor,uid);
  for(const row of page.items){records.set(row.date,row);bad.delete(row.date);}
  for(const row of page.invalid??[]){records.delete(row.date);bad.set(row.date,row);}
  if(page.last)watermark=page.last.stamp;
  if(!page.next){cache.items=records;cache.invalid=bad;cache.watermark=watermark;return {items:[...records.values()],invalid:[...bad.values()]};}
  if(cursor&&cursor.stamp===page.next.stamp&&cursor.date===page.next.date)throw Error('Pagination des changements invalide.');
  cursor=page.next;
 }
 throw Error('Trop de changements à synchroniser en une fois.');
}
async function syncOwnerScope({api,scope,kind,uid,getState,commit,alive=()=>true,cache,requests=[]}){

 const result={received:0,sent:0,conflicts:[]};
 // list remote data before attempting outgoing changes. No last-write-wins.
 const page=await loadScope(api,scope,kind,uid,cache),received=page.items;
 for(const x of page.invalid)result.conflicts.push({scope,kind,...x});
 const initialBand=getBand(getState(),scope);
 if(initialBand?.archived){
  for(const record of received){
   const meta=initialBand.sharedRevisions?.[keyOf(kind,record.date)];
   if((meta?.revision??0)<record.revision&&localCanonical(initialBand,kind,record.date)!==encodeRemote(record))result.conflicts.push({scope,kind,date:record.date,error:'Déclaration reçue avant la clôture, conservée en ligne : vérification nécessaire.'});
  }
  return result;
 }
 const remoteByDate=new Map(received.map(x=>[x.date,x]));
 for(const record of received){
  if(!alive())return result;
  try{
   const known=getBand(getState(),scope)?.sharedRevisions?.[keyOf(kind,record.date)]?.revision??0;
   if(record.revision>known&&api.listVersions){
    const start=Math.max(1,known),versions=await collectPages(c=>api.listVersions(scope,kind,record.date,start,record.revision,c,uid));
    if(versions.length!==record.revision-start+1||versions.some((v,i)=>v.revision!==start+i)||versions.at(-1)?.mutationId!==record.mutationId)throw Error('Historique distant incomplet : déclaration conservée en ligne.');
    await commit(s=>{if(!alive())throw Error('Compte changé');return auditVersions(s,scope,versions,uid,requests,known);});
   }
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
   if(cache?.items)cache.items.set(date,confirmed);
   result.sent++;
  }catch(e){if(e.code==='conflict')result.conflicts.push({scope,kind,date,error:e.message});else throw e;}
 }
 return result;
}
module.exports={scopesFor,statusScopesFor,stockScopesFor,syncOwnerScope,stableOperation,loadScope};
