'use strict';
(async()=>{
 const env=process.env;
 if(env.FRAM_WORKSPACE_LINKS!=='on'||env.FRAM_WORKSPACE_LINK_PUSH!=='on')return console.log('Notifications de liaison désactivées.');
 try{
  const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
  const projectId=env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??''))throw Error();
  const app=initializeApp({credential:applicationDefault(),projectId},'frammanager-module-link-push');
  const db=getFirestore(app);
  try{
   // Reuse the private Expo transport only; do not start the support discovery job.
   const runtime=require('./push-runtime.cjs').createPushRuntime({db,auth:getAuth(app),env:{...env,FRAM_SUPPORT_PUSH:'on'}});
   const worker=require('./module-link-runtime.cjs').createModuleLinkPushWorker({db,notifications:runtime.server});
   const result=await worker.poll();
   result.receipts=await runtime.receipts.poll();
   console.log(JSON.stringify(result));
  }finally{await db.terminate();}
 }catch{console.error('Traitement des notifications de liaison indisponible.');process.exitCode=1;}
})();
