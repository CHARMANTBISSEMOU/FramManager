'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createAdminHandler}=require('./server.cjs');
const request=(path='/api/admin/session',options)=>new Request('https://admin.example.invalid'+path,options);
const session={uid:'owner',revoked:false,mfaVerified:true},grant={uid:'owner',active:true,role:'super-admin',capabilities:['overview']};
test('refuse anonyme, compte ordinaire, rôle injecté et droits expirés',async()=>{
 for (const [s,g] of [[null,grant],[session,null],[session,{...grant,uid:'other'}],[session,{...grant,role:'organisation-admin'}],[session,{...grant,expiresAt:0}],[{...session,revoked:true},grant],[{...session,mfaVerified:false},grant]]) {
  let calls=0;
  const handle=createAdminHandler({verifySession:()=>s,findAdminGrant:()=>g,functions:{overview:()=>calls++}});
  const r=await handle(request('/api/admin/overview?role=super-admin',{headers:{'x-role':'super-admin'}}));
  assert.equal(r.status,403);assert.equal(calls,0);
 }
});
test('plus petit privilège, aucune mutation et absence de cache',async()=>{
 let calls=0;
 const handle=createAdminHandler({verifySession:()=>session,findAdminGrant:()=>grant,functions:{overview:()=>({rows:[{label:'Total',value:++calls,ignored:'private'}],ignored:'private'}),audit:()=>{throw Error('no');}}});
 const r=await handle(request());
 assert.deepEqual(await r.json(),{capabilities:['overview']});assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await handle(request('/api/admin/audit'))).status,403);
 assert.equal((await handle(request('/api/admin/overview',{method:'POST'}))).status,405);
 assert.deepEqual(await (await handle(request('/api/admin/overview'))).json(),{data:{rows:[{label:'Total',value:1}]}});
});
test('autorisation relue à chaque requête et échec fermé',async()=>{
 let fresh=grant;
 const handle=createAdminHandler({verifySession:()=>session,findAdminGrant:()=>fresh,functions:{overview:()=>{throw Error('private detail');}}});
 assert.deepEqual(await (await handle(request('/api/admin/overview'))).json(),{error:'Console temporairement indisponible.'});
 fresh=null;assert.equal((await handle(request('/api/admin/overview'))).status,403);
 assert.throws(()=>createAdminHandler({}),/obligatoires/);
});
