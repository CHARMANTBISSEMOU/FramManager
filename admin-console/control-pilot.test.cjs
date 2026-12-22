const {test}=require('node:test'),assert=require('node:assert/strict');
const {createControlPilot,usageProjection,bandService}=require('./control-pilot.cjs');
const {createAdminHandler}=require('./server.cjs');
const day=86400000, at=20*day, origin='https://admin.example.test';
const s=['control.directory','control.usage','control.bands','accounts.sessions.revoke','accounts.suspend','control.bands.write'];
test('missing certification and missing days differ from zero',()=>{
 const range={from:day,to:3*day,step:'week'};
 assert.equal(usageProjection(null,range).available,false);
 const source={certified:true,from:day,to:3*day,days:[{day,eligible:5,active:0}]};
 assert.equal(usageProjection(source,range).buckets[0].percent,null);
 source.days.push({day:day*2,eligible:5,active:0});
 assert.equal(usageProjection(source,range).buckets[0].percent,0);
 source.days[0].active=5;assert.equal(usageProjection(source,range).buckets[0].percent,50);
});
test('server projects directory without email, raw data or fake counts; scope denied',async()=>{
 let grant=[...s],connected=true;
 const controlPilot=createControlPilot({projectionStore:{read:async()=>({certified:true,asOf:at,users:[{id:'u',name:'Alice',status:'active',secret:'not exposed',email:'no'}]})}});
 const handle=createAdminHandler({verifySession:async()=>connected?{uid:'admin',sessionId:'browser-session',revoked:false,mfaVerified:true,authAt:at}:null,findAdminGrant:async()=>({uid:'admin',active:true,role:'super-admin',capabilities:grant}),now:()=>at,controlPilot});
 const req=()=>new Request(origin+'/api/admin/control/directory');
 let r=await handle(req());assert.equal(r.status,200);assert.deepEqual((await r.json()),{users:{available:true,asOf:at,count:1,items:[{id:'u',name:'Alice',status:'active'}]},organisations:{available:false,items:[]}});
 grant=[];assert.equal((await handle(req())).status,403);
});
test('real HTTP handler account action is origin/MFA/scoped/explicit and pending, no bypass',async()=>{
 let seen=0,now=at,grant=[...s];const lifecycle={execute:async(auth,action,id)=>{assert.equal(auth.uid,'admin');assert.equal(id,'user');assert.equal(action,'revoke');seen++;return {providerSync:'pending'};}};
 const handle=createAdminHandler({verifySession:async()=>({uid:'admin',sessionId:'browser-session',revoked:false,mfaVerified:true,authAt:at}),findAdminGrant:async()=>({uid:'admin',active:true,role:'super-admin',capabilities:grant}),now:()=>now,sessionOrigin:origin,controlPilot:createControlPilot({lifecycle,now:()=>now})});
 const req=(phrase='DECONNECTER',o=origin)=>new Request(origin+'/api/admin/control/accounts/user/revoke',{method:'POST',headers:{origin:o,'content-type':'application/json'},body:JSON.stringify({confirmationPhrase:phrase,operationId:'abc'})});
 assert.equal((await handle(req('wrong'))).status,400);assert.equal((await handle(req('DECONNECTER','https://evil.test'))).status,403);
 let r=await handle(req());assert.equal(r.status,200);assert.equal((await r.json()).providerSync,'pending');
 now+=300001;assert.equal((await handle(req())).status,403);assert.equal(seen,1);
});
test('band pilot records restriction and audit without deletion, retries idempotently',async()=>{
 const b={orgId:'org',authoritative:true,status:'open'},operations={},audit=[];
 const tx={authorize:async()=>true,getBand:async()=>b,getOperation:async(_,k)=>operations[k],updateBand:(_,v)=>Object.assign(b,v),appendAudit:e=>audit.push(e),writeOperation:(_,k,v)=>operations[k]=v};
 const svc=bandService({store:{transaction:f=>f(tx)},now:()=>at,newId:()=> 'event'});
 const args={operationId:'a',confirmationPhrase:'BLOCK'};
 assert.deepEqual(await svc.execute({uid:'admin'},'band','block',args),{status:'blocked',sync:'pending'});
 await svc.execute({uid:'admin'},'band','block',args);assert.equal(audit.length,1);assert.equal(b.restrictionOnly,true);
 await svc.execute({uid:'admin'},'band','close',{operationId:'b',confirmationPhrase:'CLOSE'});await assert.rejects(svc.execute({uid:'admin'},'band','unblock',{operationId:'c',confirmationPhrase:'UNBLOCK'}),{status:409});
});
