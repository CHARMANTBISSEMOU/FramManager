'use strict';
// One shot, no web server and no scheduler created here. Owner-controlled
// runner may invoke this within a strict no-cost budget.
(async()=>{
 if(process.env.FRAM_ADMIN_AI_RELAY!=='on')return console.log('Relais désactivé.');
 let db;
 try{
  const env=process.env,projectId=env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??'')||env.FRAM_ADMIN_RELAY_APPROVED_PROJECT!==projectId||env.FRAM_ADMIN_AI_VAULT_MODE!=='firestore-encrypted')throw Error();
  const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
  const credential=applicationDefault(),app=initializeApp({credential,projectId},'frammanager-relay');db=getFirestore(app);
  const ai=require('./ai-runtime.cjs').configuredAi({env,db,credential}),decryptor=require('./relay-crypto.cjs').createRelayDecryptor({privatePem:env.FRAM_ADMIN_RELAY_PRIVATE_KEY?.replace(/\\n/g,'\n'),projectId});
  const relay=require('./relay-worker.cjs').createRelayWorker({db,keys:ai.keys,decryptor,enabled:true});
  console.log(JSON.stringify(await relay.run())); // counts only, no data
 }catch{console.error('Relais non confirmé.');process.exitCode=1;}
 finally{if(db)await db.terminate();}
})();
