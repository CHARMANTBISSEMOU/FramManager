'use strict';
const access=require('../access/model.cjs');
const {getBand,localRecord,localCanonical,receiveRecord,keyOf}=require('./reconcile.cjs');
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
// Review proposals are preserved in the same audit as received declarations.
// The server alone owns the final pending/accepted/rejected status.
const proposalKey=row=>'proposal/'+row.kind+'/'+row.id;
function auditProposals(state,scope,proposals,uid,requests=[]){
 const org=access.orgOf(state,scope.orgId),b=getBand(state,scope);
 if(!b||org.owner!==state.session||org.directoryOnlineUid!==uid)throw Error('Historique réservé au propriétaire.');
 const entries={...(b.sharedAudit??{})};let changed=false;
 for(const p of proposals){
  const id=proposalKey(p),before=entries[id];
  const author=requests.find(x=>x.orgId===scope.orgId&&x.requesterUid===p.writerUid)?.name??before?.author??'Collaborateur';
  if(before&&before.reviewStatus!== 'pending'&&p.status==='pending')continue;
  if(before&&before.reviewStatus===p.status&&before.author===author)continue;
  entries[id]={id,kind:p.kind,date:p.date,day:p.kind==='expense'?p.payload.date:p.date,
   revision:p.observedRevision,mutationId:p.id,writerUid:p.writerUid,author,
   updatedAt:p.createdAt,previous:clone(p.previous),previousRevision:p.observedRevision,payload:clone(p.payload),
   seen:before?.seen??false,reviewStatus:p.status,baseRevision:p.baseRevision,decisionBy:p.decisionBy,decisionAt:p.decisionAt,
   decisionRevision:p.decisionRevision,decisionMutationId:p.decisionMutationId,decisionPrevious:clone(p.decisionPrevious)};
  changed=true;
 }
 if(!changed)return state;
 // Audit entries remain writable on an archived band, without changing any
 // report, sale, expense or stock record.
 return {...state,organisations:state.organisations.map(o=>o.id!==scope.orgId?o:{...o,farms:o.farms.map(f=>f.id!==scope.farmId?f:{...f,bands:f.bands.map(x=>x.id!==scope.bandId?x:{...x,sharedAudit:entries})})})};
}
async function reviewChange({api,state,scope,row,remote,accept,uid,commit,mutationId}){
 const b=getBand(state,scope),org=access.orgOf(state,scope.orgId);
 if(!b||org.owner!==state.session||org.directoryOnlineUid!==uid||!row||row.reviewStatus!=='pending')throw Error('Validation réservée au PDG.');
 if(accept&&b.archived)throw Error('Bande archivée : aucune modification ne peut être acceptée.');
 const actual=await api.get(scope,row.kind,row.date,uid);
 if(!remote||actual?.revision!==remote.revision||actual?.mutationId!==remote.mutationId)throw Error('La version en ligne a changé. Comparez à nouveau.');
 const canonical=localCanonical(b,row.kind,row.date);
 const draft=row.kind==='report'?b.reportDrafts?.[row.date]:row.kind==='sale'?b.saleDrafts?.[row.date]:null;
 const meta=b.sharedRevisions?.[keyOf(row.kind,row.date)];
 // Owner must first reconcile a local draft or an unpublished/conflicting
 // local edit. An approval cannot silently overwrite it.
 if(accept&&(draft||canonical!==meta?.localValue||meta?.revision!==actual.revision||meta?.mutationId!==actual.mutationId))throw Error('Les versions locale et Firebase diffèrent. Résolvez cet écart avant d’accepter.');
 const proposal=await api.resolveProposal(scope,row.kind,row.mutationId,accept,{revision:actual.revision,mutationId:actual.mutationId},mutationId,uid);
 // Always preserve the decision even if the local device goes offline or
 // receives a concurrent edit. The ordinary sync reconciles the accepted
 // revision using the same accounting logic and never forces a replacement.
 let confirmed=null;
 if(accept)try{confirmed=await api.get(scope,row.kind,row.date,uid);}catch{}
 await commit(s=>{
  const withDecision=auditProposals(s,scope,[proposal],uid);
  if(!accept||confirmed?.revision!==proposal.decisionRevision||confirmed?.mutationId!==proposal.decisionMutationId)return withDecision;
  const current=getBand(withDecision,scope),currentMeta=current?.sharedRevisions?.[keyOf(row.kind,row.date)];
  if(!current||current.archived||localCanonical(current,row.kind,row.date)!==canonical||currentMeta?.revision!==actual.revision)return withDecision;
  try{return receiveRecord(withDecision,scope,confirmed);}catch{return withDecision;}
 });
 return proposal;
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
    g.pendingCount=g.rows.filter(r=>r.reviewStatus==='pending').length;
    g.author=g.rows.find(r=>r.author&&r.author!=='Collaborateur')?.author??g.author;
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
function currentEntryStatus(b,row){
 const expected=row.reviewStatus==='accepted'?row.decisionRevision:row.revision;
 const meta=b.sharedRevisions?.[keyOf(row.kind,row.date)],record=localRecord(b,row.kind,row.date);
 if(!meta||meta.revision<expected||!record)return 'missing';
 return record.deleted?'deleted':'ready';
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
 if(row.reviewStatus){
  if(row.reviewStatus!=='accepted'||!row.decisionPrevious)throw Error('Seule une modification acceptée peut être annulée.');
  row={...row,writerUid:row.decisionBy,revision:row.decisionRevision,mutationId:row.decisionMutationId,previous:row.decisionPrevious};
 }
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
module.exports={auditKey,auditVersions,proposalKey,auditProposals,reviewChange,groups,markSeen,currentEntryStatus,canRestore,restoreMutation,restoreChange};
