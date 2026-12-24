'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,getDoc,getDocs,query,orderBy,limit,setDoc,updateDoc,writeBatch,serverTimestamp,Timestamp}=require('firebase/firestore');
const projectId='demo-frammanager-admin-pair';
const rulesFile=process.env.FRAM_PAIR_SPARK_RECIPE==='1'?'support-pair-spark.rules':'support-pilot.rules';
test('Deux comptes indépendants : portée support seule, challenge frais, révocation, accès refusé aux autres',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Émulateur local requis');
 const env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync(__dirname+'/'+rulesFile,'utf8'),host:'127.0.0.1',port:8080}});
 try {
  await env.clearFirestore();
  const tid='a'.repeat(32),mid='b'.repeat(32),nonce='c'.repeat(32),epoch='e'.repeat(32),ticket='frammanagerSupportTickets/'+tid;
  const pairPath='frammanagerAdminPairs/primary',sessPath='frammanagerAdminPairSessions/primary';
  const primaryEmail='primary@example.invalid',approverEmail='approver@example.invalid';
  const now=Math.floor(Date.now()/1000);
  const primary=env.authenticatedContext('primary',{email_verified:true,email:primaryEmail,auth_time:now}).firestore();
  const approver=env.authenticatedContext('approver',{email_verified:true,email:approverEmail,auth_time:now+1}).firestore();
  const stranger=env.authenticatedContext('stranger',{email_verified:true,email:approverEmail,auth_time:now}).firestore();
  const owner=env.authenticatedContext('owner',{email_verified:true}).firestore();
  const weak=env.authenticatedContext('primary',{email_verified:false,email:primaryEmail,auth_time:now}).firestore();
  const stale=env.authenticatedContext('primary',{email_verified:true,email:primaryEmail,auth_time:now-600}).firestore();
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,pairPath),{primaryUid:'primary',approverUid:'approver',primaryEmail,approverEmail,active:true,epoch,expiresAt:Timestamp.fromMillis(Date.now()+900000)});
   await setDoc(doc(db,ticket),{ownerUid:'owner',subject:'Recette',status:'open',createdAt:Timestamp.now()});
   await setDoc(doc(db,'backupVaults/owner'),{format:1,revision:1,count:1,localFiles:2,savedAt:'mock'});
   await setDoc(doc(db,'frammanagerAdminControlProjections/directory'),{certified:true,users:[],organisations:[]});
   await setDoc(doc(db,'frammanagerNativeReviewProjection/latest'),{status:'mock'});
  });
  const request={nonce,epoch,authTime:now,stage:'pending',openedAt:serverTimestamp()};
  const inbox=db=>getDocs(query(collection(db,'frammanagerSupportTickets'),orderBy('createdAt','desc'),limit(40)));
  await assertSucceeds(getDoc(doc(primary,pairPath)));
  await assertFails(getDoc(doc(stranger,pairPath)));
  await assertFails(setDoc(doc(primary,pairPath),{}));
  await assertFails(setDoc(doc(approver,sessPath),request));
  await assertFails(setDoc(doc(weak,sessPath),request));
  await assertFails(setDoc(doc(stale,sessPath),request));
  await assertSucceeds(setDoc(doc(primary,sessPath),request));
  for(const db of [primary,approver,stranger])await assertFails(inbox(db));
  const approval={stage:'approved',approvedAt:serverTimestamp(),approverUid:'approver',approvalAuthTime:now+1};
  await assertFails(updateDoc(doc(primary,sessPath),approval));
  await assertFails(updateDoc(doc(stranger,sessPath),approval));
  await assertFails(updateDoc(doc(approver,sessPath),{...approval,nonce:'f'.repeat(32)}));
  // Ensure the actual signed second auth_time is not in the future.
  await new Promise(r=>setTimeout(r,1200));
  // If environment setup consumed > 1s, obtain a new signed test token.
  const secondTime=Math.floor(Date.now()/1000);
  const second=env.authenticatedContext('approver',{email_verified:true,email:approverEmail,auth_time:secondTime}).firestore();
  await assertSucceeds(updateDoc(doc(second,sessPath),{...approval,approvalAuthTime:secondTime}));
  const post=env.authenticatedContext('primary',{email_verified:true,email:primaryEmail,auth_time:now}).firestore();
  const received=(await assertSucceeds(getDoc(doc(post,sessPath)))).data();
  assert.equal(received.stage,'approved');
  assert.equal(received.authTime,now);
  assert.equal(received.approverUid,'approver');
  assert.equal(received.epoch,epoch);
  assert(received.openedAt.toMillis()<=received.approvedAt.toMillis());
  await assertSucceeds(getDoc(doc(post,ticket)));
  assert.equal((await assertSucceeds(inbox(post))).size,1);
  await assertFails(inbox(second));
  await assertFails(inbox(weak));
  await assertFails(inbox(stale));
  await assertFails(getDoc(doc(primary,'backupVaults/owner')));
  await assertFails(getDoc(doc(primary,'frammanagerAdminControlProjections/directory')));
  await assertFails(getDoc(doc(primary,'frammanagerNativeReviewProjection/latest')));
  await assertFails(setDoc(doc(primary,'frammanagerAdminAiRelayProjection/current'),{}));
  await assertFails(setDoc(doc(primary,sessPath),request));
  await assertFails(updateDoc(doc(second,sessPath),{...approval,approvalAuthTime:secondTime}));
  const batch=writeBatch(post);
  batch.set(doc(post,ticket+'/messages/'+mid),{author:'support',text:'Réponse paire',createdAt:serverTimestamp()});
  batch.set(doc(post,'frammanagerSupportAudit/'+tid+mid),{actorUid:'primary',ticketId:tid,messageId:mid,action:'reply',createdAt:serverTimestamp()});
  await assertSucceeds(batch.commit());
  assert.equal((await assertSucceeds(getDoc(doc(owner,ticket+'/messages/'+mid)))).data().text,'Réponse paire');
  await assertFails(updateDoc(doc(primary,ticket),{status:'resolved',resolvedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(owner,ticket),{status:'resolved',resolvedAt:serverTimestamp()}));
  const resolution=writeBatch(primary);
  resolution.update(doc(primary,ticket),{status:'resolved',resolvedAt:serverTimestamp()});
  resolution.set(doc(primary,'frammanagerSupportResolutionAudit/'+tid),{actorUid:'primary',action:'resolve',createdAt:serverTimestamp()});
  await assertSucceeds(resolution.commit());
  assert.equal((await assertSucceeds(getDoc(doc(owner,ticket)))).data().status,'resolved');
  await assertFails(updateDoc(doc(primary,ticket),{status:'open'}));
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),pairPath),{active:false}));
  await assertFails(inbox(primary));
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),pairPath),{active:true,epoch:'f'.repeat(32)}));
  await assertFails(inbox(primary));
 }finally{await env.cleanup();}
});

test('Client réel REST Auth/Firestore : double connexion, signalement, réponse et clôture',async()=>{
 const pid='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!==pid)throw Error('Émulateurs locaux requis');
 const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
 const {createNativeAdmin}=require('../mobile/features/support/admin-native.cjs');
 const {createSupportApi}=require('../mobile/features/support/support.cjs');
 const env=await initializeTestEnvironment({projectId:pid,firestore:{rules:fs.readFileSync(__dirname+'/'+rulesFile,'utf8'),host:'127.0.0.1',port:8080}});
 const key='fake-only-emulator',pwd='Test-fictif-admin-123!';
 async function verify(email){
  const auth=createFirebaseAuth({projectId:pid,apiKey:key,emulatorOrigin:A});
  const u=await auth.signUp(email,pwd);await auth.sendVerification();
  const codes=(await (await fetch(A+'/emulator/v1/projects/'+pid+'/oobCodes')).json()).oobCodes;
  const code=codes.find(c=>c.email===email&&c.requestType==='VERIFY_EMAIL').oobCode;
  const r=await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})});
  assert(r.ok);assert(await auth.recheckVerification());
  return {auth,uid:u.uid,email};
 }
 try{
  await env.clearFirestore();
  const suffix=process.env.FRAM_PAIR_SPARK_RECIPE==='1'?'-spark':'-pilot';
  const primary=await verify('real-pair-primary'+suffix+'@example.invalid'),second=await verify('real-pair-second'+suffix+'@example.invalid'),owner=await verify('real-pair-owner'+suffix+'@example.invalid');
  const path='frammanagerAdminPairs/'+primary.uid;
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),path),{primaryUid:primary.uid,approverUid:second.uid,primaryEmail:primary.email,approverEmail:second.email,active:true,epoch:'d'.repeat(32),expiresAt:Timestamp.fromMillis(Date.now()+900000)}));
  const id='0'.repeat(32),mid='1'.repeat(32);
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'frammanagerSupportTickets/'+id),{ownerUid:owner.uid,subject:'Signalement local',status:'open',createdAt:Timestamp.now()}));
  let primarySigned;
  const request=async(url,options)=>{
   const u=new URL(url);
   if(u.hostname==='identitytoolkit.googleapis.com')return fetch(A+'/'+u.hostname+u.pathname+u.search,options);
   if(u.hostname==='firestore.googleapis.com'){if(u.pathname.includes('/frammanagerAdminPairs/'))primarySigned=options.headers.Authorization;return fetch(F+u.pathname+u.search,options);}
   throw Error('Transport hors émulateur interdit.');
  };
  const api=createNativeAdmin({projectId:pid,apiKey:key,fetchImpl:request});
  assert.deepEqual(await api.beginPair(primary.email,pwd),{email:second.email});
  const base=F+'/v1/projects/'+pid+'/databases/(default)/documents';
  const directGet=(doc,auth)=>fetch(base+'/'+doc,{headers:{Authorization:auth}});
  assert.equal((await directGet('frammanagerSupportTickets/'+id,primarySigned)).status,403);
  assert.equal((await directGet('frammanagerAdminPairs/'+primary.uid,'Bearer '+await second.auth.getIdToken())).status,403);
  assert.equal((await api.finishPair(pwd)).paired,true);
  assert.equal((await directGet('frammanagerSupportTickets/'+id,primarySigned)).status,200);
  assert.equal((await directGet('backupVaults/'+owner.uid,primarySigned)).status,403);
  assert.equal((await directGet('frammanagerSupportTickets/'+id,'Bearer '+await second.auth.getIdToken())).status,403);
  assert.equal((await directGet('frammanagerAdminControlProjections/directory',primarySigned)).status,403);
  assert.equal((await api.list()).find(t=>t.id===id).subject,'Signalement local');
  await api.reply(id,mid,'Réponse privée de recette');
  assert.equal((await api.thread(id)).messages[0].text,'Réponse privée de recette');
  await api.resolve(id);assert.equal((await api.thread(id)).status,'resolved');
  // The owner can still see their own resolved ticket through distinct client creation.
  const ownToken=await owner.auth.getIdToken();
  assert.equal((await fetch(F+'/v1/projects/'+pid+'/databases/(default)/documents/frammanagerSupportTickets/'+id,{headers:{Authorization:'Bearer '+ownToken}})).status,200);
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),path),{active:false}));
  await assert.rejects(api.list(),/Accès refusé/);
 }finally{await env.cleanup();}
});
