'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {workspaceServer}=require('./workspace-server.cjs');
const make=()=>{
 const db=new Map(Object.entries({
  'organisations/org':{ownerUid:'a'},
  'organisations/org/members/a':{active:true},
  'organisations/org/members/b':{active:true},
  'organisations/org/members/c':{active:true},
  'organisations/org/conversations/fil':{scope:'organisation'}
 }));
 let queue=Promise.resolve();
 const store={transaction(fn){const ret=queue.then(async()=>{
  const writes=[];
  const list=p=>({items:[...db].filter(([k])=>k.startsWith(p+'/')).map(([,v])=>v),nextCursor:null});
  const value=await fn({get:async p=>db.get(p),messages:list,alerts:list,
   create:(p,v)=>{assert.ok(!db.has(p));writes.push([p,v]);},
   update:(p,v)=>writes.push([p,{...db.get(p),...v}])});
  for(const [p,v] of writes)db.set(p,v); return value;
 });queue=ret.catch(()=>{});return ret;}};
 return {db,server:workspaceServer({store,verifyIdToken:async token=>{if(token==='fake')throw Error();return {uid:token};}})};
};
const url='/v1/organisations/org/conversations/fil/messages';
const req=(uid,method,extra={})=>({authorization:'Bearer '+uid,method,url,...extra});
const msg=(uid,text,key='k')=>req(uid,'POST',{body:{text},headers:{'Idempotency-Key':key}});
test('chat entreprise ouvert à tous les membres actifs, révocation et idempotence',async()=>{
 const {db,server:s}=make();
 await assert.rejects(s.handle(req('fake','GET')),{status:401});
 await assert.rejects(s.handle(req('outside','GET')),{status:404});
 await assert.rejects(s.handle(msg('outside','Intrus')),{status:404});
 const [first,repeat]=await Promise.all([s.handle(msg('b','Salut')),s.handle(msg('b','Salut'))]);
 assert.deepEqual(first,repeat);
 await assert.rejects(s.handle(msg('b','Différent')),{status:409});
 assert.equal((await s.handle(req('a','GET'))).items.length,1);
 assert.equal((await s.handle(req('c','GET'))).items.length,1);
 assert.equal((await s.handle(msg('c','Troisième membre'))).message.senderUid,'c');
 db.set('organisations/org/members/b',{active:false});
 await assert.rejects(s.handle(msg('b','Salut')),{status:404});
 await assert.rejects(s.handle(req('b','GET')),{status:404});
 assert.equal((await s.handle(req('a','GET'))).items.length,2);
 assert.equal((await s.handle(req('c','GET'))).items.length,2);
 db.set('organisations/org/conversations/fil',{scope:'unknown'});
 await assert.rejects(s.handle(req('a','GET')),{status:404});
});
test('alerte réservée au PDG actif, accusé idempotent et changement de PDG',async()=>{
 const {db,server:s}=make();
 const event={orgId:'org',eventId:'event',kind:'module-link-request'};
 const alert=await s.createPdgAlert(event);
 assert.equal((await s.createPdgAlert(event)).created,false);
 const list=u=>s.handle(req(u,'GET',{url:'/v1/me/alerts'}));
 assert.equal((await list('b')).items.length,0);
 assert.equal((await list('a')).items.length,1);
 const read=u=>s.handle(req(u,'POST',{url:'/v1/me/alerts/'+alert.id+'/read',headers:{'Idempotency-Key':'read1'}}));
 await assert.rejects(read('b'),{status:404});
 assert.deepEqual(await read('a'),await read('a'));
 db.set('organisations/org',{ownerUid:'b'});
 assert.equal((await list('a')).items.length,0);
 await assert.rejects(read('a'),{status:404});
 assert.equal((await s.createPdgAlert(event)).created,false);
 assert.equal((await list('b')).items.length,0);
});
