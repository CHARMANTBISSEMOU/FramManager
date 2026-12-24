'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const {doc,setDoc,Timestamp,writeBatch}=require('firebase/firestore');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createNativeAdmin}=require('../mobile/features/support/admin-native.cjs');
const {createClient,cycle,decodeReport}=require('../admin-console/spark-scheduled-review.cjs');
const {analyse}=require('../admin-console/spark-auto-ai.cjs');
const {seal}=require('../mobile/features/support/relay-envelope.cjs');
const {generateKeyPairSync,randomBytes}=require('node:crypto');
const autoFragment=fs.readFileSync(__dirname+'/spark-auto-ai.rules-fragment.txt','utf8');
const pid='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080',key='fake-only-emulator',pwd='Distinct-fictitious-123!';
test('Relais Auth limité : fenêtre fermée, pagination, consentement, rapport atomique, refus des données privées et révocation',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!==pid)throw Error('Émulateurs locaux requis');
 async function signup(email,verified=true){
  const auth=createFirebaseAuth({projectId:pid,apiKey:key,emulatorOrigin:A});
  const u=await auth.signUp(email,pwd);
  if(verified){
   await auth.sendVerification();
   const codes=(await (await fetch(A+'/emulator/v1/projects/'+pid+'/oobCodes')).json()).oobCodes;
   const code=codes.find(c=>c.email===email&&c.requestType==='VERIFY_EMAIL').oobCode;
   const r=await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})});
   assert(r.ok);assert(await auth.recheckVerification());
  }
  return {auth,uid:u.uid,email};
 }
 const admin=await signup('scheduled-primary@example.invalid'),second=await signup('scheduled-secondary@example.invalid'),relay=await signup('scheduled-relay@example.invalid',false),user=await signup('scheduled-user@example.invalid'),off=await signup('scheduled-off@example.invalid');
 const template=fs.readFileSync(__dirname+'/support-pair-spark-pinned.template.rules','utf8');
 const fragment=fs.readFileSync(__dirname+'/spark-relay.rules-fragment.txt','utf8')
  .replace('return false && request.auth','return true && request.auth')
  .replaceAll('__RELAY_UID__',relay.uid).replaceAll('__RELAY_EMAIL__',relay.email).replaceAll('__ADMIN_UID__',admin.uid);
 const rules=template.replace('return false && uid','return true && uid').replaceAll('__OWNER_PRIMARY_UID__',admin.uid).replaceAll('__OWNER_PRIMARY_EMAIL__',admin.email).replaceAll('__OWNER_SECOND_UID__',second.uid).replaceAll('__OWNER_SECOND_EMAIL__',second.email)
  .replace('    match /{document=**} { allow read, write: if false; }',()=>fragment+autoFragment+'    match /{document=**} { allow read, write: if false; }');
 const env=await initializeTestEnvironment({projectId:pid,firestore:{rules,host:'127.0.0.1',port:8080}});
 const client=createClient({projectId:pid,apiKey:key,email:relay.email,password:pwd,relayUid:relay.uid,emulatorOrigin:A});
 const end=Math.floor(Date.now()/3600000)*3600000,start=end-3600000;
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore(),batch=writeBatch(db);
   batch.set(doc(db,'frammanagerSparkReviewSettings/'+admin.uid),{intervalHours:1,updatedAt:Timestamp.now()});
   batch.set(doc(db,'frammanagerSyncDiagnosticConsent/'+user.uid),{enabled:true,updatedAt:Timestamp.now()});
   batch.set(doc(db,'frammanagerSyncDiagnosticConsent/'+off.uid),{enabled:false,updatedAt:Timestamp.now()});
   for(let i=0;i<103;i++)batch.set(doc(db,'frammanagerSyncDiagnosticOwners/'+user.uid+'/syncDiagnosticEvents/'+i.toString(16).padStart(32,'0')),{event:'sync-conflict',surface:'mobile',release:'unknown',createdAt:Timestamp.fromMillis(start+1)});
   batch.set(doc(db,'frammanagerSyncDiagnosticOwners/'+user.uid+'/syncDiagnosticEvents/'+'a'.repeat(32)),{event:'storage-write-failed',surface:'mobile',release:'unknown',createdAt:Timestamp.fromMillis(end)});
   batch.set(doc(db,'frammanagerSyncDiagnosticOwners/'+off.uid+'/syncDiagnosticEvents/'+'b'.repeat(32)),{event:'sync-verification-failed',surface:'mobile',release:'unknown',createdAt:Timestamp.fromMillis(start+1)});
   batch.set(doc(db,'backupVaults/'+user.uid),{revision:1});
   batch.set(doc(db,'frammanagerActivityProfiles/'+user.uid),{enabled:true,name:'Personne fictive'});
   await batch.commit();
  });
  const first=await cycle({client,adminUid:admin.uid});assert.equal(first.status,'published');assert.equal(first.events,103);assert.equal(first.accounts,1);assert.equal(first.readComplete,true);
  const secondRun=await cycle({client,adminUid:admin.uid});assert.equal(secondRun.status,'not-due');
  const d=decodeReport(await client.call('/frammanagerSparkScheduledReports/'+admin.uid));assert.equal(d.events,103);assert.equal(d.groups[0].code,'sync-conflict');
  assert(!JSON.stringify(d).includes(user.uid));assert(!JSON.stringify(d).includes(off.uid));
  await assert.rejects(client.call('/backupVaults/'+user.uid),/non confirmée/);
  await assert.rejects(client.call('/frammanagerActivityProfiles/'+user.uid),/non confirmée/);
  await assert.rejects(client.call('/frammanagerSyncDiagnosticOwners/'+off.uid+':runQuery',{structuredQuery:{from:[{collectionId:'syncDiagnosticEvents'}],limit:5}}));
  await assert.rejects(client.call('/frammanagerSyncDiagnosticConsent/'+user.uid),/non confirmée/);
  const forged=createClient({projectId:pid,apiKey:key,email:user.email,password:pwd,relayUid:user.uid,emulatorOrigin:A});await forged.login();
  await assert.rejects(forged.call('/frammanagerSparkScheduledReports/'+admin.uid));
  const transport=async(url,opts)=>{const u=new URL(url);if(u.hostname==='identitytoolkit.googleapis.com')return fetch(A+'/'+u.hostname+u.pathname+u.search,opts);if(u.hostname==='firestore.googleapis.com')return fetch(F+u.pathname+u.search,opts);throw Error('External denied');};
  let saved=null;const api=createNativeAdmin({projectId:pid,apiKey:key,fetchImpl:transport,sessionStore:{read:async()=>saved,write:async v=>{saved=v;},clear:async()=>{saved=null;}}});
  await api.beginPair(admin.email,pwd);await api.finishPair(pwd,second.email);assert.equal((await api.sparkScheduledReview()).events,103);
  // Activation is paired-admin only, and the relay may see ciphertext only.
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  const random=n=>Uint8Array.from(randomBytes(n)),secret='fake-only-emulator-key-123';
  const config=await api.sparkAutoSet(true,(uid,requestId)=>seal({pem:publicKey,projectId:pid,uid,requestId,random,payload:{provider:'gemini',model:'test-model',key:secret,freeConfirmed:true}}),random);
  assert.equal(config.enabled,true);
  const configPath='/frammanagerSparkAiConfig/'+admin.uid,cfg=await client.call(configPath);assert(!JSON.stringify(cfg).includes(secret));
  await assert.rejects(forged.call(configPath));
  await assert.rejects(client.call(':commit',{writes:[{update:{name:client.doc+configPath,fields:cfg.fields}}]}));
  // Travel back for a synthetic configuration existing before this closed window.
  await env.withSecurityRulesDisabled(async ctx=>{const {updateDoc}=require('firebase/firestore');await updateDoc(doc(ctx.firestore(),configPath.slice(1)),{updatedAt:Timestamp.fromMillis(end-1)});});
  let calls=0;
  const args={client,adminUid:admin.uid,projectId:pid,privatePem:privateKey,report:d,fetchImpl:async(url,opts)=>{calls++;assert(!opts.body.includes(user.uid));assert(!opts.body.includes(secret));return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'Hypothèse synthétique; vérifier la révision.'}]}}]})};}};
  assert.equal((await analyse(args)).status,'analysed');
  assert.equal((await analyse(args)).status,'already-reserved');
  assert.equal(calls,1);
  assert.equal((await api.sparkAutoResult(end)).stage,'analysed');
  await assert.rejects(forged.call('/frammanagerSparkScheduledAi/'+admin.uid+'/windows/'+end));
  assert.equal((await api.sparkAutoSet(false,null,random)).enabled,false);
  assert(!('envelope' in (await client.call(configPath)).fields));
  // Paired admin read only; no relay role.
  const base=F+'/v1/projects/'+pid+'/databases/(default)/documents';
  const primaryToken=await admin.auth.getIdToken();
  // Token from the independent account sign-in is not the paired login, so it
  // cannot read by virtue of primary UID alone.
  const denied=await fetch(base+'/frammanagerSparkScheduledReports/'+admin.uid,{headers:{Authorization:'Bearer '+await user.auth.getIdToken()}});assert.equal(denied.status,403);
  const revoked=await initializeTestEnvironment({projectId:pid,firestore:{host:'127.0.0.1',port:8080,rules:rules.replace('return true && request.auth != null\n        && request.auth.uid','return false && request.auth != null\n        && request.auth.uid')}});
  await assert.rejects(client.call('/frammanagerSparkScheduledReports/'+admin.uid));await revoked.cleanup();
 }finally{await env.cleanup();}
});

test('Règles de recette existantes inchangées + fragment technique, bilan vide confirmé',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!==pid)throw Error('Émulateurs locaux requis');
 const auth=createFirebaseAuth({projectId:pid,apiKey:key,emulatorOrigin:A});
 const u=await auth.signUp('existing-recipe-relay@example.invalid',pwd);
 const recip='recette-supervision-technique';
 const base=fs.readFileSync(__dirname+'/support-pilot.rules','utf8');
 const fragment=fs.readFileSync(__dirname+'/spark-relay.rules-fragment.txt','utf8')
  .replace('return false && request.auth','return true && request.auth').replaceAll('__RELAY_UID__',u.uid)
  .replaceAll('__RELAY_EMAIL__','existing-recipe-relay@example.invalid').replaceAll('__ADMIN_UID__',recip);
 const rules=base.replace('    match /{document=**} { allow read, write: if false; }',()=>fragment+autoFragment+'    match /{document=**} { allow read, write: if false; }');
 const env=await initializeTestEnvironment({projectId:pid,firestore:{rules,host:'127.0.0.1',port:8080}});
 try{
  await env.clearFirestore();
  const client=createClient({projectId:pid,apiKey:key,email:'existing-recipe-relay@example.invalid',password:pwd,relayUid:u.uid,emulatorOrigin:A});
  const result=await cycle({client,adminUid:recip});
  assert.equal(result.status,'published');assert.equal(result.events,0);assert.equal(result.intervalHours,168);
  assert.equal((await cycle({client,adminUid:recip})).status,'not-due');
  await assert.rejects(client.call('/backupVaults/'+u.uid));
  await assert.rejects(client.call('/frammanagerSparkScheduledReports/other'));
 }finally{await env.cleanup();}
});
