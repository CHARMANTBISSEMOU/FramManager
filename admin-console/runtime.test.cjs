'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const {startServer,adapterFromEnv}=require('./local.cjs');
const {createFirebaseAdapter,cookieName,sections}=require('./firebase-adapter.cjs');
const now=()=>1760000000000;
const token={uid:'user',auth_time:now()/1000,frammanagerGlobalAdmin:true,firebase:{sign_in_second_factor:'totp'}};
const grant={uid:'user',active:true,role:'super-admin',capabilities:['organisations','settings'],expiresAt:{toMillis:()=>now()+1000}};
function harness(){
 const opts={token,grant}, calls=[];
 const db={collection:c=>({doc:d=>({get:async()=>{calls.push([c,d]);return {data:()=>c==='frammanagerAdminGrants'?opts.grant:d==='organisations'?{functional:4,registered:0,userEmail:'no@example.invalid',active:9}:undefined};}})})};
 const auth={verifySessionCookie:async(value,revoked)=>{a.equal(value,'fixture.token');a.equal(revoked,true);if(opts.token instanceof Error)throw opts.token;return opts.token;}};
 const handle=createFirebaseAdapter({auth,db,now});
 const get=(path,headers={[ 'cookie' ]:cookieName+'=fixture.token'})=>handle(new Request('https://example.invalid/api/admin/'+path,{headers}));
 return {get,opts,calls};
}
t('Firebase privilégie MFA récent, claim global et registre sans lire les projections des non-admins',async()=>{
 for(const v of [null,{...token,frammanagerGlobalAdmin:false},{...token,firebase:{}},{...token,auth_time:token.auth_time-3601},new Error('Révoqué')]){
  const {get,opts,calls}=harness();opts.token=v;
  a.equal((await get('organisations')).status,403);a.deepEqual(calls,[]);
 }
 const {get,opts,calls}=harness();opts.grant={...grant,role:'company-admin'};
 a.equal((await get('organisations')).status,403);a.equal(calls.length,1);
 a.equal((await get('organisations',{cookie:cookieName+'=a; '+cookieName+'=b'})).status,403);
});
t('sept projections fixes; projection vide distincte de zéro; retrait d’accès immédiat',async()=>{
 const {get,opts,calls}=harness();
 a.equal(Object.keys(sections).length,7);
 a.deepEqual(await (await get('session')).json(),{capabilities:['organisations','settings']});
 a.deepEqual(await (await get('organisations')).json(),{data:{rows:[{label:'Entreprises fonctionnelles',value:4},{label:'Entreprises inscrites',value:0}]}});
 a.deepEqual(await (await get('settings')).json(),{data:{rows:[],available:false}});
 a.equal((await get('audit')).status,403);
 a.equal((await get('users')).status,403);
 a.ok(!calls.some(x=>x[1]==='users'||x[1]==='audit'));
 opts.grant=null;a.equal((await get('organisations')).status,403);
});
t('entrée HTTP réelle, verrouillée sans Firebase et sans SDK client',async()=>{
 a.equal(adapterFromEnv({}),undefined);a.throws(()=>adapterFromEnv({FRAM_ADMIN_MODE:'firebase'}),/explicitement/);
 const server=startServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url='http://127.0.0.1:'+server.address().port;
  const page=await fetch(url+'/admin/');
  a.equal(page.status,200);a.match(page.headers.get('content-security-policy'),/connect-src 'self'/);a.match(await page.text(),/Console de super-administration/);
  const js=await (await fetch(url+'/admin/admin.js')).text();
  a.doesNotMatch(js,/getFirestore|firebase-admin|firestore.googleapis/);
  a.equal((await fetch(url+'/api/admin/session')).status,403);
  a.equal((await fetch(url+'/firebase-adapter.cjs')).status,404);
  a.equal((await fetch(url+'/api/admin/session',{method:'POST'})).status,405);
 }finally{await new Promise(r=>server.close(r));}
});
