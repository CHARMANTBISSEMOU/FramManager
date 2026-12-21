'use strict';
const {aggregateIncidentBuckets}=require('./incident-buckets.cjs');
const hour=3600000, maxWindowEvents=2000;
const collection='frammanagerAdminDiagnosticCounters';
// This adapter is intentionally specific to an actual trusted server outcome.
// No raw error, user/installation id, notification payload or provider response enters it.
async function recordPushDelivery(db,unconfirmed,now=Date.now()){
 if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(unconfirmed)||unconfirmed<0||unconfirmed>10000)throw Error('Compteur invalide.');
 if(!unconfirmed)return;
 const h=Math.floor(now/hour)*hour, ref=db.collection(collection).doc(String(h));
 await db.runTransaction(async tx=>{
  const prior=(await tx.get(ref)).data();
  const previous=prior?.pushUnconfirmed??0;
  if(!Number.isSafeInteger(previous)||previous<0)throw Error('Compteur invalide.');
  tx.set(ref,{windowStart:h,pushUnconfirmed:Math.min(maxWindowEvents,previous+unconfirmed)});
 });
}
async function publishClosedPushWindow(db,now=Date.now()){
 if(!Number.isSafeInteger(now)||now<hour)throw Error('Fenêtre invalide.');
 const end=Math.floor(now/hour)*hour,start=end-hour;
 const summary=db.collection('frammanagerAdminDiagnostics').doc('summary');
 return db.runTransaction(async tx=>{
  const source=(await tx.get(db.collection(collection).doc(String(start)))).data();
  if(!source)return false; // absence de signal; pas de zéro inventé.
  const n=source.pushUnconfirmed;
  if(source.windowStart!==start||!Number.isSafeInteger(n)||n<1||n>maxWindowEvents)throw Error('Fenêtre invalide.');
  const old=(await tx.get(summary)).data();
  if(old&&(!(old.generatedAt?.toMillis?.()<end)||old.source!=='trusted-push-window'))return false;
  const report=aggregateIncidentBuckets([{hour:new Date(start),event:'push-delivery-unconfirmed',surface:'server',release:'unknown',count:n}],{windowEnd:new Date(end),windowHours:1});
  tx.set(summary,{source:'trusted-push-window',...report});
  return true;
 });
}
module.exports={recordPushDelivery,publishClosedPushWindow};
