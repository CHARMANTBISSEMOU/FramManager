'use strict';
const access=require('../access/model.cjs'),reports=require('../reports/model.cjs'),pharmacy=require('../reports/pharmacy.cjs'),sales=require('../sales/model.cjs');
const {encodePayload,rightFor}=require('./records.cjs');
function getBand(state,scope){return access.orgOf(state,scope.orgId)?.farms.find(f=>f.id===scope.farmId)?.bands.find(b=>b.id===scope.bandId);}
const localExpense=(band,key)=>(band.manualExpenses??[]).find(x=>x.id===key);
const lastExpenseOperation=(band,key)=>(band.localOutbox??[]).filter(x=>x.kind==='expense'&&x.key===key).at(-1);
const lastOperation=(band,kind,date)=>(band.localOutbox??[]).filter(x=>x.kind===kind&&x.key===date).at(-1);
const tombstone=(band,kind,date)=>lastOperation(band,kind,date)?.payload?.deleted?lastOperation(band,kind,date).payload:undefined;
const localRecord=(band,kind,date)=>(kind==='report'?band.reports?.[date]:kind==='sale'?band.salesRecords?.[date]:localExpense(band,date))??tombstone(band,kind,date);
const localKeys=(band,kind)=>kind==='expense'?[...new Set([...(band.manualExpenses??[]).map(x=>x.id),...(band.localOutbox??[]).filter(x=>x.kind==='expense'&&x.payload?.deleted).map(x=>x.key)])]:[...new Set([...Object.keys(kind==='report'?band.reports??{}:band.salesRecords??{}),...(band.localOutbox??[]).filter(x=>x.kind===kind&&x.payload?.deleted).map(x=>x.key)])];
function localCanonical(band,kind,date){const r=localRecord(band,kind,date);return r?encodePayload(kind,date,r):null;}
const keyOf=(kind,date)=>kind+'/'+date;
function noteSynced(state,scope,remote){
 const key=keyOf(remote.kind,remote.date);
 return access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,b=>({...b,sharedRevisions:{...b.sharedRevisions,[key]:{
  revision:remote.revision,mutationId:remote.mutationId,localValue:localCanonical(b,remote.kind,remote.date)
 }}}),rightFor(remote.kind)+'.write');
}
// Incoming declarations use the same business functions as local reports and
// sales, including inventory valuation/reconciliation. A pre-existing edited
// local declaration is never replaced silently.
function receiveRecord(state,scope,remote,{force=false}={}){
 const b=getBand(state,scope),org=access.orgOf(state,scope.orgId);
 if(!b||b.archived||org.owner!==state.session)throw Error('Bande non disponible pour la synchronisation.');
 const key=keyOf(remote.kind,remote.date),meta=b.sharedRevisions?.[key];
 const current=localCanonical(b,remote.kind,remote.date),incoming=encodePayload(remote.kind,remote.date,remote.payload);
 if(meta?.revision>=remote.revision)return state;
 if(current===incoming)return noteSynced(state,scope,remote);
 const draft=remote.kind==='report'?b.reportDrafts?.[remote.date]:remote.kind==='sale'?b.saleDrafts?.[remote.date]:null;
 const meaningfulDraft=!!draft&&(current!==null||(remote.kind==='sale'?sales.saleEntered(draft):remote.kind==='report'?reports.reportEntered(draft):true));
 if(!force&&(meaningfulDraft||current!==null&&current!==meta?.localValue))throw Object.assign(Error('Une saisie locale existe pour cette date. Comparez les deux versions.'),{code:'conflict'});
 const mutationId='remote-'+remote.writerUid+'-'+remote.mutationId;
 let next;
 if(remote.kind==='report'&&remote.payload.deleted){
  const previous=b.reports?.[remote.date];
  next=state;
  if(previous){
   next=access.updateBand(next,scope.orgId,scope.farmId,scope.bandId,band=>reports.saveDraft(band,remote.date,{deaths:0,consumed:0,sacks:0,products:[],ration:'',observations:'',heating:''}),'band.reports.write');
   next=pharmacy.save(next,scope,remote.date,()=>mutationId,true);
  }
  next=access.updateBand(next,scope.orgId,scope.farmId,scope.bandId,band=>{
   const {[remote.date]:removed,...remaining}=band.reports??{}, {[remote.date]:unused,...drafts}=band.reportDrafts??{};
   const payload={deleted:true,rev:removed?.rev??previous?.rev??0};
   return {...band,reports:remaining,reportDrafts:drafts,localOutbox:[...(band.localOutbox??[]),{id:mutationId+'-void',kind:'report',key:remote.date,payload}]};
  },'band.reports.write');
 }else if(remote.kind==='sale'&&remote.payload.deleted){
  next=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,band=>{
   const {[remote.date]:removed,...remaining}=band.salesRecords??{}, {[remote.date]:unused,...drafts}=band.saleDrafts??{};
   const stock=band.live+(removed?.quantity??0),saleDelta=Object.values(remaining).reduce((n,x)=>n+x.net,0);
   if(!Number.isSafeInteger(stock)||!Number.isSafeInteger(saleDelta))throw Error('Solde non représentable.');
   return {...band,live:stock,saleDelta,salesRecords:remaining,saleDrafts:drafts,localOutbox:[...(band.localOutbox??[]),{id:mutationId+'-void',kind:'sale',key:remote.date,payload:{deleted:true,revision:(removed?.revision??0)+1}}]};
  },'band.sales.write');
 }else if(remote.kind==='report'){
  next=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,band=>reports.saveDraft(band,remote.date,remote.payload),'band.reports.write');
  next=pharmacy.save(next,scope,remote.date,()=>mutationId,true);
 }else if(remote.kind==='expense'){
  next=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,band=>{
   const previous=localExpense(band,remote.date),p=remote.payload;
   if(p.deleted){
    if(!previous)return band;
    return reports.changeManualExpense(band,remote.date,null,mutationId,previous);
   }
   if(previous){
    if(p.category!==previous.category)throw Object.assign(Error('Catégorie de dépense différente. Vérifiez avant de remplacer.'),{code:'conflict'});
    return reports.changeManualExpense(band,remote.date,{date:p.date,label:p.label,amount:p.amount},mutationId,previous);
   }
   return reports.addExpense(band,{id:remote.date,date:p.date,category:p.category,label:p.label,amount:p.amount});
  },'band.expenses.write');
 }else{
  next=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,band=>sales.saveSale(band,remote.date,remote.payload.lines,mutationId),'band.sales.write');
 }
 next=noteSynced(next,scope,remote);
 return next;
}
function revisedLocally(band,kind,date){
 const local=localCanonical(band,kind,date),meta=band.sharedRevisions?.[keyOf(kind,date)];
 return local!==null&&local!==meta?.localValue;
}
module.exports={getBand,localRecord,localKeys,localCanonical,keyOf,noteSynced,receiveRecord,revisedLocally};
