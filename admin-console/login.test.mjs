import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {existsSync,readFileSync} from 'node:fs';
import {startServer,loginConfigFromEnv} from './local.cjs';
import {createFirebaseAdapter} from './firebase-adapter.cjs';
import {createLoginFlow} from './login/flow.mjs';

const origin='https://admin.example.invalid';
const cfg={FRAM_ADMIN_WEB_LOGIN:'totp',FRAM_ADMIN_MODE:'firebase',FRAM_ADMIN_SESSION_ORIGIN:origin,
 FRAM_ADMIN_FIREBASE_PROJECT_ID:'demo-fram-admin',FRAM_ADMIN_WEB_FIREBASE_APP_ID:'1:123456789:web:fa1',
 FRAM_ADMIN_WEB_FIREBASE_API_KEY:'AIza'+'0'.repeat(35)};
const publicConfig=()=>loginConfigFromEnv(cfg,{bundleExists:()=>true});
const now=1760000000000;
const admin={uid:'fixture',auth_time:now/1000,exp:now/1000+900,frammanagerGlobalAdmin:true,firebase:{sign_in_second_factor:'totp'}};
const fakeId='fixture.id.token', fakeCookie='fixture.session.cookie';
const challenge=Object.assign(new Error(),{code:'auth/multi-factor-auth-required'});
const fakeSDK=({direct=false,hint='totp',factor='totp',hold,code='123456'}={})=>{
 const memory={};let log=[];
 return {log,inMemoryPersistence:memory,
  initializeAuth:(_app,options)=>{assert.equal(options.persistence,memory);assert.equal(Object.keys(options).length,1);return {};},
  signInWithEmailAndPassword:async(_auth,email,password)=>{
   assert.equal(email,'admin@example.invalid');assert.equal(password,'fictional password');
   log.push('password');
   if(hold)await hold();
   if(!direct)throw challenge;
  },
  getMultiFactorResolver:(_auth,e)=>{assert.equal(e,challenge);return {
   hints:[{uid:'non-totp',factorId:'phone'},{uid:'mine',factorId:hint,displayName:'Clé locale'}],
   resolveSignIn:async assertion=>{assert.equal(assertion.uid,'mine');log.push('mfa');if(assertion.code!==code)throw Error();return {user:{uid:admin.uid}};},
  };},
  TotpMultiFactorGenerator:{FACTOR_ID:'totp',assertionForSignIn:(uid,code)=>({uid,code})},
  getIdTokenResult:async()=>({token:fakeId,claims:{firebase:{sign_in_second_factor:factor}}}),
  signOut:async()=>{log.push('signout');},
 };
};
const begin=flow=>flow.begin('admin@example.invalid','fictional password');
test('le mot de passe seul, les facteurs non-TOTP et les échecs n’ouvrent aucune session admin',async()=>{
 for(const opts of [{direct:true},{hint:'phone'},{factor:'phone'},{}]){
  const sdk=fakeSDK(opts), flow=createLoginFlow({sdk,auth:{},exchange:()=>assert.fail('No exchange')});
  const state=await begin(flow);
  if(state.kind==='totp'){
   assert.deepEqual(state.factors,[{index:0,label:'Clé locale'}]);
   assert.equal((await flow.finish(1,'123456')).kind,'failure');
   assert.equal((await flow.finish(0,opts.factor?'123456':'111111')).kind,'failure');
   assert.equal((await flow.finish(0,'123456')).kind,'failure');
  }else assert.equal(state.kind,'failure');
 }
 let unblock;
 const sdk=fakeSDK({hold:()=>new Promise(r=>{unblock=r;})});
 const flow=createLoginFlow({sdk,auth:{},exchange:()=>assert.fail('Canceled exchange')});
 const inflight=begin(flow);flow.cancel();unblock();
 assert.equal((await inflight).kind,'failure');
});
test('configuration web explicite, minimale et verrouillée sans bundle',async()=>{
 assert.equal(loginConfigFromEnv({}),undefined);
 assert.equal(loginConfigFromEnv({...cfg,FRAM_ADMIN_WEB_LOGIN:'off'}),undefined);
 for(const overrides of [{FRAM_ADMIN_MODE:'locked'},{FRAM_ADMIN_SESSION_ORIGIN:origin+'/'},{FRAM_ADMIN_SESSION_ORIGIN:'http://localhost'},{FRAM_ADMIN_WEB_FIREBASE_APP_ID:'1:1:android:ab'},{FRAM_ADMIN_WEB_FIREBASE_API_KEY:''}]){
  assert.throws(()=>loginConfigFromEnv({...cfg,...overrides},{bundleExists:()=>true}));
 }
 assert.throws(()=>loginConfigFromEnv(cfg,{bundleExists:()=>false}),/Compilez/);
 assert.deepEqual(Object.keys(publicConfig()),['projectId','apiKey','appId','authDomain']);
 const server=startServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const page=await fetch(base+'/');
  assert.doesNotMatch(await page.text(),/src="\/admin-login.bundle.js"/);
  for(const path of ['/api/admin/login-config','/admin-login.bundle.js'])assert.equal((await fetch(base+path)).status,404);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
class Element {
 constructor(){this.hidden=true;this.children=[];this.handlers={};this.value='';this.textContent='';}
 append(...items){this.children.push(...items);if(this.children[0]?.value&&!this.value)this.value=this.children[0].value;}
 replaceChildren(){this.children=[];this.value='';}
 get childElementCount(){return this.children.length;}
 addEventListener(name,fn){this.handlers[name]=fn;}
 focus(){}
 fire(type){this.handlers[type]?.({preventDefault(){}});}
}
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Écran attendu non atteint.');}
test('page web réelle + SDK simulé : mot de passe, facteur TOTP, échange et contrôle du rôle',async()=>{
 const sdk=fakeSDK();let tokenChecks=0,grantEnabled=false,jar='';
 const auth={verifySessionCookie:async key=>{assert.equal(key,fakeCookie);return admin;},
  verifyIdToken:async token=>{assert.equal(token,fakeId);assert.equal(sdk.log.at(-1),'signout');tokenChecks++;return admin;},
  createSessionCookie:async()=>fakeCookie};
 const db={collection:c=>({doc:d=>({get:async()=>({data:()=>c==='frammanagerAdminGrants'?
 (grantEnabled?{uid:d,role:'super-admin',active:true,capabilities:['activity'],expiresAt:{toMillis:()=>now+800000}}:null):{active24h:9}})})})};
 const api=createFirebaseAdapter({auth,db,sessionOrigin:origin,now:()=>now});
 const server=startServer({adminApi:api,adminLogin:publicConfig()});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const page=await fetch(base+'/');
  const html=await page.text(), csp=page.headers.get('content-security-policy');
  assert.match(html,/src="\/admin-login.bundle.js"/);
  assert.match(csp,/script-src 'self';/);
  assert.match(csp,/connect-src 'self' https:\/\/identitytoolkit.googleapis.com https:\/\/securetoken.googleapis.com;/);
  if(existsSync(new URL('./public/admin-login.bundle.js',import.meta.url))){
   const built=await fetch(base+'/admin-login.bundle.js');
   assert.equal(built.status,200);assert.ok((await built.text()).length>100000);
  }
  const ids=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  ids['admin-credentials'].hidden=false;
  const handlers={};
  const document={hidden:false,documentElement:{dataset:{}},getElementById:id=>ids[id],createElement:()=>new Element(),
   addEventListener:(type,fn)=>{(handlers[type]??=[]).push(fn);},dispatchEvent:e=>{for(const fn of handlers[e.type]??[])fn(e);}};
  const clientFetch=async(path,opts)=>{
   assert.equal(opts.body,undefined);
   const res=await fetch(base+path,{...opts,headers:{...opts.headers,origin,...(jar?{cookie:jar}:{})}});
   const cookie=res.headers.get('set-cookie');if(cookie)jar=cookie.split(';')[0];
   return res;
  };
  const main=await (await fetch(base+'/admin.js')).text();
  const login=readFileSync(new URL('./login/browser.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
  const ctx=vm.createContext({document,window:{addEventListener(){}},Event,fetch:clientFetch,performance,
   setTimeout:()=>1,clearTimeout(){},createLoginFlow,authSdk:sdk,initializeApp:conf=>{assert.equal(conf.projectId,'demo-fram-admin');return{};}});
  vm.runInContext(main,ctx);
  vm.runInContext('{\n'+login+'\n}',ctx);
  async function attempt(){
   await until(()=>!ids['admin-login'].hidden&&!ids['admin-credentials'].hidden);
   ids['admin-email'].value='admin@example.invalid';ids['admin-password'].value='fictional password';
   ids['admin-credentials'].fire('submit');assert.equal(ids['admin-password'].value,'');
   await until(()=>!ids['admin-totp'].hidden);
   ids['admin-code'].value='123456';ids['admin-totp'].fire('submit');assert.equal(ids['admin-code'].value,'');
  }
  await attempt();await until(()=>/pas d’habilitation/.test(ids['admin-login-status'].textContent));
  assert.equal(jar,'');assert.equal(ids.areas.hidden,true);
  grantEnabled=true;
  await attempt();await until(()=>!ids.areas.hidden);
  assert.equal(ids['admin-login'].hidden,true);assert.equal(tokenChecks,2);
  ids.areas.children[0].fire('click');await until(()=>!ids.details.hidden);
  assert.equal(ids.rows.children[1].textContent,'9');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
