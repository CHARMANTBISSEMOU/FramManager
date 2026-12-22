'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,collectionGroup,query,limit,getDocs,writeBatch,serverTimestamp,Timestamp}=require('firebase/firestore');
test('consentement distant et rate-limit, événements immuables et admin MFA limité',async()=>{
 const rules=fs.readFileSync(__dirname+'/support-pilot.rules','utf8');
 const env=await initializeTestEnvironment({projectId:'demo-sync-diagnostics',firestore:{rules}});
 try{
  const owner=env.authenticatedContext('sender',{email_verified:true}).firestore(),other=env.authenticatedContext('other',{email_verified:true}).firestore();
  const consent='frammanagerSyncDiagnosticConsent/sender',rate='frammanagerSyncDiagnosticRate/sender',id='a'.repeat(32),path='frammanagerSyncDiagnosticOwners/sender/syncDiagnosticEvents/'+id;
  const fields={event:'sync-verification-failed',surface:'mobile',release:'unknown',createdAt:serverTimestamp()};
  const send=(db,eventId=id,extra={})=>{
   const b=writeBatch(db);b.set(doc(db,rate),{eventId,sentAt:serverTimestamp()});
   b.set(doc(db,'frammanagerSyncDiagnosticOwners/sender/syncDiagnosticEvents/'+eventId),{...fields,...extra});return b.commit();
  };
  await assertFails(send(owner));
  await assertSucceeds(setDoc(doc(owner,consent),{enabled:true,updatedAt:serverTimestamp()}));
  await assertFails(send(other));
  await assertFails(send(owner,id,{raw:'private'}));
  await assertSucceeds(send(owner));
  await assertFails(send(owner,'b'.repeat(32)));
  await assertFails(setDoc(doc(owner,path),fields));
  await assertSucceeds(getDoc(doc(owner,path)));
  await assertFails(getDoc(doc(other,path)));
  await assertFails(getDocs(query(collectionGroup(other,'syncDiagnosticEvents'),limit(100))));
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'frammanagerAdminGrants/admin'),{uid:'admin',role:'super-admin',active:true,capabilities:['diagnostics'],expiresAt:Timestamp.fromMillis(Date.now()+300000)}));
  const claims={email_verified:true,frammanagerGlobalAdmin:true,auth_time:Math.floor(Date.now()/1000),firebase:{sign_in_second_factor:'totp'}};
  const admin=env.authenticatedContext('admin',claims).firestore(),stale=env.authenticatedContext('admin',{...claims,auth_time:claims.auth_time-600}).firestore();
  assert.equal((await assertSucceeds(getDocs(query(collectionGroup(admin,'syncDiagnosticEvents'),limit(100))))).size,1);
  await assertFails(getDocs(query(collectionGroup(stale,'syncDiagnosticEvents'),limit(100))));
  await assertFails(getDocs(collectionGroup(admin,'syncDiagnosticEvents')));
  await assertSucceeds(setDoc(doc(owner,consent),{enabled:false,updatedAt:serverTimestamp()}));
  await assertFails(send(owner,'c'.repeat(32)));
 }finally{await env.cleanup();}
});
