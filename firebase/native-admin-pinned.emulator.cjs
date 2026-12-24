'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const {doc,setDoc,Timestamp}=require('firebase/firestore');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createNativeAdmin}=require('../mobile/features/support/admin-native.cjs');
const pid='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080',key='fake-only-emulator',pwd='Distinct-fictitious-123!';
test('Identités épinglées par le propriétaire : aucun document de droit, double authentification et révocation',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!==pid)throw Error('Émulateurs locaux requis');
 async function verify(email){
  const auth=createFirebaseAuth({projectId:pid,apiKey:key,emulatorOrigin:A});
  const u=await auth.signUp(email,pwd);await auth.sendVerification();
  const codes=(await (await fetch(A+'/emulator/v1/projects/'+pid+'/oobCodes')).json()).oobCodes;
  const code=codes.find(c=>c.email===email&&c.requestType==='VERIFY_EMAIL').oobCode;
  const r=await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})});
  assert(r.ok);assert(await auth.recheckVerification());
  return {auth,uid:u.uid,email};
 }
 const primary=await verify('pinned-primary@example.invalid'),second=await verify('pinned-second@example.invalid'),other=await verify('pinned-other@example.invalid');
 const template=fs.readFileSync(__dirname+'/support-pair-spark-pinned.template.rules','utf8');
 const rules=template.replace('return false && uid','return true && uid').replaceAll('__OWNER_PRIMARY_UID__',primary.uid).replaceAll('__OWNER_PRIMARY_EMAIL__',primary.email).replaceAll('__OWNER_SECOND_UID__',second.uid).replaceAll('__OWNER_SECOND_EMAIL__',second.email);
 const env=await initializeTestEnvironment({projectId:pid,firestore:{rules,host:'127.0.0.1',port:8080}});
 const id='a'.repeat(32),mid='b'.repeat(32),base=F+'/v1/projects/'+pid+'/databases/(default)/documents';
 const tokenRequest=async(url,options)=>{const u=new URL(url);if(u.hostname==='identitytoolkit.googleapis.com')return fetch(A+'/'+u.hostname+u.pathname+u.search,options);if(u.hostname==='firestore.googleapis.com')return fetch(F+u.pathname+u.search,options);throw Error('Transport extérieur interdit');};
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'frammanagerSupportTickets/'+id),{ownerUid:other.uid,subject:'Recette épinglée',status:'open',createdAt:Timestamp.now()}));
  const api=createNativeAdmin({projectId:pid,apiKey:key,fetchImpl:tokenRequest});
  const intruder=createNativeAdmin({projectId:pid,apiKey:key,fetchImpl:tokenRequest});
  await assert.rejects(intruder.beginPair(other.email,pwd));
  assert.deepEqual(await api.beginPair(primary.email,pwd),{email:null,pinned:true});
  await assert.rejects(api.finishPair(pwd,other.email));
  assert.equal((await api.finishPair(pwd,second.email)).paired,true);
  assert.equal((await api.list()).find(t=>t.id===id).subject,'Recette épinglée');
  await api.reply(id,mid,'Réponse fictive');await api.resolve(id);
  assert.equal((await api.thread(id)).status,'resolved');
  assert.equal((await fetch(base+'/frammanagerAdminPairs/'+primary.uid,{headers:{Authorization:'Bearer '+await primary.auth.getIdToken()}})).status,404);
  assert.equal((await fetch(base+'/backupVaults/'+other.uid,{headers:{Authorization:'Bearer '+await primary.auth.getIdToken()}})).status,403);
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'frammanagerAdminPairs/'+primary.uid),{active:false}));
  await assert.rejects(api.list());
 }finally{await env.cleanup();}
});

test('Session durable : accès conservé après fermeture et au-delà des 4 minutes, révocation effective',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!==pid)throw Error('Émulateurs locaux requis');
 async function verify(email){
  const auth=createFirebaseAuth({projectId:pid,apiKey:key,emulatorOrigin:A});
  const u=await auth.signUp(email,pwd);await auth.sendVerification();
  const codes=(await (await fetch(A+'/emulator/v1/projects/'+pid+'/oobCodes')).json()).oobCodes;
  const code=codes.find(c=>c.email===email&&c.requestType==='VERIFY_EMAIL').oobCode;
  const r=await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})});
  assert(r.ok);assert(await auth.recheckVerification());return {auth,uid:u.uid,email};
 }
 const primary=await verify('durable-primary@example.invalid'),second=await verify('durable-second@example.invalid'),other=await verify('durable-other@example.invalid');
 const template=fs.readFileSync(__dirname+'/support-pair-spark-pinned.template.rules','utf8');
 const rules=template.replace('return false && uid','return true && uid').replaceAll('__OWNER_PRIMARY_UID__',primary.uid).replaceAll('__OWNER_PRIMARY_EMAIL__',primary.email).replaceAll('__OWNER_SECOND_UID__',second.uid).replaceAll('__OWNER_SECOND_EMAIL__',second.email);
 const env=await initializeTestEnvironment({projectId:pid,firestore:{rules,host:'127.0.0.1',port:8080}});
 const id='c'.repeat(32),base=F+'/v1/projects/'+pid+'/databases/(default)/documents';
 const transport=async(url,opts)=>{const u=new URL(url);
  if(u.hostname==='securetoken.googleapis.com'){const r=await fetch(A+'/'+u.hostname+u.pathname+u.search,opts);const d=await r.json();if(r.ok){assert.equal(d.project_id,'12345');assert.equal(JSON.parse(Buffer.from(d.id_token.split('.')[1],'base64url')).aud,pid);d.project_id=pid;}return new Response(JSON.stringify(d),{status:r.status});}
  if(u.hostname==='identitytoolkit.googleapis.com')return fetch(A+'/'+u.hostname+u.pathname+u.search,opts);
  if(u.hostname==='firestore.googleapis.com')return fetch(F+u.pathname+u.search,opts);
  throw Error('Transport extérieur interdit');
 };
 let raw=null,clock=Date.now();const sessionStore={read:async()=>raw,write:async x=>{raw=x;},clear:async()=>{raw=null;}};
 const client=()=>createNativeAdmin({projectId:pid,apiKey:key,fetchImpl:transport,sessionStore,now:()=>clock});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'frammanagerSupportTickets/'+id),{ownerUid:other.uid,subject:'Recette durable',status:'open',createdAt:Timestamp.now()}));
  let api=client();await api.beginPair(primary.email,pwd);assert.equal((await api.finishPair(pwd,second.email)).persistent,true);assert(raw);
  const saved=JSON.parse(raw);
  const aged=Timestamp.fromMillis(Date.now()-600000);
  await env.withSecurityRulesDisabled(async ctx=>{
   const {updateDoc}=require('firebase/firestore');
   await updateDoc(doc(ctx.firestore(),'frammanagerAdminPairSessions/'+primary.uid),{openedAt:aged,approvedAt:aged});
  });
  api.close();clock+=600000;api=client();
  assert.equal((await api.restore()).persistent,true);assert.equal((await api.list())[0].subject,'Recette durable');
  assert.equal(await api.sparkSettings(),168);assert.equal(await api.sparkInterval(72),72);
  const {createDiagnosticsTransport}=require('../mobile/features/cloudBackup/diagnostics-transport.cjs');
  const diag=createDiagnosticsTransport({projectId:pid,auth:other.auth,emulatorOrigin:F});
  await diag.setConsent(other.uid,other.auth.getSessionVersion(),true);
  await diag.send(other.uid,other.auth.getSessionVersion(),{id:'f'.repeat(32),event:'sync-conflict'});
  const report=await api.sparkReview(72);assert.equal(report.events,1);assert.equal(report.enabled,1);assert.equal(report.groups[0].code,'sync-conflict');
  const {createActivityReporting}=require('../mobile/features/cloudBackup/admin-activity.cjs');
  const telemetry=createActivityReporting({auth:other.auth,projectId:pid,fetchImpl:transport});
  const state={session:'local-example',localProfile:{name:'Utilisateur fictif'},organisations:[{owner:'local-example',farms:[{bands:[{}, {archived:true}]}]}]};
  await telemetry.setEnabled(true,state);
  const today=Math.floor(Date.now()/86400000)*86400000;
  const stats=await api.sparkDashboard(today,today+86400000,'day');
  assert.equal(stats.rows.length,1);assert.equal(stats.totals.companies,1);assert.equal(stats.totals.bands,2);assert.equal(stats.buckets[0].count,1);
  await telemetry.setEnabled(false,state);
  assert.equal((await api.sparkDashboard(today,today+86400000,'day')).rows.length,0);
  const denied=await fetch(base+':runQuery',{method:'POST',headers:{Authorization:'Bearer '+await other.auth.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:{from:[{collectionId:'frammanagerSyncDiagnosticConsent'}],limit:100}})});assert.equal(denied.status,403);
  // An ordinary account has no rights, and even a paired admin cannot read another backup.
  assert.equal((await fetch(base+'/backupVaults/'+other.uid,{headers:{Authorization:'Bearer '+await primary.auth.getIdToken()}})).status,403);
  await api.signOut();assert.equal(raw,null);
  // Server-side revocation forbids a refresh even if a prior credential is copied back.
  raw=JSON.stringify(saved);assert.equal(await client().restore(),null);assert.equal(raw,null);
 }finally{await env.cleanup();}
});
