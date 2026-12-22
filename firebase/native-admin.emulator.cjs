// Local only; Firebase emulator mocked claims exercise security rules, NOT real TOTP enrollment.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,getDoc,getDocs,query,limit,setDoc,writeBatch,serverTimestamp,Timestamp}=require('firebase/firestore');
const projectId='demo-frammanager-native-admin';
test('native support rules: owner and live MFA admin only, audited atomic reply, revoke',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Émulateur local requis');
 const env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync(__dirname+'/support-pilot.rules','utf8'),host:'127.0.0.1',port:8080}});
 try{
  const tid='a'.repeat(32),mid='b'.repeat(32),other='c'.repeat(32), col='frammanagerSupportTickets',path=col+'/'+tid,grantPath='frammanagerAdminGrants/admin';
  const claims={email_verified:true,frammanagerGlobalAdmin:true,auth_time:Math.floor(Date.now()/1000),firebase:{sign_in_second_factor:'totp'}};
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,grantPath),{uid:'admin',role:'super-admin',active:true,expiresAt:Timestamp.fromMillis(Date.now()+120000),capabilities:['tickets','tickets.reply','reviews','reviews.write','control.directory']});
   await setDoc(doc(db,'frammanagerNativeReviewProjection/settings'),{intervalHours:168,configured:true});
   await setDoc(doc(db,'frammanagerAdminControlProjections/directory'),{certified:true,asOf:1,users:[],organisations:[]});
   await setDoc(doc(db,'frammanagerAdminControlProjections/usage'),{certified:true,from:0,to:86400000,days:[]});
   await setDoc(doc(db,path),{ownerUid:'owner',subject:'Recette',status:'open',createdAt:Timestamp.now()});
   await setDoc(doc(db,path+'/messages/'+tid),{author:'user',text:'Texte fictif',createdAt:Timestamp.now()});
  });
  const admin=env.authenticatedContext('admin',claims).firestore(),owner=env.authenticatedContext('owner',{email_verified:true}).firestore(),stranger=env.authenticatedContext('stranger',{email_verified:true}).firestore();
  const weak=env.authenticatedContext('admin',{...claims,firebase:{}}).firestore();
  const stale=env.authenticatedContext('admin',{...claims,auth_time:claims.auth_time-600}).firestore();
  const noClaim=env.authenticatedContext('admin',{...claims,frammanagerGlobalAdmin:false}).firestore();
  await assertSucceeds(getDoc(doc(owner,path)));await assertFails(getDoc(doc(stranger,path)));
  for(const db of [weak,stale,noClaim])await assertFails(getDocs(query(collection(db,col),limit(40))));
  await assertSucceeds(getDoc(doc(admin,grantPath)));
  assert.equal((await assertSucceeds(getDocs(query(collection(admin,col),limit(40))))).size,1);
  await assertFails(setDoc(doc(admin,path+'/messages/'+other),{author:'support',text:'Sans audit',createdAt:serverTimestamp()}));
  const batch=writeBatch(admin);
  batch.set(doc(admin,path+'/messages/'+mid),{author:'support',text:'Réponse',createdAt:serverTimestamp()});
  batch.set(doc(admin,'frammanagerSupportAudit/'+tid+mid),{actorUid:'admin',ticketId:tid,messageId:mid,action:'reply',createdAt:serverTimestamp()});
  await assertSucceeds(batch.commit());
  assert.equal((await assertSucceeds(getDoc(doc(owner,path+'/messages/'+mid)))).data().text,'Réponse');
  await assertFails(getDoc(doc(stranger,path+'/messages/'+mid)));
  await assertFails(getDoc(doc(admin,'backupVaults/owner')));
  const projection='frammanagerNativeReviewProjection/settings',request='frammanagerNativeReviewRequests/admin';
  await assertSucceeds(getDoc(doc(admin,projection)));
  const directory='frammanagerAdminControlProjections/directory';
  await assertSucceeds(getDoc(doc(admin,directory)));
  await assertFails(getDoc(doc(admin,'frammanagerAdminControlProjections/usage')));
  await assertFails(getDocs(collection(admin,'frammanagerAdminControlProjections')));
  await assertFails(setDoc(doc(admin,directory),{certified:true,asOf:2,users:[]}));
  for(const db of [owner,stranger,weak,stale,noClaim])await assertFails(getDoc(doc(db,directory)));
  for(const db of [owner,stranger,weak,stale,noClaim])await assertFails(getDoc(doc(db,projection)));
  await assertSucceeds(setDoc(doc(admin,request),{intervalHours:24,requestedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(admin,request),{intervalHours:169,requestedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(admin,request),{intervalHours:1,cursor:0,requestedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(admin,'frammanagerNativeReviewRequests/stranger'),{intervalHours:1,requestedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(stranger,request),{intervalHours:1,requestedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(admin,projection),{intervalHours:1,configured:true}));
  await assertFails(setDoc(doc(admin,'frammanagerReviewControl/settings'),{intervalHours:1,cursor:0,revision:1}));

  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),grantPath),{active:false},{merge:true}));
  await assertFails(getDoc(doc(admin,path)));
  await assertFails(getDoc(doc(admin,directory)));
 }finally{await env.cleanup();}
});
