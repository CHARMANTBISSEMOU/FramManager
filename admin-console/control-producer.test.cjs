'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {config,produce,stableDirectory,firestoreStore}=require('./control-producer.cjs');
const day=86400000,now=()=>10*day;
const uid='owner', grant={uid,role:'super-admin',active:true,expiresAt:{toMillis:()=>now()+day},capabilities:['control.directory','control.bands','control.usage']};
const settings={projectId:'demo-frammanager',uid,publish:false};
function fixture(){
 const calls=[],docs={organisations:{certified:true,asOf:now()-100,organisations:[{id:'org',name:'Ferme',archived:false,profit:123}]},bands:null,usage:null};
 const store={grant:async()=>grant,source:async path=>{calls.push(path);return docs[path]},publish:async()=>{calls.push('publish')}};
 const auth={getUser:async()=>({uid,disabled:false,emailVerified:true,customClaims:{frammanagerGlobalAdmin:true}}),listUsers:async()=>({users:[{uid:'u',disabled:false,displayName:'Public',email:'secret@example.invalid',metadata:{lastSignInTime:'2026-01-01'}}]})};
 return {calls,docs,store,auth};
}
test('config default off, explicit allowlist and operator',()=>{
 assert.equal(config({}),null);
 assert.throws(()=>config({FRAM_CONTROL_PRODUCER:'on',FRAM_ADMIN_FIREBASE_PROJECT_ID:'unrelated',FRAM_CONTROL_PRODUCER_OPERATOR_UID:uid}));
 assert.deepEqual(config({FRAM_CONTROL_PRODUCER:'on',FRAM_ADMIN_FIREBASE_PROJECT_ID:'demo-frammanager',FRAM_CONTROL_PRODUCER_OPERATOR_UID:uid}),settings);
 assert.throws(()=>config({FRAM_CONTROL_PRODUCER:'on',FRAM_ADMIN_FIREBASE_PROJECT_ID:'isolated-test',FRAM_CONTROL_APPROVED_PROJECT_ID:'wrong-project',FRAM_CONTROL_PRODUCER_OPERATOR_UID:uid}));
 assert.equal(config({FRAM_CONTROL_PRODUCER:'on',FRAM_ADMIN_FIREBASE_PROJECT_ID:'isolated-test',FRAM_CONTROL_APPROVED_PROJECT_ID:'isolated-test',FRAM_CONTROL_PRODUCER_OPERATOR_UID:uid}).approvedProjectId,'isolated-test');
});
test('reads only authoritative scoped sources, strips private fields and never infers activity',async()=>{
 const f=fixture(),res=await produce({...f,settings,now});
 assert.deepEqual(res.directory.users,[{id:'u',name:'Public',status:'active'}]);
 assert.deepEqual(res.directory.organisations,[{id:'org',name:'Ferme',archived:false}]);
 assert.deepEqual(res.bands,{certified:false});assert.deepEqual(res.usage,{certified:false});
 assert.deepEqual(f.calls,['organisations','bands','usage']);
});
test('pagination bounded, unstable double pass never certified as zero',async()=>{
 let step=0;
 const auth={listUsers:async()=>({users:[{uid:'u',disabled:++step%2===0}]})};
 await assert.rejects(stableDirectory(auth),/modifié/);
 const f=fixture();f.auth.listUsers=auth.listUsers;
 const res=await produce({...f,settings,now});assert.equal(res.directory.certified,true);assert.equal('users' in res.directory,false);
 let n=0;
 await assert.rejects(stableDirectory({listUsers:async()=>({users:Array.from({length:100},(_,i)=>({uid:'u'+(n+i),disabled:false})),pageToken:String(n+=100)})}),/non certifiable/);
});
test('scope denial before data access; complete days only and no stale projection',async()=>{
 const f=fixture();f.store.grant=async()=>({...grant,capabilities:['control.usage']});
 const days=[{day:day,eligible:3,active:0,raw:'secret'},{day:day*2,eligible:3,active:2}];
 f.docs.usage={certified:true,asOf:now(),from:day,to:day*3,days};
 let r=await produce({...f,settings,now});assert.deepEqual(Object.keys(r),['usage']);assert.equal(r.usage.days[0].active,0);assert.equal('raw' in r.usage.days[0],false);
 f.docs.usage.days.pop();r=await produce({...f,settings,now});assert.deepEqual(r.usage,{certified:false});
 f.auth.getUser=async()=>({uid,disabled:false,emailVerified:true,customClaims:{}});await assert.rejects(produce({...f,settings,now}),/non habilité/);
});
test('fixed Firestore paths only and transactional grant check before writes',async()=>{
 const touched=[];
 const db={collection:c=>({doc:id=>({path:c+'/'+id,get:async()=>{touched.push(c+'/'+id);return {data:()=>grant}}})}),runTransaction:async f=>f({get:async d=>{touched.push(d.path);return {data:()=>grant}},set:(d,v)=>touched.push(d.path)})};
 const s=firestoreStore(db);await s.grant(uid);await s.source('bands');await assert.rejects(s.source('backupVaults'));
 await s.publish(uid,{bands:{certified:false}},now());assert.deepEqual(touched,['frammanagerAdminGrants/owner','frammanagerAdminControlSources/bands','frammanagerAdminGrants/owner','frammanagerAdminControlProjections/bands']);
 await assert.rejects(s.publish(uid,{anything:{}},now()),/révoqué/);
});
