'use strict';
(async()=>{
 const env=process.env;
 if(env.FRAM_SUPPORT_PUSH!=='on')return console.log('Notifications push désactivées.');
 try{
  const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore,FieldPath}=require('firebase-admin/firestore');
  const projectId=env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??''))throw Error();
  const app=initializeApp({credential:applicationDefault(),projectId},'frammanager-support-push');
  const db=getFirestore(app);
  try{
   const job=require('./push-runtime.cjs').supportPushJob({db,auth:getAuth(app),env,documentId:FieldPath.documentId()});
   const result=await job.poll();
   if(env.FRAM_ADMIN_DIAGNOSTIC_BUCKETS==='on')
    await require('./incident-source.cjs').recordPushDelivery(db,result.unconfirmed);
   console.log(JSON.stringify(result));
  }finally{await db.terminate();}
 }catch{
  console.error('Traitement des notifications indisponible.');
  process.exitCode=1;
 }
})();
