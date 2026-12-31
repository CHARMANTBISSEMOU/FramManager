'use strict';
const reports=require('../reports/model.cjs');
const {validDate,normalize}=require('./records.cjs');
const sales=require('../sales/model.cjs');
const draftPrefix=(uid,scope,kind)=>'frammanager.shared.draft.'+[uid,scope.orgId,scope.farmId,scope.bandId,kind,''].join('.');
const dateKey=(prefix,date)=>prefix+date;
const reviewKey=key=>key+'.review';
async function rememberReview(storage,key,proposal){
 if(proposal?.id)await storage.setItem(reviewKey(key),JSON.stringify({id:proposal.id,...(proposal.payload?{proposal}: {})}));
}
const recordedDates=rows=>Object.fromEntries(rows.filter(x=>x&&validDate(x.date)&&!x.payload?.deleted).map(x=>[x.date,true]));
function selectedPeriod(band,start,end){
 return reports.period(band,start,'end',end);
}
function dayMoves(band,selection,date){
 const p=selectedPeriod(band,selection?.start??date,selection?.end??date);
 if(!validDate(date)||date<p.start||date>p.end)throw Error('Journée hors de la période sélectionnée.');
 return {period:p,number:reports.bandDay(band,date),index:reports.bandDay(band,date)-reports.bandDay(band,p.start)+1,
  previous:date>p.start?reports.addDays(date,-1):null,next:date<p.end?reports.addDays(date,1):null};
}
async function readReview(storage,key){
 try{const value=JSON.parse(await storage.getItem(reviewKey(key))||'null');return value&&typeof value.id==='string'?value:null;}catch{return null;}
}
async function employeeSaveOptions(storage,key){
 const receipt=await readReview(storage,key);
 return {reviewExisting:true,...(receipt?.id?{previousProposalId:receipt.id}:{})};
}
function shouldSend(kind,draft){
 if(kind==='report')return draft.baseRevision!==null||reports.reportEntered(draft.payload);
 if(kind==='sale')return sales.saleEntered(draft.payload?.lines??[]);
 return false;
}
async function scopedDrafts(storage,prefix,start,end){
 const keys=await storage.getAllKeys(),valid=[],invalid=[];
 for(const key of keys){
  if(!key.startsWith(prefix))continue;
  const date=key.slice(prefix.length);
  if(!validDate(date)||date<start||date>end)continue;
  try{
   const raw=await storage.getItem(key);if(raw===null)continue;
   const draft=JSON.parse(raw);
   if(!draft?.payload||typeof draft.payload!=='object'||typeof draft.mutationId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(draft.mutationId)||
      !(draft.baseRevision===null||Number.isSafeInteger(draft.baseRevision)&&draft.baseRevision>=1))throw Error('Brouillon non conforme.');
   valid.push({date,key,raw,draft});
  }catch{invalid.push({date,message:'Brouillon illisible, conservé.'});}
 }
 return {valid:valid.sort((a,b)=>a.date.localeCompare(b.date)),invalid};
}
async function savePeriodDrafts({storage,api,scope,kind,uid,band,period,alive=()=>true}){
 if(!['report','sale'].includes(kind))throw Error('Cette période ne contient pas de rapports ni de ventes.');
 const p=selectedPeriod(band,period.start,period.end),prefix=draftPrefix(uid,scope,kind);
 const {valid,invalid}=await scopedDrafts(storage,prefix,p.start,p.end);
 const saved=[],proposed=[],queued=[],empty=[],failed=[...invalid];
 for(const row of valid){
  if(!alive())break;
  try{
   if(!shouldSend(kind,row.draft)){empty.push(row.date);continue;}
   normalize(kind,row.date,row.draft.payload); // reject malformed declarations before transmission
   const attempted=JSON.stringify({...row.draft,attempted:true});
   if(await storage.getItem(row.key)!==row.raw){failed.push({date:row.date,message:'Brouillon actualisé, conservé.'});continue;}
   await storage.setItem(row.key,attempted);
   const result=await api.save(scope,kind,row.date,row.draft.payload,row.draft.mutationId,row.draft.baseRevision,uid,await employeeSaveOptions(storage,row.key));
   if(result.reviewPending)await rememberReview(storage,row.key,result.proposal);
   // Never delete a draft that changed on another screen during transmission.
   if(await storage.getItem(row.key)===attempted)await storage.removeItem(row.key);
   (result.localPending?queued:result.reviewPending?proposed:saved).push(result);
  }catch(e){failed.push({date:row.date,message:e.message||'Transmission non confirmée.',...(e.code==='conflict'?{conflict:true,record:e.record}: {})});}
 }
 return {saved,proposed,queued,empty,failed};
}
// Polling is not a new form: keep the exact draft object and line IDs
// while the remote revision is unchanged, even if the user has focused a blank
// input but has not typed yet. A new ID would remount the native TextInput.
function refreshedDraft(current,row,makeBlank,makeId,proposal){
 const pending=proposal?.status==='pending'&&proposal.payload?proposal:null;
 const baseRevision=row?.revision??pending?.observedRevision??null;
 const sourceProposalId=pending?.id??null;
 if(current&&current.baseRevision===baseRevision&&(current.sourceProposalId??null)===sourceProposalId&&(current.localMutationId??null)===(row?.localPending?row.mutationId:null))return current;
 return {payload:pending?.payload??row?.payload??makeBlank(),baseRevision,mutationId:makeId(),...(sourceProposalId?{sourceProposalId}: {}),...(row?.localPending?{localMutationId:row.mutationId}:{})};
}
module.exports={draftPrefix,dateKey,reviewKey,rememberReview,readReview,employeeSaveOptions,recordedDates,selectedPeriod,dayMoves,shouldSend,scopedDrafts,savePeriodDrafts,refreshedDraft};
