'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),profile=require('../access/local-profile.cjs'),reports=require('../reports/model.cjs');
const {normalize}=require('./records.cjs'),{getBand,receiveRecord,localRecord,localCanonical,revisedLocally}=require('./reconcile.cjs');
const {syncOwnerScope,scopesFor}=require('./owner-sync.cjs');
const day='2026-12-02',scope={orgId:'org',farmId:'farm',bandId:'band'};
function fixture(){
 let s=profile.createLocalProfile(a.initialState(),'local-owner-002','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise',published:true,description:'Fiche',registered:'2026'});
 s=a.updatePublicProfile(s,'org',{published:true,description:'Fiche',onlineUid:'owner'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});
 return a.createBand(s,'org','farm',{id:'band',name:'Bande',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
}
const row=(key,revision,payload)=>({kind:'expense',date:key,revision,mutationId:'expense-mutation-'+key+'-'+revision,writerUid:'member',payload});
const misc={date:day,category:'misc',label:'Transport fictif',amount:1000};
test('manual expenses use a stable expense ID, not the date; no local attachment is published',()=>{
 const value=normalize('expense','exp-first',{...misc,attachment:'file:///private.jpg'});
 assert.deepEqual(value,{id:'exp-first',...misc});
 assert.throws(()=>normalize('expense','exp-first',{...misc,id:'other'}),/invalide/);
 assert.throws(()=>normalize('expense','exp-first',{...misc,date:'2026-02-30'}),/invalide/);
});
test('remote expense create, two same-day amounts, update, versioned tombstone and idempotence',()=>{
 let s=fixture();
 s=receiveRecord(s,scope,row('exp-first',1,misc));
 s=receiveRecord(s,scope,row('exp-second',1,{...misc,label:'Bois fictif',category:'heating',amount:3000}));
 assert.equal(getBand(s,scope).manualExpenses.length,2);
 assert.equal(reports.totalCharges(getBand(s,scope)),4000);
 s=receiveRecord(s,scope,row('exp-first',2,{...misc,amount:1500}));
 assert.equal(reports.totalCharges(getBand(s,scope)),4500);
 const removed=row('exp-second',2,{...misc,label:'Bois fictif',category:'heating',amount:3000,deleted:true});
 s=receiveRecord(s,scope,removed);
 assert.equal(reports.totalCharges(getBand(s,scope)),1500);
 assert.equal(getBand(s,scope).manualExpenses.length,1);
 assert.equal(localRecord(getBand(s,scope),'expense','exp-second').deleted,true);
 assert.strictEqual(receiveRecord(s,scope,removed),s);
 assert.equal(revisedLocally(getBand(s,scope),'expense','exp-second'),false);
});
test('local manual changes and deletion automatically upload against confirmed server revision',async()=>{
 let s=fixture(),rows=new Map();
 s=a.updateBand(s,'org','farm','band',b=>reports.addExpense(b,{...misc,id:'exp-owner',attachment:'file:///receipt.jpg'}),'band.expenses.write');
 const api={list:async()=>({items:[...rows.values()],next:null}),save:async(sc,kind,key,p,mutationId,base)=>{
  const old=rows.get(key);assert.equal(base,old?.revision??null);
  const payload=normalize(kind,key,p);assert.equal('attachment' in payload,false);
  const r={kind,date:key,revision:(base??0)+1,writerUid:'owner',mutationId,payload};rows.set(key,r);return r;
 }};
 const sync=()=>syncOwnerScope({api,scope,kind:'expense',uid:'owner',getState:()=>s,commit:async f=>{s=f(s);return s;}});
 assert.equal((await sync()).sent,1);
 const expected=localRecord(getBand(s,scope),'expense','exp-owner');
 s=a.updateBand(s,'org','farm','band',b=>reports.changeManualExpense(b,'exp-owner',{...misc,amount:1500},'edit-expense-owner',expected),'band.expenses.write');
 assert.equal((await sync()).sent,1);assert.equal(rows.get('exp-owner').payload.amount,1500);assert.equal(localRecord(getBand(s,scope),'expense','exp-owner').attachment,'file:///receipt.jpg');
 s=a.updateBand(s,'org','farm','band',b=>reports.changeManualExpense(b,'exp-owner',null,'delete-expense-owner',localRecord(b,'expense','exp-owner')),'band.expenses.write');
 assert.equal((await sync()).sent,1);assert.ok(rows.get('exp-owner').payload.deleted);
 assert.equal(rows.get('exp-owner').revision,3);assert.equal(reports.totalCharges(getBand(s,scope)),0);
 assert.equal((await sync()).sent,0);
});
test('an expense-only grant does not disclose report or sales records',()=>{
 const s=fixture(),grant={role:'Comptable',rights:['band.expenses'],farms:{farm:{name:'Ferme',bands:{band:{name:'Bande',arrivalDate:'2026-12-01'}}}}};
 assert.deepEqual(scopesFor(s,[{orgId:'org',status:'accepted',grant}],'owner'),[{scope,kinds:['expense']}]);
});
