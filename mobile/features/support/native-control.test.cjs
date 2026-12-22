const {test}=require('node:test'),assert=require('node:assert/strict');
const {list,usage,dateUTC}=require('./native-control.cjs');
const {createNativeAdmin}=require('./admin-native.cjs');
const s=stringValue=>({stringValue}),i=n=>({integerValue:String(n)}),m=fields=>({mapValue:{fields}}),a=values=>({arrayValue:{values}}),b=booleanValue=>({booleanValue});
const day=86400000;
test('certification, profiles, private fields excluded and zero explicit',()=>{
 assert.deepEqual(list(null,'users'),{available:false,items:[]});
 const d={fields:{certified:b(true),asOf:i(1000),users:a([m({id:s('u'),name:s('Nom'),status:s('active'),email:s('secret'),lastSeen:i(100)})]),organisations:a([])}};
 assert.deepEqual(list(d,'users').items,[{id:'u',name:'Nom',status:'active',lastSeen:100}]);
 assert.equal(list(d,'organisations').count,0);
 assert.deepEqual(list(d,'bands'),{available:false,items:[]});
 d.fields.users=a(Array(501).fill(m({id:s('a')})));assert.throws(()=>list(d,'users'));
});
test('date range and certified coverage; zero never replaces missing',()=>{
 const range={from:day,to:day*3,step:'week'};
 const d={fields:{certified:b(true),from:i(day),to:i(day*3),days:a([m({day:i(day),eligible:i(5),active:i(0)})])}};
 assert.equal(usage(d,range).buckets[0].percent,null);
 d.fields.days.arrayValue.values.push(m({day:i(day*2),eligible:i(5),active:i(0)}));
 assert.equal(usage(d,range).buckets[0].percent,0);
 d.fields.days.arrayValue.values[0].mapValue.fields.active=i(5);
 assert.equal(usage(d,range).buckets[0].percent,50);
 assert.throws(()=>dateUTC('2026-02-31'));
 assert.equal(dateUTC('2026-01-01'),Date.parse('2026-01-01'));
});
test('native control uses only scoped document GET with verified token, missing not fabricated, logout closes',async()=>{
 const urls=[];
 const fetchImpl=async(url,req)=>{
  urls.push({url,method:req.method,auth:req.headers.Authorization});
  let data;
  if(url.includes('signInWithPassword'))data={mfaPendingCredential:'pending',mfaInfo:[{totpInfo:{},mfaEnrollmentId:'a'}]};
  else if(url.includes('mfaSignIn:finalize'))data={idToken:'signed'};
  else if(url.includes('accounts:lookup'))data={users:[{localId:'u',emailVerified:true}]};
  else if(url.includes('frammanagerAdminGrants'))data={fields:{role:s('super-admin'),capabilities:a([s('tickets'),s('control.directory')])}};
  else return {status:404,ok:false};
  return {ok:true,json:async()=>data};
 };
 const api=createNativeAdmin({projectId:'demo-frammanager',apiKey:'synthetic',fetchImpl});
 await api.begin('synthetic@example.invalid','pw');assert.equal((await api.finish('a','123456')).directory,true);
 await assert.rejects(api.controlState('bands'));
 assert.deepEqual(await api.controlState('directory'),{users:{available:false,items:[]},organisations:{available:false,items:[]}});
 assert.deepEqual(urls.at(-1),{url:'https://firestore.googleapis.com/v1/projects/demo-frammanager/databases/(default)/documents/frammanagerAdminControlProjections/directory',method:'GET',auth:'Bearer signed'});
 api.close();await assert.rejects(api.controlState('directory'));assert.ok(urls.every(x=>!x.url.includes('backupVaults')));
});
