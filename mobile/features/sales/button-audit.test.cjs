'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const s=require('./model.cjs');
const row=(id,quantity,unitPrice=10,discount=0)=>({id,quantity,unitPrice,discount});
const b={arrivalDate:'2026-03-01',live:3,saleDrafts:{}};
test('période : toutes les ventes sont déclarées et le solde négatif préservé',()=>{
 const date='2026-03-01',next='2026-03-02',starting=s.saveDraft(s.saveDraft(b,date,[row('d1',1)]),next,[row('d2',3)]);
 const saved=s.saveSalePeriod(starting,{start:date,end:next},s.allDrafts(starting),()=>Math.random().toString());
 assert.equal(saved.live,-1);assert.equal(saved.salesRecords[next].quantity,3);assert.equal(saved.saleDelta,40);assert.equal(Object.keys(saved.saleDrafts).length,0);
 const corrected=s.saveSale(saved,next,[row('d2',1)],'correct');assert.equal(corrected.live,1);assert.equal(corrected.salesRecords[date].quantity,1);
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

test('récupérer les brouillons de toute la bande, même dates éloignées, en une seule action',()=>{
 const original=s.saveSale(b,'2026-03-01',[row('old',1)],'old');
 let draft=s.saveDraft(original,'2026-03-01',[row('old',2)]);
 draft=s.saveDraft(draft,'2026-03-21',[row('second',10,2000)]);
 draft=s.saveDraft(draft,'2026-03-22',[row('incomplete',2,'')]);
 draft=s.saveDraft(draft,'2026-03-23',[row('blank','','','')]);
 draft=s.saveDraft(draft,'2026-03-25',[row('last',3,2400)]);
 let i=0;const result=s.saveAllDrafts(draft,()=>`restore-${++i}`);
 assert.deepEqual(result.saved,['2026-03-01','2026-03-21','2026-03-25']);
 assert.equal(result.failed[0].date,'2026-03-22');assert.deepEqual(result.empty,['2026-03-23']);
 assert.equal(result.band.salesRecords['2026-03-01'].quantity,2);assert.equal(result.band.live,-12);
 assert.equal(result.band.saleDelta,27220);assert.deepEqual(Object.keys(result.band.saleDrafts),['2026-03-22','2026-03-23']);
 assert.equal(draft.live,2);assert.equal(Object.keys(draft.saleDrafts).length,5);
 const again=s.saveAllDrafts(result.band,()=>`restore-${++i}`);assert.equal(again.band,result.band);assert.deepEqual(again.saved,[]);
});

test('cumul journalier : brouillons précédents, date visible et quantités incomplètes sans double compte',()=>{
 const d='2026-03-01',d2='2026-03-02',d3='2026-03-03';
 let band=s.saveSale(b,d,[row('saved',5,100,20)],'saved');
 band=s.saveDraft(band,d,[row('saved',7,100,50)]);
 band=s.saveDraft(band,d2,[row('next',3,200,0),row('incomplete',2,'')]);
 band=s.saveDraft(band,d3,[row('future',100,900)]);
 assert.deepEqual(s.cumulativeSales(band,d),{quantity:7,net:650,provisional:true,incomplete:false,overflow:false});
 assert.deepEqual(s.cumulativeSales(band,d2),{quantity:12,net:1250,provisional:true,incomplete:true,overflow:false});
 assert.deepEqual(s.cumulativeSales(band,d2,{includeDrafts:false}),{quantity:5,net:480,provisional:false,incomplete:false,overflow:false});
 assert.deepEqual(s.cumulativeSales(band,d2,{currentLines:[row('next',4,200,100)]}),{quantity:11,net:1350,provisional:true,incomplete:false,overflow:false});
 assert.equal(band.salesRecords[d].quantity,5);assert.equal(band.saleDrafts[d2].length,2);
 const blank=s.saveDraft(band,d,[row('saved','','','')]);
 assert.deepEqual(s.cumulativeSales(blank,d),{quantity:5,net:480,provisional:true,incomplete:true,overflow:false});
});
