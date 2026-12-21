'use strict';

// Commande d’un planificateur privé. Aucune route internet, désactivée par défaut.
(async()=>{
 if(process.env.FRAM_ADMIN_AI_ANALYSIS!=='on')return console.log('Analyse automatique désactivée.');
 try{
  const {initializeApp,applicationDefault}=require('firebase-admin/app');
  const {getFirestore}=require('firebase-admin/firestore');
  const {configuredAi,createIncidentJob}=require('./ai-runtime.cjs');
  const env=process.env,projectId=env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??''))throw Error();
  const credential=applicationDefault(), app=initializeApp({credential,projectId},'frammanager-ai-worker');
  const db=getFirestore(app);
  try{
   const ai=configuredAi({env,db,credential});
   if(env.FRAM_ADMIN_DIAGNOSTIC_BUCKETS==='on')await require('./incident-source.cjs').publishClosedPushWindow(db);
   const result=await createIncidentJob({env,db,ai}).run();
   console.log(JSON.stringify(result));
  }finally{await db.terminate();}
 }catch{
  console.error('Analyse automatique indisponible.');
  process.exitCode=1;
 }
})();
