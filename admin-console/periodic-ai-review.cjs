'use strict';
const {createWorker,hypothesisCodes}=require('./incident-worker.cjs');
const {HOUR}=require('./interval-review.cjs');
const SYSTEM='Classe uniquement les signaux techniques agrégés fournis. Retour JSON version:1,hypotheses:tableau contenant event,surface,release et code autorisé. Ne déduis pas de cause certaine, ne demande ni identités, ni logs bruts, ni action automatique.';
function createPeriodicAiReview({db,ai,env={},now=Date.now}={}){
 if(env.FRAM_ADMIN_AI_PERIODIC_REVIEW!=='on')return null;
 const limit=Number(env.FRAM_ADMIN_AI_DAILY_LIMIT??4);
 if(!Number.isInteger(limit)||limit<1||limit>24)throw Error('Plafond IA invalide.');
 const valid=r=>r?.complete===true&&r.version===1&&Number.isSafeInteger(r.start)&&r.start>=0&&Number.isSafeInteger(r.end)&&r.end<=now()&&r.start%HOUR===0&&r.end%HOUR===0&&r.id===r.start+'-'+r.end&&r.expectedHours>=1&&r.expectedHours<=168&&r.end-r.start===r.expectedHours*HOUR&&r.coveredHours===r.expectedHours&&r.summary?.version===1;
 async function persist(report,status,incidents=[]){
  const record={version:1,start:report.start,end:report.end,status,incidents};
  const ref=db.collection('frammanagerReviewAiRuns').doc(report.id),projection=db.collection('frammanagerNativeReviewProjection').doc('analysis');
  await db.runTransaction(async tx=>{
   const prior=(await tx.get(ref)).data(),latest=(await tx.get(projection)).data();
   if(prior)return;
   if(status!=='sans-cle')tx.create(ref,record);
   if(!latest||latest.end<record.end||latest.end===record.end&&latest.status==='sans-cle')tx.set(projection,record);
  });
 }
 return {async run(report){
  if(!valid(report))return {status:'couverture-incomplete'};
  const previous=(await db.collection('frammanagerReviewAiRuns').doc(report.id).get()).data();
  if(previous)return {status:'deja-traite'};
  // The worker validates the complete summary contract before any model call.
  let reserved=false,missing=false;
  const worker=createWorker({now,timeoutMs:27000,analyze:async(input,{signal})=>{
   const keyId=await ai.keys.purpose('incidents');
   if(!keyId){missing=true;throw Error('Clé non affectée.');}
   if(!await ai.store.reserveInference(keyId,{dailyLimit:limit,windowEnd:report.end}))throw Error('Budget ou fenêtre.');
   reserved=true;if(signal.aborted)throw Error('Annulé.');
   const allowed=Object.fromEntries(input.signals.map(x=>[x.event,hypothesisCodes[x.event]]));
   return ai.keys.useForAnalysis(keyId,({provider,key,model})=>{
    if(signal.aborted)throw Error('Annulé.');
    return ai.transport.generate({provider,key,model,system:SYSTEM,input:JSON.stringify({signals:input.signals,allowed}),signal});
   });
  }});
  const result=await worker.run(report.summary);
  if(missing){await persist(report,'sans-cle');return {status:'sans-cle'};}
  if(result.status==='aucun-signal'){await persist(report,'aucun-signal');return {status:'aucun-signal'};}
  if(!reserved)return {status:'temporise'};
  const incidents=result.incidents.map(x=>({event:x.event,surface:x.surface,release:x.release,count:x.count,...(x.hypothesis?{code:x.hypothesis.code}:{})}));
  await persist(report,result.status,incidents);
  return {status:result.status,count:incidents.length};
 }};
}
module.exports={createPeriodicAiReview};
