'use strict';
const access=require('../access/model.cjs');
const {getBand}=require('./reconcile.cjs');
const {encodePayload,rightFor}=require('./records.cjs');
const auditKey=(row)=>row.kind+'/'+row.date+'/'+row.revision+'/'+row.mutationId;
const clone=x=>x==null?null:JSON.parse(JSON.stringify(x));
// The immutable history is validated for contiguous revision and identity before
// any entries are persisted. Names are resolved from the owner's join records.
function auditVersions(state,scope,versions,uid,requests=[],afterRevision=0){
 const org=access.orgOf(state,scope.orgId),b=getBand(state,scope);
 if(!b||org.owner!==state.session||org.directoryOnlineUid!==uid)throw Error('Historique réservé au propriétaire.');
 if(!versions.length)return state;
 const entries={...(b.sharedAudit??{})};
 const beforeByKey=new Map();
 for(const row of [...versions].sort((a,b)=>a.revision-b.revision)){
  const key=row.kind+'/'+row.date,prev=beforeByKey.get(key);
  if(prev&&row.revision!==prev.revision+1)throw Error('Historique incomplet : réessayer sans perdre de modification.');
  beforeByKey.set(key,row);
  if(row.revision<=afterRevision||row.writerUid===uid||entries[auditKey(row)]||row.revision!==1&&!prev)continue;
  const author=requests.find(x=>x.orgId===scope.orgId&&x.requesterUid===row.writerUid)?.name??'Collaborateur';
  entries[auditKey(row)]={id:auditKey(row),kind:row.kind,date:row.date,day:row.kind==='expense'?row.payload.date:row.date,
   revision:row.revision,mutationId:row.mutationId,writerUid:row.writerUid,author,
   updatedAt:row.updatedAt??null,previous:clone(prev?.payload),previousRevision:prev?.revision??null,
   payload:clone(row.payload),seen:false};
 }
 if(Object.keys(entries).length===Object.keys(b.sharedAudit??{}).length)return state;
 return access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,band=>({...band,sharedAudit:entries}),rightFor(versions.at(-1).kind)+'.write');
}
function groups(state){
 const result=[];
 for(const org of state.organisations??[]){
  if(org.owner!==state.session)continue;
  for(const farm of org.farms??[])for(const b of farm.bands??[]){
   const grouped=new Map();
   for(const row of Object.values(b.sharedAudit??{})){
    const key=row.writerUid+'/'+row.kind,old=grouped.get(key)??{id:key,kind:row.kind,writerUid:row.writerUid,author:row.author,scope:{orgId:org.id,farmId:farm.id,bandId:b.id},company:org.name,farm:farm.name,band:b.name,rows:[]};
    old.rows.push(row);grouped.set(key,old);
   }
   for(const g of grouped.values()){
    g.rows.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))||b.revision-a.revision);
    g.unreadDays=[...new Set(g.rows.filter(r=>!r.seen).map(r=>r.day))].sort();
    g.days=[...new Set(g.rows.map(r=>r.day))].sort();
    result.push(g);
   }
  }
 }
 return result.sort((a,b)=>String(b.rows[0]?.updatedAt).localeCompare(String(a.rows[0]?.updatedAt)));
}
function markSeen(state,scope,ids){
 const b=getBand(state,scope),org=access.orgOf(state,scope.orgId);
 if(!b||org.owner!==state.session)throw Error('Historique indisponible.');
 const selected=new Set(ids),entries={...b.sharedAudit};
 for(const [id,row] of Object.entries(entries))if(selected.has(id))entries[id]={...row,seen:true};
 return {...state,organisations:state.organisations.map(o=>o.id!==scope.orgId?o:{...o,farms:o.farms.map(f=>f.id!==scope.farmId?f:{...f,bands:f.bands.map(x=>x.id!==scope.bandId?x:{...x,sharedAudit:entries})})})};
}
function canRestore(b,row,remote){
 const meta=b.sharedRevisions?.[row.kind+'/'+row.date];
 if(!remote||remote.revision!==row.revision||remote.mutationId!==row.mutationId||remote.writerUid!==row.writerUid)return false;
 if(!meta||meta.revision!==row.revision||meta.mutationId!==row.mutationId)return false;
 if(row.kind==='report'&&b.reportDrafts?.[row.date]||row.kind==='sale'&&b.saleDrafts?.[row.date])return false;
 const current=require('./reconcile.cjs').localCanonical(b,row.kind,row.date);
 return current===meta.localValue&&encodePayload(row.kind,row.date,remote.payload)===encodePayload(row.kind,row.date,row.payload);
}
// Resolve by publishing a new revision with a compare-and-swap. A stale
// alert or an unconfirmed local edit must never replace a newer declaration.
function restoreMutation(row){
 const str=row.id;let a=2166136261,b=2246822519;
 for(let i=0;i<str.length;i++){a=Math.imul(a^str.charCodeAt(i),16777619);b=Math.imul(b^str.charCodeAt(i),3266489917);}
 return 'undo-'+row.revision+'-'+(a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
async function restoreChange({api,state,scope,row,uid,commit,mutationId=restoreMutation(row)}){
 const b=getBand(state,scope),org=access.orgOf(state,scope.orgId);
 if(!b||b.archived||org.owner!==state.session||org.directoryOnlineUid!==uid)throw Error('Annulation réservée au PDG.');
 const actual=await api.get(scope,row.kind,row.date,uid);
 const previous=row.previous??(row.kind==='expense'?{...row.payload,deleted:true}:{deleted:true});
 const already=actual?.writerUid===uid&&actual?.mutationId===mutationId&&actual?.revision===row.revision+1&&encodePayload(row.kind,row.date,actual.payload)===encodePayload(row.kind,row.date,previous);
 if(!already&&!canRestore(b,row,actual))throw Error('Cette saisie a changé depuis l’alerte. Vérifiez la version actuelle sans l’écraser.');
 const confirmed=already?actual:await api.save(scope,row.kind,row.date,previous,mutationId,row.revision,uid);
 return commit(s=>{
  const current=getBand(s,scope),meta=current?.sharedRevisions?.[row.kind+'/'+row.date];
  const canonical=current?require('./reconcile.cjs').localCanonical(current,row.kind,row.date):null;
  const synced=meta?.revision===confirmed.revision&&meta?.mutationId===confirmed.mutationId&&canonical===meta.localValue;
  const target={...row,writerUid:row.writerUid};
  const original={kind:row.kind,date:row.date,revision:row.revision,mutationId:row.mutationId,writerUid:row.writerUid,payload:row.payload};
  if(!synced&&(!current||!canRestore(current,target,original)))throw Error('La version locale a changé. La restauration en ligne sera à rapprocher, sans écraser la saisie locale.');
  const next=synced?s:require('./reconcile.cjs').receiveRecord(s,scope,confirmed);
  return access.updateBand(next,scope.orgId,scope.farmId,scope.bandId,x=>({...x,sharedAudit:{...x.sharedAudit,[row.id]:{...x.sharedAudit[row.id],restoredBy:uid,restoreRevision:confirmed.revision,seen:true}}}),rightFor(row.kind)+'.write');
 });
}
module.exports={auditKey,auditVersions,groups,markSeen,canRestore,restoreMutation,restoreChange};
