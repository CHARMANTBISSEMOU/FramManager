'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {moduleLinkServer,requestPath,queue}=require('./module-link-server.cjs');
const {notificationServer}=require('./notifications-server.cjs');
const {createModuleLinkPushWorker}=require('../admin-console/module-link-runtime.cjs');
function setup(){
 const db=new Map(Object.entries({
  'feedStores/s':{ownerUid:'sender',active:true},
  'organisations/target':{ownerUid:'pdg',active:true,stockModules:{vet:true}},
  'organisations/target/members/pdg':{active:true},
  'organisations/target/members/other':{active:true},
  'publicOrganisations/target':{published:true,name:'Ferme publique'},
  'users/sender/myOrganisations/source':{active:true},
  'users/sender/myOrganisations/target':{active:true},
  'organisations/source':{ownerUid:'sender',active:true,stockModules:{vet:true}},
  'organisations/source/members/sender':{active:true},
  'organisations/source/farms/f':{active:true},
  'organisations/source/farms/f/access/sender':{active:true},
 }));
 let q=Promise.resolve();
 const store={transaction(fn){const task=q.then(async()=>{const copy=new Map(db);const r=await fn({
  get:async p=>copy.get(p),
  listPublicTargets:async()=>[...copy].filter(([k,v])=>k.startsWith('publicOrganisations/')&&v.published).map(([k])=>({id:k.split('/')[1]})),
  listMemberTargets:async u=>[...copy].filter(([k])=>k.startsWith('users/'+u+'/myOrganisations/')).map(([k])=>({id:k.split('/').at(-1)})),
  listTargetFarms:async o=>[...copy].filter(([k,v])=>k.startsWith('organisations/'+o+'/farms/')&&k.split('/').length===4&&v.active).map(([k])=>({id:k.split('/').at(-1)})),
  listLinkRefs:async p=>[...copy].filter(([k])=>k.startsWith(p+'/')).map(([,v])=>v).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,40),set:(p,v)=>copy.set(p,v),create:(p,v)=>{a.ok(!copy.has(p));copy.set(p,v);},
  update:(p,v)=>copy.set(p,{...copy.get(p),...v}),delete:p=>copy.delete(p),list:async p=>[...copy].filter(([k])=>k.startsWith(p+'/')).map(([k])=>({id:k.slice(p.length+1)})),
 });db.clear();for(const [k,v] of copy)db.set(k,v);return r;});q=task.catch(()=>{});return task;}};
 const server=moduleLinkServer({store,now:()=>10000});
 const body={kind:'feed',source:{storeId:'s'},target:{orgId:'target'}};
 const create=(uid='sender',data=body,key='k')=>server.handle({uid,method:'POST',route:'/v1/module-link-requests',body:data,key});
 const read=(uid,r)=>server.handle({uid,method:'GET',route:'/v1/organisations/target/module-link-requests/'+r});
 const decide=(uid,r,status,key='d')=>server.handle({uid,method:'POST',route:'/v1/organisations/target/module-link-requests/'+r+'/'+status,key,body:{}});
 const list=uid=>server.handle({uid,method:'GET',route:'/v1/module-link-requests'});
 const targets=uid=>server.handle({uid,method:'GET',route:'/v1/module-link-requests/destinations'});
 const farms=(uid,o)=>server.handle({uid,method:'GET',route:'/v1/organisations/'+o+'/module-link-requests/destinations'});
 return {db,store,create,read,decide,body,list,targets,farms};
}
test('cross-tenant denial, concurrent idempotence, one transaction and no grants',async()=>{
 const {db,create,read,body}=setup();
 await a.rejects(create('intruder'),{status:404});
 await a.rejects(create('sender',{...body,target:{orgId:'target',farmId:'unknown'}}),{status:404});
 const [r,s]=await Promise.all([create(),create()]);a.deepEqual(r,s);
 await a.rejects(create('sender',body,'k2'),{status:409});
 await a.rejects(create('sender',{...body,recipientUid:'intruder'},'k2'),{status:400});
 await a.rejects(read('intruder',r.requestId),{status:404});await a.rejects(read('other',r.requestId),{status:404});
 const visible=await read('pdg',r.requestId);a.equal(visible.status,'pending');a.equal(visible.senderUid,undefined);a.equal(visible.recipientUid,undefined);
 a.equal([...db.keys()].filter(k=>k.startsWith(queue+'/')).length,1);
 a.equal([...db.keys()].filter(k=>k.includes('/alerts/')).length,1);
 a.equal([...db.keys()].filter(k=>k.includes('/access/')).length,1);
});
test('vet requires source farm access and recipient current PDG; refusal/cancel never adds grants',async()=>{
 const {db,create,decide,read}=setup();
 const v={kind:'vet',source:{orgId:'source',farmId:'f'},target:{orgId:'target'}};
 db.set('organisations/source/farms/f/access/sender',{active:false});await a.rejects(create('sender',v),{status:404});
 db.set('organisations/source/farms/f/access/sender',{active:true});
 const r=await create('sender',v);await a.rejects(decide('other',r.requestId,'accepted'),{status:404});
 db.set('organisations/target',{...db.get('organisations/target'),ownerUid:'other'});
 await a.rejects(read('pdg',r.requestId),{status:404});await a.rejects(decide('pdg',r.requestId,'refused'),{status:404});
 a.equal((await decide('sender',r.requestId,'cancelled')).status,'cancelled');
 const next=await create('sender',v,'k3');a.equal((await decide('other',next.requestId,'refused','d2')).status,'refused');
 a.equal([...db.keys()].filter(k=>k.includes('/access/')).length,1);
});
test('only current PDG gets generic notification, retry does not resend; cancelled prevents further dispatch',async()=>{
 const {db,store,create,decide}=setup();const r=await create(),entry=[...db].find(([k])=>k.startsWith(queue+'/')),alert=entry[0].split('/').pop();
 const token='ExpoPushToken[12345678901234567890]',hash=require('node:crypto').createHash('sha256').update(token).digest('hex');
 db.set('users/pdg/pushDevices/dev',{token,expiresAt:999999,authTime:1});db.set('pushTokenOwners/'+hash,{path:'users/pdg/pushDevices/dev'});
 const sent=[];
 const n=notificationServer({store,enabled:true,now:()=>10000,send:async v=>{sent.push(v);return {status:'ok'};},isSessionActive:async()=>true,verifyIdToken:async()=>({uid:'pdg',email_verified:true,auth_time:1})});
 const fakeDb={collection:p=>({orderBy:()=>({limit:()=>({get:async()=>({docs:[...db].filter(([k])=>k.startsWith(p+'/')).map(([k,v])=>({id:k.split('/').pop(),data:()=>v,ref:{delete:async()=>db.delete(k)}}))})})})}),doc:p=>({get:async()=>({data:()=>db.get(p)})})};
 const w=createModuleLinkPushWorker({db:fakeDb,notifications:n,clock:()=>10000});
 a.equal((await w.poll()).accepted,1);a.equal((await w.poll()).accepted,0);
 a.equal(sent.length,1);a.deepEqual(sent[0].data,{type:'organisation-alert',alertId:alert});a.equal(sent[0].body,'Une alerte est disponible.');
 await decide('sender',r.requestId,'cancelled');a.equal((await n.dispatchAlert(alert)).accepted,0);
});
test('organisation destinataire désactivée : décision et lecture refusées, annulation émetteur autorisée',async()=>{
 const {db,create,read,decide}=setup(),r=await create();
 db.set('organisations/target',{...db.get('organisations/target'),active:false});
 await a.rejects(read('pdg',r.requestId),{status:404});
 await a.rejects(decide('pdg',r.requestId,'refused'),{status:404});
 a.equal((await decide('sender',r.requestId,'cancelled')).status,'cancelled');
});
test('route HTTP privée, désactivée par défaut et transport POST borné',async()=>{
 const {startServer}=require('../admin-console/local.cjs');
 const {createModuleLinkRuntime}=require('../admin-console/module-link-runtime.cjs');
 a.equal(createModuleLinkRuntime({env:{}}),null);
 const runtime=createModuleLinkRuntime({env:{FRAM_WORKSPACE_LINKS:'on'},db:{},auth:{verifyIdToken:async(t,revoked)=>{a.equal(revoked,true);return {uid:'sender',email_verified:t==='confirmed'};}}});
 for(const api of [null,runtime]){
  const server=startServer({moduleLinkApi:api});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const root='http://127.0.0.1:'+server.address().port+'/v1/module-link-requests';
  try{
   a.equal((await fetch(root,{method:'POST',body:'{}',headers:{'Content-Type':'application/json'}})).status,api?401:503);
   if(api){
    a.equal((await fetch(root,{method:'POST',body:'{}',headers:{'Content-Type':'application/json',Authorization:'Bearer unconfirmed'}})).status,403);
    a.equal((await fetch(root,{method:'POST',body:JSON.stringify({x:'x'.repeat(3000)}),headers:{'Content-Type':'application/json',Authorization:'Bearer confirmed'}})).status,400);
   }
  }finally{await new Promise(resolve=>server.close(resolve));}
 }
});

test('boîtes de réception et d’envoi privées, statut relu et révocation',async()=>{
 const {db,create,list,decide}=setup(),r=await create();
 const sent=await list('sender'),received=await list('pdg');
 a.equal(sent.requests.length,1);a.equal(sent.requests[0].direction,'outgoing');
 a.equal(received.requests[0].direction,'incoming');a.equal(received.requests[0].senderUid,undefined);
 a.deepEqual(await list('other'),{requests:[]});
 await decide('pdg',r.requestId,'accepted');
 a.equal((await list('sender')).requests[0].status,'accepted');
 db.set('organisations/target',{...db.get('organisations/target'),ownerUid:'other'});
 a.deepEqual(await list('pdg'),{requests:[]});
 a.deepEqual(await list('other'),{requests:[]});
 db.set('feedStores/s',{ownerUid:'sender',active:false});
 a.deepEqual(await list('sender'),{requests:[]});
});

test('annuaire en ligne limité aux organisations membres ou publiques, fermes réservées aux droits explicites',async()=>{
 const {targets,farms,db}=setup();
 const mine=(await targets('sender')).organisations;
 a.deepEqual(mine.map(x=>x.id).sort(),['source','target']);
 a.equal(mine.find(x=>x.id==='target').name,'Ferme publique');
 a.deepEqual((await targets('other')).organisations.map(x=>x.id),['target']);
 a.deepEqual(await farms('sender','source'),{farms:[{id:'f',name:'f'}]});
 await a.rejects(farms('sender','target'),{status:404});
 db.set('organisations/source/farms/f/access/sender',{active:false});
 a.deepEqual(await farms('sender','source'),{farms:[]});
 db.set('publicOrganisations/target',{published:false});
 a.deepEqual((await targets('sender')).organisations.map(x=>x.id),['source']);
});
