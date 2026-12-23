'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),{generateKeyPairSync,randomBytes}=require('node:crypto');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,getDoc,writeBatch,setDoc,serverTimestamp}=require('firebase/firestore');
const adm=require('node:module').createRequire(require('node:path').resolve(__dirname,'../admin-console/package.json'));
const {initializeApp,deleteApp}=adm('firebase-admin/app'),{getFirestore}=adm('firebase-admin/firestore');
const {seal}=require('../mobile/features/support/relay-envelope.cjs'),{createRelayDecryptor}=require('../admin-console/relay-crypto.cjs'),{createRelayWorker,root,group,projection}=require('../admin-console/relay-worker.cjs');
const {createAiStore}=require('../admin-console/ai-store.cjs'),{createAiKeys}=require('../admin-console/ai-keys.cjs'),{createEncryptedVault}=require('../admin-console/ai-encrypted-vault.cjs');
test('Firebase réel isolé : dépôt atomique chiffré, statut, traitement sans serveur, refus non-admin et révocation',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!=='demo-frammanager')throw Error('Émulateur local obligatoire.');
 const projectId='demo-frammanager',env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync(__dirname+'/support-pilot.rules','utf8'),host:'127.0.0.1',port:8080}});
 const app=initializeApp({projectId},'relay-emulator'),db=getFirestore(app);
 try{
  const uid='fixture-relay-admin',other='fixture-ordinary',id='d'.repeat(32),keyId='e'.repeat(32),secret='synthetic-no-real-secret-4527';
  const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  const decryptor=createRelayDecryptor({privatePem:pair.privateKey,projectId});
  const box=await seal({pem:pair.publicKey,projectId,uid,requestId:id,payload:{operation:'add',params:{provider:'gemini',label:'Recette',apiKey:secret}},random:async n=>new Uint8Array(randomBytes(n))});
  const grant=db.collection('frammanagerAdminGrants').doc(uid),g={uid,role:'super-admin',active:true,expiresAt:new Date(Date.now()+3600000),capabilities:['tickets','ai.keys','ai.keys.write']};
  await grant.set(g);
  const claims={email_verified:true,frammanagerGlobalAdmin:true,auth_time:Math.floor(Date.now()/1000),firebase:{sign_in_second_factor:'totp'}};
  const admin=env.authenticatedContext(uid,claims).firestore(),outsider=env.authenticatedContext(other,claims).firestore(),ordinary=env.authenticatedContext(uid,{email_verified:true}).firestore();
  const request=root+'/'+uid+'/'+group+'/'+id,receipt=root+'/'+uid+'/receipts/'+id;
  function submit(client,extra={}){const b=writeBatch(client);b.set(doc(client,request),{...box,requestedAt:serverTimestamp(),...extra});b.set(doc(client,receipt),{status:'pending',requestedAt:serverTimestamp()});return b.commit();}
  await assertFails(submit(outsider));await assertFails(submit(ordinary));await assertFails(submit(admin,{apiKey:secret}));await assertFails(setDoc(doc(admin,request),{...box,requestedAt:serverTimestamp()}));
  await assertSucceeds(submit(admin));await assertFails(getDoc(doc(admin,request)));await assertFails(getDoc(doc(outsider,receipt)));await assertFails(setDoc(doc(admin,receipt),{status:'termine'},{merge:true}));
  a.equal((await assertSucceeds(getDoc(doc(admin,receipt)))).data().status,'pending');
  const vault=createEncryptedVault({db,projectId,masterKey:Buffer.alloc(32,8).toString('base64')}),keys=createAiKeys({store:createAiStore(db),vault,transport:{list:async()=>[{id:'fixture-text'}]},newId:()=>keyId});
  const worker=createRelayWorker({db,keys,decryptor,enabled:true});
  a.equal((await worker.run()).processed,1);a.equal((await worker.run()).processed,0);
  a.equal((await assertSucceeds(getDoc(doc(admin,receipt)))).data().status,'termine');
  a.equal((await assertSucceeds(getDoc(doc(admin,projection)))).data().keys[0].id,keyId);
  a.equal(await vault.read(keyId),secret);
  await assertFails(getDoc(doc(admin,'frammanagerAiEncryptedSecrets/'+keyId)));
  await assertFails(getDoc(doc(outsider,projection)));
  await grant.update({active:false});await assertFails(getDoc(doc(admin,receipt)));
 }finally{await db.terminate();await deleteApp(app);await env.cleanup();}
});
