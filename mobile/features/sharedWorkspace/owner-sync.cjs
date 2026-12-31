'use strict';
const access=require('../access/model.cjs');
const {getBand,localRecord,localKeys,localCanonical,keyOf,noteSynced,receiveRecord,revisedLocally}=require('./reconcile.cjs');
const {collectPages}=require('../publicDirectory/alerts.cjs');
const {rightFor,encodePayload}=require('./records.cjs');
const {auditVersions,auditProposals}=require('./audit.cjs');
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
async function syncOwnerProposals({api,scope,kind,uid,getState,commit,alive=()=>true,cache,requests=[]}){
 if(!api.listProposals||!getBand(getState(),scope))return [];
 const conflicts=[],since=cache?.proposalWatermark??null;let watermark=since;
 const proposals=await collectPages(async c=>{
  const page=cache&&api.listProposalChanges?await api.listProposalChanges(scope,kind,since,c,uid):await api.listProposals(scope,kind,c,uid);
  for(const invalid of page.invalid??[])conflicts.push({scope,kind,date:invalid.id,error:invalid.error,invalidProposal:true});
  if(page.last)watermark=page.last.stamp;
  if(c&&page.next&&c.stamp===page.next.stamp&&c.id===page.next.id)throw Error('Pagination des demandes invalide.');
  return page;
 });
 if(!alive())return conflicts;
 await commit(s=>{if(!alive())throw Error('Compte changé');return auditProposals(s,scope,proposals,uid,requests);});
 if(cache)cache.proposalWatermark=watermark;
 return conflicts;
}
// Historical review access is owner-only. A revoked collaborator must not
// cause pending declarations, already submitted while authorized, to vanish.
function historicalReviewScopes(state,uid){
 const out=[];
 for(const org of state.organisations??[]){
  if(org.owner!==state.session||org.directoryOnlineUid!==uid)continue;
  for(const f of org.farms??[])for(const b of f.bands??[]){
   const keys=Object.keys(b.sharedRevisions??{}),audit=Object.values(b.sharedAudit??{});
   for(const kind of ['report','sale','expense'])if(keys.some(k=>k.startsWith(kind+'/'))||audit.some(x=>x.kind===kind))
    out.push({scope:{orgId:org.id,farmId:f.id,bandId:b.id},kind});
  }
 }
 return out;
}
async function syncOwnerScope({api,scope,kind,uid,getState,commit,alive=()=>true,cache,requests=[]}){

 const result={received:0,sent:0,conflicts:[]};
 // list remote data before attempting outgoing changes. No last-write-wins.
 const page=await loadScope(api,scope,kind,uid,cache),received=page.items;
 for(const x of page.invalid)result.conflicts.push({scope,kind,...x});
 const initialBand=getBand(getState(),scope);
 // Proposals have their own journal and do not participate in the balance,
 // report counts or stock. They remain visible until explicitly decided.
 result.conflicts.push(...await syncOwnerProposals({api,scope,kind,uid,getState,commit,alive,cache,requests}));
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
   if(known>=record.revision)continue;
   let versions=[];
   if(record.revision>known&&api.listVersions){
    const start=Math.max(1,known);
    versions=await collectPages(c=>api.listVersions(scope,kind,record.date,start,record.revision,c,uid));
    if(versions.length!==record.revision-start+1||versions.some((v,i)=>v.revision!==start+i)||versions.at(-1)?.mutationId!==record.mutationId)throw Error('Historique distant incomplet : déclaration conservée en ligne.');
   }
   await commit(s=>{
    if(!alive())throw Error('Compte changé');
    const current=getBand(s,scope);
    const withAudit=versions.length?auditVersions(s,scope,versions,uid,requests,known):s;
    if(api.listProposals&&record.writerUid!==uid&&record.revision>1&&record.revision>known&&localCanonical(current,kind,record.date)!==encodeRemote(record)){
     result.conflicts.push({scope,kind,date:record.date,error:'Modification directe existante : comparez et validez explicitement.'});return withAudit;
    }
    try{
     const next=receiveRecord(withAudit,scope,record);
     if(next!==withAudit)result.received++;
     return next;
    }catch(e){
     if(e.code!=='conflict')throw e;
     result.conflicts.push({scope,kind,date:record.date,error:e.message});
     return withAudit;
    }
   });
  }catch(e){
   result.conflicts.push({scope,kind,date:record.date,error:e.message||'Déclaration reçue, intégration à vérifier.'});
  }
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
   await commit(s=>{const b=getBand(s,scope);if(!alive()||!b||localCanonical(b,kind,date)!==encoded)return s;const cleaned=kind==='report'?access.updateBand(s,scope.orgId,scope.farmId,scope.bandId,x=>require('../reports/vet-photo.cjs').pruneConfirmedPhotoBytes(x,confirmed),rightFor(kind)+'.write'):s;return noteSynced(cleaned,scope,confirmed);});
   if(cache?.items)cache.items.set(date,confirmed);
   result.sent++;
  }catch(e){if(e.code==='conflict')result.conflicts.push({scope,kind,date,error:e.message});else throw e;}
 }
 return result;
}
function prioritizeScopes(scopes,route){
 const rank=x=>x.scope.orgId===route?.orgId?(x.scope.farmId===route?.farmId?(x.scope.bandId===route?.bandId?0:1):2):3;
 const kind=route?.name?.startsWith('sales')?'sale':route?.name?.startsWith('report')?'report':route?.name?.startsWith('expense')?'expense':null;
 return [...scopes].sort((a,b)=>rank(a)-rank(b)).map(x=>({...x,kinds:[...x.kinds].sort((a,b)=>(a===kind?-1:a==='result'?1:0)-(b===kind?-1:b==='result'?1:0))}));
}
function pendingSignature(state,requests,uid){
 if(!uid)return '';
 const pending=[];
 for(const {scope,kinds} of scopesFor(state,requests,uid)){
  const b=getBand(state,scope);
  if(!b||b.archived)continue;
  for(const kind of kinds.filter(k=>k!=='result'))for(const date of localKeys(b,kind)){
   try{if(revisedLocally(b,kind,date))pending.push([scope,kind,date,stableOperation(b,kind,date,localCanonical(b,kind,date))]);}catch{pending.push([scope,kind,date,'a-verifier']);}
  }
 }
 return JSON.stringify(pending);
}
module.exports={prioritizeScopes,pendingSignature,scopesFor,statusScopesFor,stockScopesFor,syncOwnerScope,syncOwnerProposals,historicalReviewScopes,stableOperation,loadScope};
