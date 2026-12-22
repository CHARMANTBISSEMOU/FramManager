'use strict';
const {createHash}=require('node:crypto');
const {HOUR}=require('./interval-review.cjs');
const LIMIT=300, allowed=new Set(['sync-verification-failed','sync-conflict','storage-write-failed']);
const errors=()=>Error('Source des diagnostics reçus indisponible.');
// No account key or raw document path leaves this module. The query is over
// immutable, server-timestamped, opt-in events only, not backup or chat data.
function checkedRow(doc,start,end){
 const id=doc?.id,path=doc?.ref?.path,value=doc?.data?.();
 if(typeof id!=='string'||! /^[a-f0-9]{32}$/.test(id)||
  typeof path!=='string'||!/^frammanagerSyncDiagnosticOwners\/[A-Za-z0-9_-]{1,128}\/syncDiagnosticEvents\/[a-f0-9]{32}$/.test(path)||!path.endsWith('/'+id))throw errors();
 if(!value||Object.keys(value).length!==4||!['event','surface','release','createdAt'].every(k=>Object.hasOwn(value,k))||
  !allowed.has(value.event)||value.surface!=='mobile'||value.release!=='unknown')throw errors();
 const at=value.createdAt?.toMillis?.();
 if(!Number.isFinite(at)||at<start||at>=end)throw errors();
 return {id:createHash('sha256').update('sync-received-v1:'+id).digest('hex'),event:value.event,surface:value.surface,release:value.release};
}
async function readReceivedHour(db,start,now=Date.now()){
 const end=start+HOUR;
 if(!Number.isSafeInteger(start)||start<0||start%HOUR||!Number.isSafeInteger(now)||end>Math.floor(now/HOUR)*HOUR)throw errors();
 const q=db.collectionGroup('syncDiagnosticEvents')
  .where('createdAt','>=',new Date(start))
  .where('createdAt','<',new Date(end)).orderBy('createdAt','asc').limit(LIMIT+1);
 const snapshot=await q.get();
 if(!snapshot||snapshot.metadata?.fromCache===true||!Array.isArray(snapshot.docs)||snapshot.docs.length>LIMIT||
  snapshot.size!==snapshot.docs.length)throw errors();
 const rows=new Map();
 for(const doc of snapshot.docs){
  const row=checkedRow(doc,start,end), prior=rows.get(row.id);
  if(prior&&JSON.stringify(prior)!==JSON.stringify(row))throw errors();
  rows.set(row.id,row);
 }
 return {hour:start,events:[...rows.values()]};
}
// Only the due closed window is collected; failed query/hour is deliberately
// left uncertified. A later scheduled call retries the same cursor.
async function runReceivedReview({db,review,now=Date.now}){
 const config=await review.ensureDefault(),time=now(),end=config.cursor+config.intervalHours*HOUR;
 if(end>Math.floor(time/HOUR)*HOUR)return review.run({expectedRevision:config.revision,expectedCursor:config.cursor});
 const unavailableHours=[];
 for(let at=config.cursor;at<end;at+=HOUR){
  try{
   // Requery previously successful hours: immutable source, and conflicts
   // fail closed. Existing certificates are reused by the worker on retry.
   await review.certify(await readReceivedHour(db,at,time));
  }catch{unavailableHours.push(at);}
 }
 // Failed source queries cannot be hidden by an old certificate: store the
 // incomplete result, preserve the cursor and retry this window next time.
 return review.run({expectedRevision:config.revision,expectedCursor:config.cursor,unavailableHours});
}
module.exports={readReceivedHour,runReceivedReview,LIMIT};
