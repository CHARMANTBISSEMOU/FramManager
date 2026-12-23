'use strict';
// Trusted runner. Off by default; no remote endpoint for certification.
// The explicit optional file must contain an already filtered full CLOSED
// UTC hour from an authoritative collector. Never import general log files.
(async()=>{
 if(process.env.FRAM_ADMIN_PERIODIC_REVIEW!=='on')return console.log('Revue périodique désactivée.');
 try{
  const fs=require('node:fs/promises');
  const {initializeApp,applicationDefault}=require('firebase-admin/app');
  const {getFirestore}=require('firebase-admin/firestore');
  const {createIntervalReview,firestoreReviewStore}=require('./interval-review.cjs');
  const projectId=process.env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??''))throw Error();
  if(process.argv.length!==2&&(process.argv.length!==4||process.argv[2]!=='--certified-hour'))throw Error();
  const credential=applicationDefault(),app=initializeApp({credential,projectId},'frammanager-periodic-review');
  const db=getFirestore(app);
  try{
   const receivedOnly=process.env.FRAM_ADMIN_RECEIVED_SYNC_SOURCE==='on';
   const review=createIntervalReview({store:firestoreReviewStore(db,{receivedOnly}),receivedOnly});
   if(process.argv[2]){
    if(receivedOnly)throw Error();
    const file=await fs.open(process.argv[3],'r');let input;
    try{
     const stat=await file.stat();
     if(!stat.isFile()||stat.size>100000)throw Error();
     const buffer=Buffer.alloc(100001);const {bytesRead}=await file.read(buffer,0,buffer.length,0);
     if(bytesRead>100000||bytesRead!==stat.size)throw Error();
     input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,bytesRead)));
    }finally{await file.close();}
    console.log(JSON.stringify({certified:await review.certify(input)}));
   }else{
    await require('./native-review-bridge.cjs').applyPendingNativeReviews(db);
    await review.ensureDefault();
    const result=receivedOnly?await require('./received-sync-source.cjs').runReceivedReview({db,review}):await review.run();
    let aiStatus;
    if(process.env.FRAM_ADMIN_AI_PERIODIC_REVIEW==='on'){
     const ai=require('./ai-runtime.cjs').configuredAi({env:process.env,db,credential});
     const worker=require('./periodic-ai-review.cjs').createPeriodicAiReview({db,ai,env:process.env});
     aiStatus=(await worker.run(await review.latest())).status;
    }
    console.log(JSON.stringify({status:result.status,...(aiStatus?{aiStatus}:{}),...(result.id?{id:result.id,coveredHours:result.coveredHours,expectedHours:result.expectedHours,total:result.summary.total}:{})}));
   }
  }finally{await db.terminate();}
 }catch{console.error('Revue périodique indisponible.');process.exitCode=1;}
})();
