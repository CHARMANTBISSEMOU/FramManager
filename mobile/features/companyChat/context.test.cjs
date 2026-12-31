'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const c=require('./context.cjs'),a=require('../access/model.cjs');
const initial={orgId:'org-test',farmId:'farm-test',bandId:'band-test',kind:'report',date:'2026-12-04'};
function data(){let s={...a.initialState(),session:'owner'};s=a.createCompany(s,{id:initial.orgId,name:'Entreprise QA'});s=a.createFarm(s,initial.orgId,{id:initial.farmId,name:'Ferme QA'});s=a.createBand(s,initial.orgId,initial.farmId,{id:initial.bandId,name:'Bande QA',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});return s;}
test('anchor is constrained to a single actual date, no arbitrary route or other org',()=>{
 assert.deepEqual(c.anchor({...initial,name:'settings',arbitrary:'x'}),initial);
 for(const x of [{...initial,date:'2026-02-30'},{...initial,date:'today'},{...initial,kind:'expense'},{...initial,orgId:'org/../x'}])assert.throws(()=>c.anchor(x));
 assert.throws(()=>c.localDestination(data(),{...initial,date:'2026-11-30'}),/journée/);
 assert.throws(()=>c.localDestination(data(),{...initial,bandId:'other'}),/journée/);
 assert.deepEqual(c.localDestination(data(),initial),{orgId:initial.orgId,farmId:initial.farmId,bandId:initial.bandId,name:'report-day',date:initial.date,period:{start:initial.date,end:initial.date,count:1}});
 assert.equal(c.localDestination(data(),{...initial,kind:'sale'}).saleDate,initial.date);
});
test('local contextual messages have idempotent immutable anchor and no scope leakage',()=>{
 let s=data();s=c.addLocal(s,initial,'message-123','Besoin de vérifier');assert.equal(c.localHistory(s,initial).length,1);
 assert.equal(c.addLocal(s,initial,'message-123','Besoin de vérifier'),s);
 assert.throws(()=>c.addLocal(s,{...initial,date:'2026-12-05'},'message-123','Besoin de vérifier'),/utilisé/);
 assert.deepEqual(c.localHistory(s,{...initial,kind:'sale'}),[]);
 const org=a.orgOf(s,initial.orgId);org.members.push({id:'member',name:'Membre',role:'accountant',active:true,farms:[initial.farmId],bands:[initial.bandId]});s={...s,session:'member'};
 assert.throws(()=>c.localHistory(s,initial),/non autorisée/);assert.throws(()=>c.addLocal(s,initial,'message-124','inconnu'));
 assert.equal(c.localDestination(s,{...initial,kind:'sale'}).name,'sales-read');
});
test('remote permission and revoke are checked against exact farm, band and action',()=>{
 const row={orgId:initial.orgId,status:'accepted',companyName:'Entreprise QA',grant:{role:'Membre',rights:['band.reports'],farms:{[initial.farmId]:{name:'Ferme QA',bands:{[initial.bandId]:{name:'Bande QA',arrivalDate:'2026-12-01'}}}}}};
 assert.deepEqual(c.remoteDestination(row,initial),{...initial,name:'shared-entry',period:{start:initial.date,end:initial.date,count:1}});
 assert.equal(c.remoteScopes(row).length,1);
 for(const [m,x] of [[row,{...initial,kind:'sale'}],[row,{...initial,orgId:'another'}],[row,{...initial,bandId:'another'}],[{...row,status:'revoked'},initial]])assert.throws(()=>c.remoteDestination(m,x));
 assert.deepEqual(c.remoteScopes({...row,status:'revoked'}),[]);
});

test('ordinary chat cannot read scoped contexts and adding plain text preserves them',()=>{
 const m=require('./model.cjs');let s=c.addLocal(data(),initial,'message-123','Besoin de vérifier');
 assert.deepEqual(m.history(s,initial.orgId),[]);
 s=m.add(s,initial.orgId,{id:'message-plain',text:'Bonjour'});
 assert.equal(m.history(s,initial.orgId).length,1);
 assert.equal(c.localHistory(s,initial).length,1);
});

test('chat draft writes survive remount, read waits for save, recipient/date/type stay isolated',async()=>{
 const {draftKey,createDraftStore}=require('./context-drafts.cjs'),rows=new Map();
 const storage={getItem:async k=>rows.get(k),setItem:async(k,v)=>{await new Promise(r=>setTimeout(r,20));rows.set(k,v);},removeItem:async k=>rows.delete(k)};
 const store=createDraftStore(storage),same=draftKey('online-owner',initial),other=draftKey('online-other',initial),next=draftKey('online-owner',{...initial,date:'2026-12-05'});
 const a={id:'message-123',text:'Premier',attempted:false},b={...a,text:'Dernier'};
 void store.save(same,a);void store.save(same,b);
 assert.deepEqual(await store.load(same),b);
 assert.equal(await store.load(other),null);assert.equal(await store.load(next),null);
 await store.clear(same);assert.equal(await store.load(same),null);
});
