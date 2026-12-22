'use strict';
(async()=>{
 const {config,produce,firestoreStore}=require('./control-producer.cjs');
 let db;
 try{
  const settings=config(process.env);
  if(!settings)return console.log('Producteur de projections désactivé.');
  const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
  const app=initializeApp({credential:applicationDefault(),projectId:settings.projectId},'frammanager-control-producer');db=getFirestore(app);
  const result=await produce({auth:getAuth(app),store:firestoreStore(db),settings});
  // CLI deliberately prints only section availability; no names, IDs, raw tokens or records.
  console.log(JSON.stringify({published:settings.publish,sections:Object.entries(result).map(([section,d])=>({section,certified:d.certified,...(Array.isArray(d.users)?{users:d.users.length}:{}),...(Array.isArray(d.organisations)?{organisations:d.organisations.length}:{}),...(Array.isArray(d.bands)?{bands:d.bands.length}:{}),...(Array.isArray(d.days)?{coveredDays:d.days.length}:{})}))}));
 }catch{console.error('Projections administratives indisponibles.');process.exitCode=1;}
 finally{if(db)await db.terminate();}
})();
