'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc}=require('firebase/firestore');
const adminRequire=require('node:module').createRequire(require('node:path').resolve(__dirname,'../admin-console/package.json'));
const {initializeApp,deleteApp}=adminRequire('firebase-admin/app');
const {getFirestore}=adminRequire('firebase-admin/firestore');
const {getAuth}=adminRequire('firebase-admin/auth');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createRemoteLinks}=require('../mobile/features/moduleLinks/remote.cjs');
const {createModuleLinkRuntime}=require('../admin-console/module-link-runtime.cjs');
const {startServer}=require('../admin-console/local.cjs');
const {requestPath,queue}=require('./module-link-server.cjs');
test('liaisons Magasin et Pharmacie, deux identités isolées, transactions Firestore réelles',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!=='demo-frammanager'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Émulateur local de test obligatoire.');
 const projectId='demo-frammanager',env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync(__dirname+'/support-pilot.rules','utf8'),host:'127.0.0.1',port:8080}});
 const app=initializeApp({projectId},'module-link-recipe'),db=getFirestore(app);
 const auth=getAuth(app),tokens=new Map(),clients=new Map();
 const runtime=createModuleLinkRuntime({db,env:{FRAM_WORKSPACE_LINKS:'on'},auth});
 const server=startServer({moduleLinkApi:runtime});
 try{
  await env.clearFirestore();
  for(const uid of ['alice','bob','outside']){
   const email=uid+'-module-test@example.invalid',password='Fictif-link-4627!';
   await auth.createUser({uid,email,emailVerified:true,password});
   const client=createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:'http://127.0.0.1:9099'});
   const session=await client.signIn(email,password);a.equal(session.uid,uid);
   tokens.set(uid,await client.getIdToken());clients.set(uid,client);
  }
  await Promise.all(Object.entries({
   'feedStores/store':{ownerUid:'alice',active:true,name:'Magasin fictif'},
   'organisations/source':{ownerUid:'alice',active:true,stockModules:{vet:true},name:'Entreprise source'},
   'users/alice/myOrganisations/source':{active:true},
   'organisations/source/members/alice':{active:true},
   'organisations/source/farms/f':{active:true},
   'organisations/source/farms/f/access/alice':{active:true},
   'organisations/target':{ownerUid:'bob',active:true,stockModules:{vet:true}},
   'organisations/target/members/bob':{active:true},
   'publicOrganisations/target':{published:true,name:'Entreprise destination'},
  }).map(([p,d])=>db.doc(p).set(d)));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const root='http://127.0.0.1:'+server.address().port;
  const remote=uid=>createRemoteLinks({origin:'https://recipe.example.invalid',auth:clients.get(uid),fetchImpl:(url,opt)=>fetch(root+new URL(url).pathname,opt)});
  const alice=remote('alice'),bob=remote('bob'),outside=remote('outside');
  a.deepEqual((await alice.destinations()).map(o=>o.id).sort(),['source','target']);
  a.deepEqual((await alice.farms('source')).map(f=>f.id),['f']);
  await a.rejects(outside.farms('source'),/non autorisée/);
  async function call(uid,p,body,key){
   const res=await fetch(root+p,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+(tokens.get(uid)??'invalid'),...(body?{'Content-Type':'application/json','Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
   return [res.status,await res.json()];
  }
  for(const [kind,source] of [['feed',{storeId:'store'}],['vet',{orgId:'source',farmId:'f'}]]){
   const body={kind,source,target:{orgId:'target'}},p='/v1/module-link-requests',key='create-'+kind;
   a.equal((await call('outside',p,body,key))[0],404);
   const [x,y]=await Promise.all([call('alice',p,body,key),call('alice',p,body,key)]);
   a.deepEqual(x,y);a.equal(x[0],200);
   const r=x[1].requestId,path='/v1/organisations/target/module-link-requests/'+r;
   a.equal((await call('bob',path))[1].status,'pending');
   const incoming=(await bob.list()).find(x=>x.id===r);
   a.equal(incoming.direction,'incoming');a.equal(incoming.senderUid,undefined);a.equal(incoming.targetLabel,'Entreprise destination');
   a.equal((await call('alice',p))[1].requests.find(x=>x.id===r).direction,'outgoing');
   a.deepEqual(await outside.list(),[]);
   a.equal((await alice.create(body,key)).requestId,r);
   a.equal((await call('outside',path))[0],404);
   a.equal((await call('alice',path+'/accepted',{},'bad-'+kind))[0],404);
   const direct=env.authenticatedContext('bob',{email_verified:true}).firestore();
   await assertFails(getDoc(doc(direct,requestPath('target',r))));
   await assertFails(getDoc(doc(direct,'workspaceModuleLinksByUser/bob/requests/'+r)));
   await assertFails(setDoc(doc(direct,requestPath('target',r)),{status:'accepted'},{merge:true}));
   const receipt=await bob.decide('target',r,'accepted','accept-'+kind);
   const decision=await call('bob',path+'/accepted',{},'accept-'+kind);
   a.deepEqual(receipt,decision[1]);
   a.equal(decision[0],200);a.equal(decision[1].status,'accepted');
   a.equal((await call('alice',path))[1].status,'accepted');
   a.equal((await call('alice',p))[1].requests.find(x=>x.id===r).status,'accepted');
   a.deepEqual(await call('bob',path+'/accepted',{},'accept-'+kind),decision);
  }
  a.equal((await db.collection('users/bob/alerts').get()).size,2);
  a.equal((await db.collection(queue).get()).size,2);
  a.equal((await db.collection('organisations/target/farms').get()).size,0);
  a.equal((await db.doc('organisations/source/members/bob').get()).exists,false);
  await db.doc('organisations/target').update({active:false});
  const row=(await db.collection('organisations/target/moduleLinkRequests').get()).docs[0];
  a.equal((await call('bob','/v1/organisations/target/module-link-requests/'+row.id))[0],404);
  a.deepEqual((await call('bob','/v1/module-link-requests'))[1],{requests:[]});
 }finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await db.terminate();await deleteApp(app);await env.cleanup();}
});
