'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const i=require('./inbox.cjs'),c=require('./context.cjs'),g=require('./model.cjs'),a=require('../access/model.cjs');
const orgId='org-test',farmId='farm-test',bandId='band-test';
const scope={orgId,farmId,bandId,kind:'report',date:'2026-12-04'};
const remoteOrg='shared-test',remoteScope={...scope,orgId:remoteOrg};
function data(){
 let s={...a.initialState(),session:'owner'};
 s=a.createCompany(s,{id:orgId,name:'Entreprise QA'});
 s=a.createFarm(s,orgId,{id:farmId,name:'Ferme QA'});
 s=a.createBand(s,orgId,farmId,{id:bandId,name:'Bande QA',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
 s={...s,organisations:s.organisations.map(o=>({...o,directoryOnlineUid:'online-owner'}))};
 return s;
}
const join={orgId:remoteOrg,status:'accepted',companyName:'Entreprise distante',grant:{role:'Employé',rights:['band.reports'],farms:{[farmId]:{name:'Ferme distante',bands:{[bandId]:{name:'Bande distante',arrivalDate:'2026-12-01'}}}}}};
const directory={uid:'online-owner',sent:[join]};
const message=(id,context,writerUid='employee',at='2026-12-04T10:00:00.000Z')=>({id,context,writerUid,writerLabel:'Alice',text:'Saisie à vérifier',at});
test('inbox gathers all granted remote contexts without requiring selected band and denies foreign account',()=>{
 const s=data(),scopes=i.scopes(s,directory,'online-owner');
 assert.equal(scopes.filter(x=>x.mode==='owner').length,2);
 assert.equal(scopes.filter(x=>x.mode==='member').length,1);
 assert.equal(scopes.find(x=>x.mode==='member').kind,'report');
 assert.equal(i.scopes(s,directory,'other').filter(x=>x.uid).length,0);
 assert.equal(i.scopes(s,{...directory,sent:[{...join,status:'revoked'}]},'online-owner').filter(x=>x.mode==='member').length,0);
});
test('unified inbox sorts arrivals, keeps date anchors, identifies own messages, ignores unauthorized/future mismatches and persists read identity',()=>{
 let s=data();s=c.addLocal(s,scope,'local-msg-123','Un message local',new Date('2026-12-04T09:00:00Z'));s=g.add(s,orgId,{id:'message-plain',text:'Bonjour'},new Date('2026-12-04T08:00:00Z'));
 const allowed=i.scopes(s,directory,'online-owner'),owner=allowed.find(x=>x.mode==='owner'&&x.kind==='report'),member=allowed.find(x=>x.mode==='member');
 const cache={[owner.key]:{rows:[message('newest-msg-123',scope),message('oldest-msg-123',scope,'online-owner','2026-12-04T07:00:00Z'),message('forged-msg-123',{...scope,kind:'sale'}),message('early-msg-123',{...scope,date:'2026-11-01'})]},[member.key]:{rows:[message('remote-msg-123',remoteScope,'employee','2026-12-04T11:00:00Z')]}};
 let rows=i.entries(s,allowed,cache,{});
 assert.equal(rows.length,5);assert.equal(rows[0].id,'remote-msg-123');assert.equal(rows.filter(x=>x.unread).length,2);assert.equal(rows[0].context.date,'2026-12-04');
 rows=i.entries(s,allowed,cache,{[member.reader]:new Set([rows[0].key])});assert.equal(rows.filter(x=>x.unread).length,1);
 const revoked=i.scopes(s,{...directory,sent:[]},'online-owner');
 assert(!i.entries(s,revoked,cache,{}).some(x=>x.id==='remote-msg-123'));
});
test('read store is serialized, persistent, account-specific and deduplicated',async()=>{
 const data=new Map(),store={getItem:async k=>data.get(k),setItem:async(k,v)=>{await new Promise(r=>setTimeout(r,4));data.set(k,v);}};
 let x=i.createReadStore(store);await Promise.all([x.mark('online-alice',['a']),x.mark('online-alice',['a','b'])]);
 x=i.createReadStore(store);
 assert.deepEqual(await x.read('online-alice'),['a','b']);assert.deepEqual(await x.read('online-bob'),[]);
});
test('budgeted polling rotates fairly while prioritizing the open scope',()=>{
 const keys=['a','b','c','d','e'];let cursor=0,seen=new Set();
 for(let j=0;j<6;j++){const b=i.nextBatch(keys,cursor,'e');assert(b.keys.includes('e'));assert.equal(b.keys.length,2);cursor=b.cursor;b.keys.forEach(k=>seen.add(k));}
 assert.equal(seen.size,keys.length);
});
test('polling fetches only latest marker when unchanged and checks full bounded list on new message',async()=>{
 const s=i.scopes(data(),directory,'online-owner').find(x=>x.mode==='owner'&&x.kind==='report'),first=message('first-msg-123',scope),second=message('second-msg-123',scope,'employee','2026-12-04T12:00:00Z');
 let list=[first],calls=[];
 const api={list:async(x,uid,count)=>{assert.equal(uid,'online-owner');calls.push(count);return list.slice(-count);}};
 let box=await i.refreshScope(api,s);assert.deepEqual(calls,[20]);assert.equal(box.rows.length,1);
 calls=[];box=await i.refreshScope(api,s,box);assert.deepEqual(calls,[1]);
 list=[first,second];calls=[];box=await i.refreshScope(api,s,box);assert.deepEqual(calls,[1,20]);assert.deepEqual(box.rows.map(r=>r.id),[first.id,second.id]);
});
