'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const {startServer,adapterFromEnv}=require('./local.cjs');
const {createFirebaseAdapter,cookieName,sections}=require('./firebase-adapter.cjs');
const now=()=>1760000000000;
const token={uid:'user',auth_time:now()/1000,exp:now()/1000+900,frammanagerGlobalAdmin:true,firebase:{sign_in_second_factor:'totp'}};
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
 for(const v of [null,{...token,frammanagerGlobalAdmin:false},{...token,firebase:{}},{...token,auth_time:token.auth_time-3601},{...token,exp:now()/1000},{...token,exp:null},new Error('Révoqué')]){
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
 a.deepEqual(await (await get('session')).json(),{capabilities:['organisations','settings'],validForMs:1000});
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

function issuer(){
 const opts={identity:token,grant:{...grant,expiresAt:{toMillis:()=>now()+3600000}},cookie:'new.session.fixture'};
 const calls=[];
 const origin='https://admin.example.invalid';
 const auth={
  verifyIdToken:async(...args)=>{calls.push(['token',...args]);if(opts.identity instanceof Error)throw opts.identity;return opts.identity;},
  verifySessionCookie:async(...args)=>{calls.push(['session',...args]);return token;},
  createSessionCookie:async(...args)=>{calls.push(['cookie',...args]);return opts.cookie;},
 };
 const db={collection:c=>({doc:d=>({get:async()=>{calls.push([c,d]);return {data:()=>opts.grant};}})})};
 const api=createFirebaseAdapter({auth,db,now,sessionOrigin:origin});
 const post=(headers={})=>api(new Request(origin+'/api/admin/session',{method:'POST',headers:{origin,authorization:'Bearer id.token.fixture',...headers}}));
 return {api,post,opts,calls,origin,auth,db};
}
t('échange : origine HTTPS exacte avant toute vérification ; méthodes, jetons et comptes invalides refusés',async()=>{
 const {post,opts,calls,auth,db,origin}=issuer();
 for(const wrong of ['http://admin.example.invalid','https://evil.example.invalid',origin+'/',origin+':443',origin+'.evil.invalid','null','']){
  a.equal((await post({origin:wrong})).status,403);
 }
 a.equal((await post({authorization:'Basic id.token.fixture'})).status,403);
 a.deepEqual(calls,[]);
 a.throws(()=>createFirebaseAdapter({auth,db,sessionOrigin:'http://admin.example.invalid'}),/HTTPS/);
 for(const bad of [new Error('Révoqué'),null,{...token,firebase:{}},{...token,frammanagerGlobalAdmin:false},{...token,auth_time:token.auth_time-301},{...token,auth_time:token.auth_time+1},{...token,auth_time:String(token.auth_time)}]){
  opts.identity=bad;a.equal((await post()).status,403);
 }
 a.ok(calls.every(x=>x[0]==='token'&&x[2]===true));
});
t('échange : registre actif, UID exact, rôle global et capacité nécessaire avant création',async()=>{
 const {post,opts,calls}=issuer();
 const ok=opts.grant;
 for(const bad of [null,{...ok,uid:'autre'},{...ok,active:false},{...ok,role:'company-admin'},{...ok,capabilities:['non-permise']},{...ok,expiresAt:{toMillis:()=>now()+2000}}]){
  opts.grant=bad;const r=await post();a.equal(r.status,403);a.equal(r.headers.get('set-cookie'),null);
 }
 a.ok(!calls.some(x=>x[0]==='cookie'));
 opts.grant=ok;opts.cookie='bad; fake=1';a.equal((await post()).status,503);
});
t('entrée HTTP de l’échange : cookie protégé, sans identité exposée et registre revérifié',async()=>{
 const {api,origin,opts,calls}=issuer();
 const server=startServer({adminApi:api});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url='http://127.0.0.1:'+server.address().port+'/api/admin/session';
  const post=await fetch(url,{method:'POST',headers:{origin,authorization:'Bearer id.token.fixture'}});
  a.equal(post.status,204);a.equal(await post.text(),'');
  a.equal(post.headers.get('cache-control'),'no-store');
  a.equal(post.headers.get('access-control-allow-origin'),null);
  a.equal(post.headers.get('set-cookie'),cookieName+'=new.session.fixture; Max-Age=900; Path=/; HttpOnly; Secure; SameSite=Strict');
  a.deepEqual(calls.slice(0,3),[['token','id.token.fixture',true],['frammanagerAdminGrants','user'],['cookie','id.token.fixture',{expiresIn:900000}]]);
  const browserCookie={cookie:cookieName+'=new.session.fixture'};
  a.equal((await fetch(url,{headers:browserCookie})).status,200);
  opts.grant=null;
  a.equal((await fetch(url,{headers:browserCookie})).status,403);
 }finally{await new Promise(r=>server.close(r));}
});

t('déconnexion : POST même origine, expire le cookie sans changer Firebase',async()=>{
 const {api,origin,calls}=issuer();
 const make=(method,header)=>new Request(origin+'/api/admin/logout',{method,headers:header?{origin:header}:{}});
 for(const invalid of [undefined,'null','https://autre.example.invalid',origin+'/']){
  const r=await api(make('POST',invalid));
  a.equal(r.status,403);a.equal(r.headers.get('set-cookie'),null);
 }
 const r=await api(make('POST',origin));a.equal(r.status,204);
 a.equal(r.headers.get('cache-control'),'no-store');
 a.equal(r.headers.get('set-cookie'),cookieName+'=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict');
 a.deepEqual(calls,[]);
 const wrongMethod=await api(make('GET',origin));
 a.equal(wrongMethod.status,403);a.equal(wrongMethod.headers.get('set-cookie'),null);
});
