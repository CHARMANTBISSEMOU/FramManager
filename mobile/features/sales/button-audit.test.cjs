'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const s=require('./model.cjs');
const row=(id,quantity,unitPrice=10,discount=0)=>({id,quantity,unitPrice,discount});
const b={arrivalDate:'2026-03-01',live:3,saleDrafts:{}};
test('période : un stock insuffisant reste identifiable et ne consomme pas les brouillons',()=>{
 const date='2026-03-01',next='2026-03-02',starting=s.saveDraft(s.saveDraft(b,date,[row('d1',1)]),next,[row('d2',3)]);
 assert.throws(()=>s.saveSalePeriod(starting,{start:date,end:next},s.allDrafts(starting),()=>Math.random().toString()),e=>e.code==='SALE_STOCK'&&e.message.startsWith(next+' : Stock insuffisant'));
 assert.equal(starting.live,3);assert.equal(Object.keys(s.allSales(starting)).length,0);assert.equal(Object.keys(s.allDrafts(starting)).length,2);
});
test('50 lignes : total, remise et quantités cohérents',()=>{
 const r=s.compute(Array.from({length:50},(_,i)=>row(String(i),2,10,1)));
 assert.deepEqual([r.lines.length,r.quantity,r.gross,r.discount,r.net],[50,100,1000,50,950]);
});
test('un total provisoire débordant n’inclut aucune partie de la ligne refusée',()=>{
 const r=s.compute([row('first',1,Number.MAX_SAFE_INTEGER),row('bad',1,1)],{partial:true});
 assert.deepEqual([r.lines.length,r.quantity,r.gross,r.net],[1,1,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]);
});
