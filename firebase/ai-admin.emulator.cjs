'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const adminRequire=require('node:module').createRequire(require('node:path').resolve(__dirname,'../admin-console/package.json'));
const {initializeApp,deleteApp}=adminRequire('firebase-admin/app');
const {getFirestore}=adminRequire('firebase-admin/firestore');
const {createAiStore}=require('../admin-console/ai-store.cjs');
const {createAiKeys}=require('../admin-console/ai-keys.cjs');
const projectId='demo-frammanager';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Firestore de test local requis.');
const app=initializeApp({projectId},'ai-emulator');
const db=getFirestore(app);
after(async()=>{await db.terminate();await deleteApp(app);});
test('règles et Firestore réel sur émulateur : état privé, quota partagé, aucune valeur en base',async()=>{
 const uid='faux-operateur',id='d'.repeat(32),mock='test-only-value-beta0001';
 let now=Date.now();
 const store=createAiStore(db,{now:()=>now}), vault=new Map();
 const keys=createAiKeys({store,now:()=>now,newId:()=>id,vault:{put:(i,v)=>vault.set(i,v),read:i=>vault.get(i),remove:i=>vault.delete(i)},
  transport:{list:async()=>[{id:'grok-4.7'}]}});
 const grant=db.collection('frammanagerAdminGrants').doc(uid);
 const input={provider:'grok',label:'Recette',apiKey:mock};
 await assert.rejects(keys.add(input,uid),e=>e.status===403);
 await grant.set({uid,active:true,role:'super-admin',capabilities:['ai.keys','ai.keys.write'],expiresAt:new Date(now+86400000)});
 const created=await keys.add(input,uid);assert.equal(created.key.active,false);
 assert.equal((await keys.test(id,uid)).models[0].id,'grok-4.7');
 await keys.selectModel(id,'grok-4.7',uid);await keys.activate(id,true,uid);
 const signature=await Promise.all([store.reserveInference(id,{dailyLimit:2,windowEnd:now-2000}),store.reserveInference(id,{dailyLimit:2,windowEnd:now-2000})]);
 assert.equal(signature.filter(Boolean).length,1);
 now+=16*60000;
 assert.equal(await store.reserveInference(id,{dailyLimit:2,windowEnd:now-2000}),true);
 now+=16*60000;
 assert.equal(await store.reserveInference(id,{dailyLimit:2,windowEnd:now-2000}),false);
 const audit=await db.collection('frammanagerAiAudit').get();
 assert(audit.size>=5);
 assert(!JSON.stringify((await store.get(id))).includes(mock));
 assert(!JSON.stringify(audit.docs.map(x=>x.data())).includes(mock));
 const path='http://127.0.0.1:8080/v1/projects/'+projectId+'/databases/(default)/documents/frammanagerAiKeyMetadata/'+id;
 assert.equal((await fetch(path)).status,403);
 await grant.update({active:false});
 await assert.rejects(keys.activate(id,false,uid),e=>e.status===403);
 await grant.update({active:true});
 await keys.remove(id,uid);assert.equal(await store.get(id),undefined);assert.equal(vault.has(id),false);
});

test('coffre chiffré réel et affectation transactionnelle : règles clients fermées',async()=>{
 const {createEncryptedVault,COLLECTION}=require('../admin-console/ai-encrypted-vault.cjs');
 const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
 const {doc,getDoc,setDoc}=require('firebase/firestore');
 const uid='faux-super-admin-vault',id='e'.repeat(32),sample='test-only-fake-credential-7843';
 const now=Date.now(),grant=db.collection('frammanagerAdminGrants').doc(uid);
 const testEnv=await initializeTestEnvironment({projectId,firestore:{rules:require('node:fs').readFileSync(__dirname+'/support-pilot.rules','utf8'),host:'127.0.0.1',port:8080}});
 try{
  await grant.set({uid,active:true,role:'super-admin',capabilities:['tickets','ai.keys','ai.keys.write'],expiresAt:new Date(now+3600000)});
  const vault=createEncryptedVault({db,projectId,masterKey:Buffer.alloc(32,5).toString('base64')});
  const store=createAiStore(db,{now:()=>now}),keys=createAiKeys({store,vault,now:()=>now,newId:()=>id,transport:{list:async()=>[{id:'fixture-text'}]}});
  await keys.add({provider:'gemini',label:'Recette chiffrée',apiKey:sample},uid);
  await assert.rejects(keys.assignPurpose(id,'incidents',uid),e=>e.status===409);
  await keys.test(id,uid);await keys.selectModel(id,'fixture-text',uid);await keys.activate(id,true,uid);
  await keys.assignPurpose(id,'incidents',uid);await keys.assignPurpose(id,'avicole',uid);
  assert.equal(await keys.purpose('incidents'),id);assert.equal(await keys.purpose('avicole'),id);
  const row=(await db.collection(COLLECTION).doc(id).get()).data();assert(!JSON.stringify(row).includes(sample));assert.equal(await vault.read(id),sample);
  const client=testEnv.authenticatedContext(uid,{email_verified:true,frammanagerGlobalAdmin:true,auth_time:Math.floor(now/1000),firebase:{sign_in_second_factor:'totp'}}).firestore();
  for(const path of [COLLECTION+'/'+id,'frammanagerAiKeyMetadata/'+id,'frammanagerAiControl/purposes']){
   await assertFails(getDoc(doc(client,path)));await assertFails(setDoc(doc(client,path),{test:true},{merge:true}));
  }
  await keys.remove(id,uid);assert.equal(await keys.purpose('incidents'),null);assert.equal(await keys.purpose('avicole'),null);await assert.rejects(vault.read(id));
 }finally{await testEnv.cleanup();}
});
