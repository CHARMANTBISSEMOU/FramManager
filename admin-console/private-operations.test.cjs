'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const {startServer}=require('./local.cjs');
const {createFirebaseAdapter,cookieName}=require('./firebase-adapter.cjs');

const now=1760000000000,origin='https://admin.example.invalid';
const cookie=cookieName+'=fixture.cookie';
const uid='admin-fixture',requestId='request-fixture-1234',ticketId='ticket-one';
const permissions=['tickets','tickets.reply','tickets.manage','audit'];
const ticket={id:ticketId,subject:'Aide export',status:'open',createdAt:now-400,ownerUid:'should-not-leak',email:'example@example.invalid'};
const message={id:'msg-one',author:'user',text:'Le fichier ne s’ouvre pas. <b>Texte brut</b>',createdAt:now-200,authorUid:'private'};

async function harness({stores=true}={},work){
 const state={grants:permissions,revoked:false,mfa:true,global:true,role:'super-admin',granted:true,checks:0,denyCheck:null};
 const calls=[],replies=new Map(),events=[];let currentTicket={...ticket};
 const auth={
  verifySessionCookie:async(token,revocation)=>{a.equal(revocation,true);state.checks++;
   if(token!=='fixture.cookie'||state.revoked||state.checks===state.denyCheck)throw Error();
   return {uid,auth_time:now/1000,exp:now/1000+900,frammanagerGlobalAdmin:state.global,
    firebase:state.mfa?{sign_in_second_factor:'totp'}:{}};
  },
  verifyIdToken:async()=>{throw Error('unused');},
  createSessionCookie:async()=>{throw Error('unused');},
 };
 const db={collection:name=>({doc:()=>({get:async()=>({data:()=>name==='frammanagerAdminGrants'&&state.granted?
  {uid,role:state.role,active:true,capabilities:state.grants,expiresAt:{toMillis:()=>now+900e3}}:undefined})})})};
 const ticketStore={
  list:async p=>{calls.push(['list',p]);return {tickets:[currentTicket],nextCursor:'next_page'};},
  detail:async p=>{calls.push(['detail',p]);if(p.ticketId!==ticketId)return null;return {...currentTicket,context:{
   route:'parametres',version:'1.0.6',operation:'signalement',code:'non_classe',rawLog:'private',profile:'private'
  },messages:[message,...replies.values()],messagesTruncated:true};},
  reply:async p=>{
   calls.push(['reply',p]);if(p.ticketId!==ticketId)return {kind:'not-found'};
   const old=replies.get(p.requestId);
   if(old)return old.text===p.text?{kind:'duplicate',message:old}:{kind:'conflict'};
   const entry={id:'reply-one',author:'support',text:p.text,createdAt:p.now,adminUid:p.adminUid};
   replies.set(p.requestId,entry);
   events.push({id:'event-one',action:'ticket.reply',result:'success',createdAt:p.now,actorUid:p.adminUid,ticketId:p.ticketId,body:p.text});
   return {kind:'created',message:entry};
  },
  setStatus:async p=>{
   calls.push(['status',p]);if(p.ticketId!==ticketId)return {kind:'not-found'};
   events.push({id:'event-status',action:'ticket.status',result:'success',createdAt:p.now});
   currentTicket={...currentTicket,status:p.status,updatedAt:p.now};
   return {kind:'updated',ticket:currentTicket};
  },
 };
 const auditStore={list:async p=>{calls.push(['audit',p]);return {events,nextCursor:null};}};
 const api=createFirebaseAdapter({auth,db,sessionOrigin:origin,now:()=>now,...(stores?{ticketStore,auditStore}:{})});
 const server=startServer({adminApi:api});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port+'/api/admin/';
 const request=(p,options={})=>fetch(base+p,{...options,headers:{Cookie:cookie,...options.headers}});
 const post=(p,data,headers={})=>request(p,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
 try{await work({request,post,calls,state,base,events});}
 finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}

t('HTTP réel, tickets et audit : authentification MFA et droits sont cloisonnés',async()=>{
 await harness({},async({request,post,calls,state,base})=>{
  a.equal((await fetch(base+'tickets')).status,403);
  for(const key of ['mfa','global','granted']){
   state[key]=false;a.equal((await request('tickets')).status,403);state[key]=true;
  }
  state.role='company-admin';a.equal((await request('tickets')).status,403);state.role='super-admin';
  state.grants=['audit'];a.equal((await request('tickets/ticket-one')).status,403);
  state.grants=['tickets'];a.equal((await request('audit/events')).status,403);
  a.equal((await post('tickets/ticket-one/replies',{text:'Bonjour',requestId})).status,403);
  a.equal((await post('tickets/ticket-one/status',{status:'resolved',requestId})).status,403);
  a.deepEqual(calls,[]);
  a.deepEqual((await (await request('session')).json()).capabilities,['tickets']);
  state.revoked=true;a.equal((await request('tickets')).status,403);
 });
 await harness({stores:false},async({request})=>{
  a.equal((await request('tickets')).status,503);
  a.equal((await request('audit/events')).status,503);
  a.ok(!(await (await request('session')).json()).capabilities.includes('tickets'));
 });
});

t('Liste paginée et détail filtrent contextes et données d’identité',()=>harness({},async({request,calls})=>{
 const list=await request('tickets?status=open&limit=5&cursor=part_two');
 a.equal(list.status,200);a.equal(list.headers.get('cache-control'),'no-store');
 a.equal(list.headers.get('access-control-allow-origin'),null);
 a.deepEqual(await list.json(),{tickets:[{id:ticketId,subject:'Aide export',status:'open',createdAt:ticket.createdAt}],nextCursor:'next_page'});
 a.deepEqual(calls[0],['list',{adminUid:uid,status:'open',limit:5,cursor:'part_two'}]);
 const detail=(await (await request('tickets/ticket-one')).json()).ticket;
 a.deepEqual(detail.context,{route:'parametres',version:'1.0.6',operation:'signalement',code:'non_classe'});
 a.deepEqual(detail.messages,[{id:message.id,author:message.author,text:message.text,createdAt:message.createdAt}]);
 a.equal(detail.messagesTruncated,true);
 a.doesNotMatch(JSON.stringify(detail),/ownerUid|example@example|rawLog|authorUid/);
 a.equal((await request('tickets/missing')).status,404);
 for(const query of ['limit=0','limit=51','cursor=abc.def','status=deleted','ownerUid=other','limit=1&limit=2']){
  a.equal((await request('tickets?'+query)).status,400);
 }
 a.equal((await request('tickets/ticket-one?ownerUid=other')).status,400);
 a.equal((await request('tickets/ticket-one/replies')).status,405);
}));

t('Réponse et statut : origines, confirmé/réessai, auteur et audit via HTTP',()=>harness({},async({request,post,calls})=>{
 const path='tickets/ticket-one/replies';
 for(const o of ['https://other.example.invalid','null',origin+'/'])a.equal((await post(path,{requestId,text:'Bonjour'},{Origin:o})).status,403);
 a.equal((await post(path,{requestId,text:'Bonjour',adminUid:'other'})).status,400);
 a.equal((await post(path,{requestId:'x',text:'Bonjour'})).status,400);
 a.equal((await post(path,{requestId,text:'   '})).status,400);
 a.equal((await post(path,{requestId,text:'x'.repeat(4001)})).status,400);
 a.equal((await post(path,{requestId,text:'Bonjour'},{'Content-Type':'text/plain'})).status,415);
 a.deepEqual(calls,[]);
 const first=await post(path,{requestId,text:'  Bonjour\r\nRéponse  '});
 a.equal(first.status,201);
 a.deepEqual((await first.json()).message,{id:'reply-one',author:'support',text:'Bonjour\nRéponse',createdAt:now});
 a.deepEqual(calls[0],['reply',{adminUid:uid,ticketId,requestId,text:'Bonjour\nRéponse',now}]);
 a.equal((await post(path,{requestId,text:'Bonjour\nRéponse'})).status,200);
 a.equal((await post(path,{requestId,text:'Texte différent'})).status,409);
 const result=await post('tickets/ticket-one/status',{requestId,status:'resolved'});
 a.equal(result.status,200);a.equal((await result.json()).ticket.status,'resolved');
 a.equal((await post('tickets/missing/status',{requestId,status:'open'})).status,404);
 const audit=await (await request('audit/events')).json();
 a.deepEqual(audit,{events:[
  {id:'event-one',action:'ticket.reply',result:'success',createdAt:now},
  {id:'event-status',action:'ticket.status',result:'success',createdAt:now},
 ],nextCursor:null});
}));

t('Écriture bornée, flux JSON invalide et revérification après lecture',()=>harness({},async({request,post,calls,state})=>{
 const path='tickets/ticket-one/replies';
 const headers={Origin:origin,'Content-Type':'application/json'};
 a.equal((await post(path,{requestId,text:'x'.repeat(14000)})).status,413);
 const body=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('x'.repeat(14000)));c.close();}});
 a.equal((await request(path,{method:'POST',headers,body,duplex:'half'})).status,413);
 a.equal((await request(path,{method:'POST',headers,body:'{incorrect'})).status,400);
 state.denyCheck=state.checks+2;
 a.equal((await post(path,{requestId,text:'Bonjour'})).status,403);
 a.deepEqual(calls,[]);
}));

t('Navigation Assistance privée, échange, résolution, journal et masquage après retrait du rôle',()=>harness({},async({base,state,calls})=>{
 const vm=require('node:vm');
 const lead=new URL('/',base);
 const html=await (await fetch(lead)).text();
 const nodes={}, listeners={};
 class El{
  constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.hidden=true;this.dataset={};this.handlers={};this.value='';}
  set id(id){nodes[id]=this;} append(...kids){this.children.push(...kids);} replaceChildren(){this.children=[];}
  addEventListener(type,fn){this.handlers[type]=fn;} setAttribute(){}
  fire(type){return this.handlers[type]?.({preventDefault(){}});}
  querySelectorAll(selector){
   const select=new Set(selector.split(','));
   return this.children.flatMap(c=>[...(select.has(c.tag)||(selector==='[data-admin-pending]'&&c.dataset.adminPending)?[c]:[]),...c.querySelectorAll(selector)]);
  }
  get childElementCount(){return this.children.length;}
 }
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes[id]=new El('static');
 const document={hidden:false,documentElement:{dataset:{}},createElement:t=>new El(t),getElementById:id=>nodes[id],
  addEventListener:(type,fn)=>{listeners[type]=fn;},dispatchEvent:event=>listeners[event.type]?.(event)};
 const browserFetch=(path,options)=>fetch(new URL(path,lead),{...options,headers:{...options.headers,Origin:origin,Cookie:cookie}});
 const window={addEventListener(){}};
 const ctx=vm.createContext({document,window,Event,fetch:browserFetch,performance,URLSearchParams,crypto:globalThis.crypto,setTimeout:()=>1,clearTimeout(){}});
 vm.runInContext(await (await fetch(new URL('/private-admin.js',lead))).text(),ctx);
 vm.runInContext(await (await fetch(new URL('/admin.js',lead))).text(),ctx);
 const find=(node,text)=>node.textContent===text?node:node.children.map(c=>find(c,text)).find(Boolean);
 const wait=async pred=>{for(let i=0;i<100;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}a.fail('Écran attendu non atteint.');};
 await wait(()=>!nodes.areas.hidden);
 find(nodes.areas,'Assistance privée').fire('click');
 await wait(()=>find(nodes['private-admin-content'],'Aide export'));
 find(nodes['private-admin-content'],'Aide export').fire('click');
 await wait(()=>nodes['admin-ticket-reply']);
 a.ok(find(nodes['private-admin-content'],message.text)); // le HTML saisi reste du texte
 a.equal(find(nodes['private-admin-content'],'<b>'),undefined);
 nodes['admin-ticket-reply'].value='Bonjour depuis la console.';
 nodes['private-admin-content'].querySelectorAll('form')[0].fire('submit');
 await wait(()=>find(nodes['private-admin-content'],'Bonjour depuis la console.'));
 a.equal(calls.filter(c=>c[0]==='reply').length,1);
 find(nodes['private-admin-controls'],'Marquer comme résolu').fire('click');
 await wait(()=>find(nodes['private-admin-controls'],'Rouvrir le ticket'));
 a.equal(calls.filter(c=>c[0]==='status').length,1);
 find(nodes.areas,'Journal administrateur').fire('click');
 await wait(()=>nodes['private-admin-content'].querySelectorAll('li').length===2);
 a.doesNotMatch(JSON.stringify(nodes['private-admin-content']),/Bonjour depuis|admin-fixture/);
 state.revoked=true;document.hidden=true;listeners.visibilitychange();
 a.equal(nodes['private-admin-content'].childElementCount,0);
 document.hidden=false;listeners.visibilitychange();
 await wait(()=>/réservé/.test(nodes.status.textContent));
 a.equal(nodes['private-admin'].hidden,true);
}));
