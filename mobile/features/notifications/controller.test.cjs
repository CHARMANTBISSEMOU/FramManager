'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {configure,notificationStore,authenticatedApi,STORE_KEY}=require('./controller.cjs');
const pushToken='ExpoPushToken[validvector1234]';
const response={notification:{request:{content:{data:{type:'organisation-alert',alertId:'opaque'}}}}};
const ticketId='5'.repeat(32);
function setup(options={}){
 let uid='u',version=1,permissions={granted:false,canAskAgain:true},ready=true,offline=false,routing={orgId:'a',kind:'module-link-request'},now=100;
 const events=[],data=new Map();
 const store=notificationStore({getItem:async key=>data.get(key)??null,setItem:async(key,value)=>data.set(key,value)},()=> 'installation');
 const native={AndroidImportance:{DEFAULT:3},AndroidNotificationVisibility:{PRIVATE:0},
  setNotificationChannelAsync:async(channel,config)=>events.push(['channel',channel,config.lockscreenVisibility]),
  getPermissionsAsync:async()=>permissions,
  requestPermissionsAsync:async()=>{events.push('permissions');permissions={granted:true};return permissions;},
  getExpoPushTokenAsync:async()=>{events.push('token');return {data:pushToken};}};
 const api={request:async(who,m,p,b,fresh)=>{
  events.push([m,p,who.uid,b,fresh]);
  if(offline)throw Error('network down');
  if(m==='PUT')return {registered:true};
  if(m==='DELETE')return {registered:false};
  if(p.includes('devices'))return {available:ready};
  return routing;
 }};
 const currentUser=()=>uid?{uid,sessionVersion:version,emailVerified:true}:null;
 const args={native,api,store,currentUser,supported:true,
  platform:'android',projectId:'f957f71d-5e77-45dc-aaba-b529afd2ac04',go:x=>events.push(x),
  canOpenOrganisation:(u,o)=>u==='u'&&o==='a',canOpenSupport:()=>true,now:()=>now,...options};
 return {events,args,store,raw:()=>data.get(STORE_KEY),c:configure(args),
  changeUser:v=>{uid=v;version++;},grant:v=>{permissions=v;},ready:v=>{ready=v;},
  offline:v=>{offline=v;},route:v=>{routing=v;},time:v=>{now=v;}};
}
test('aucune invite ni collecte avant geste et disponibilité confirmée',async()=>{
 const x=setup();
 await x.c.refresh();assert.deepEqual(x.events,[]);
 x.ready(false);await assert.rejects(x.c.enable(),/indisponible/);
 assert.equal(x.events.length,1);assert.equal(x.events[0][0],'GET');
 x.ready(true);assert.deepEqual(await x.c.enable(),{enabled:true});
 assert.deepEqual(x.events.slice(1).map(i=>Array.isArray(i)?i[0]:i),['GET','channel','permissions','token','PUT']);
 assert.equal(JSON.stringify(x.raw()).includes(pushToken),false);
 assert.equal((await x.store.get()).confirmed,true);
 await x.c.refresh();
 assert.equal(x.events.filter(e=>e[0]==='PUT').length,1);
 await x.c.disable();
 assert.equal(x.events.at(-1)[0],'DELETE');
 assert.equal((await x.store.get()).ownerUid,null);
 assert.equal(await x.c.onTap(response),false);
});
test('IOS, Expo Go/non prêt, et permission refusée : aucun jeton ni inscription',async()=>{
 for(const x of [setup({supported:false}),setup({platform:'ios'}),setup({api:null})]){
  await assert.rejects(x.c.enable(),/configurées/);assert.deepEqual(x.events,[]);
 }
 const x=setup();x.grant({granted:false,canAskAgain:false});
 assert.deepEqual(await x.c.enable(),{enabled:false,reason:'permission-denied'});
 assert(x.events.every(e=>e!=='token'&&e[0]!=='PUT'&&e!=='permissions'));
});
test('retrait hors ligne non confirmé : consentement coupé et interdiction d’approprier le jeton',async()=>{
 const x=setup();
 await x.c.enable();x.offline(true);
 await assert.rejects(x.c.disable({logout:true}),/Rétablissez Internet/);
 assert.deepEqual(await x.store.get(),{installationId:'installation',ownerUid:'u',desired:false,confirmed:false});
 x.c.releaseLogout();
 x.changeUser('other');x.offline(false);
 await assert.rejects(x.c.enable(),/autre compte/);
 x.changeUser('u');await x.c.refresh();
 assert.equal((await x.store.get()).ownerUid,null);
});
test('clic : jeton frais, droits revérifiés ; ouverture privé seulement avec réponse serveur',async()=>{
 const x=setup();assert.equal(await x.c.onTap(response),false);
 await x.c.enable();x.events.length=0;x.route({kind:'support-reply',ticketId});
 assert.equal(await x.c.onTap(response),true);
 assert.equal(await x.c.onTap(response),false);
 assert.deepEqual(x.events,[['GET','/v1/me/notification-alerts/opaque','u',undefined,{fresh:true}],{name:'support-thread',ticketId}]);
 const creator=setup();await creator.c.enable();creator.events.length=0;creator.route({kind:'support-new',ticketId});
 assert.equal(await creator.c.onTap(response),true);
 assert.deepEqual(creator.events.at(-1),{name:'settings',supportFromPush:true});
 const denied=setup();await denied.c.enable();denied.events.length=0;denied.route({orgId:'no-access',kind:'module-link-request'});
 assert.equal(await denied.c.onTap(response),false);
 assert.equal(denied.events.length,1);
});
test('ancienne notification invalide et rotation de la session du même UID ne routent jamais',async()=>{
 const x=setup();await x.c.enable();x.events.length=0;
 const old=x.args.api.request;
 x.args.api.request=async(...args)=>{
  const output=await old(...args);
  x.changeUser('u');
  return output;
 };
 const malicious={notification:{request:{content:{data:{type:'organisation-alert',alertId:'opaque',route:'settings'}}}}};
 assert.equal(await x.c.onTap(malicious),false);
 assert.deepEqual(x.events,[]);
 assert.equal(await x.c.onTap(response),false);
 assert.equal(x.events.length,1);
});
test('retour premier plan après révocation dans Android : supprime l’inscription sans redemander',async()=>{
 const x=setup();await x.c.enable();x.events.length=0;
 x.grant({granted:false,canAskAgain:true});
 assert.deepEqual(await x.c.refresh(),{enabled:false,reason:'permission-denied'});
 assert.deepEqual(x.events.map(row=>row[0]),['DELETE']);
});
test('transport exact HTTPS, acquisition du bearer frais et vérification de session après réponse',async()=>{
 let version=1,fresh=false;
 const getUser=()=>({uid:'u',sessionVersion:version,getIdToken:async o=>{fresh=o.force;return 'fake';}});
 for(const origin of ['http://push.example.invalid','https://push.example.invalid/other','https://name@push.example.invalid/'])
  assert.throws(()=>authenticatedApi({baseUrl:origin,getUser,fetchImpl:async()=>{}}),/configurées/);
 const api=authenticatedApi({baseUrl:'https://push.example.invalid',getUser,fetchImpl:async (url,opt)=>{
  assert.equal(url,'https://push.example.invalid/v1/me/notification-alerts/opaque');
  assert.equal(opt.headers.Authorization,'Bearer fake');assert.equal(opt.redirect,'error');version++;
  return {ok:true,json:async()=>({kind:'support-new'})};
 }});
 await assert.rejects(api.request(getUser(),'GET','/v1/me/notification-alerts/opaque',undefined,{fresh:true}),/compte a changé/i);
 assert.equal(fresh,true);
});
