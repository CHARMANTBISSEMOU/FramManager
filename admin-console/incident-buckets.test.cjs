'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {aggregateIncidentBuckets,hourMs,maxEvents,maxBucketRows}=require('./incident-buckets.cjs');
const {summarize}=require('./diagnostics.cjs');
const end=new Date('2026-12-24T12:00:00.000Z');
const make=(h,count=1,event='pdf-failed')=>({hour:new Date(Number(end)+h*hourMs),count,event,surface:'mobile',release:'preview'});
test('borne UTC certifiée exclusive, heure de début comprise, résultats déterministes et sans dates brutes',()=>{
 const sample=[make(-4,100),make(-3,2),make(-2,3,'sync-conflict'),make(-1,1),make(0,100),make(1,200)];
 const opts={windowEnd:end,windowHours:3};
 const result=aggregateIncidentBuckets(sample,opts);
 assert.deepEqual(result,aggregateIncidentBuckets(sample.slice().reverse(),opts));
 assert.notEqual(result.generatedAt,end);
 assert.equal(+result.generatedAt,+end);
 assert.ok(result.rows.every(row=>Object.keys(row).length===3&&!Object.hasOwn(row,'hour')));
 assert.deepEqual(summarize(result.rows),{version:1,total:6,groups:[
  {event:'pdf-failed',surface:'mobile',release:'preview',count:3},
  {event:'sync-conflict',surface:'mobile',release:'preview',count:3},
 ]});
});
test('refuse doublons, champs privés et compteurs non entiers, sans tronquer le total',()=>{
 for(const rows of [[make(-1),make(-1)],[{...make(-1),uid:'secret'}],[{...make(-1),stack:'secret'}],
  [make(-1,1.1)],[make(-1,-1)],[make(-1,1,'libre')],[make(-2,maxEvents),make(-1,1)],
  Array(maxBucketRows+1).fill(make(-1))]){
  assert.throws(()=>aggregateIncidentBuckets(rows,{windowEnd:end}),TypeError);
 }
 assert.equal(aggregateIncidentBuckets([make(-1,maxEvents)],{windowEnd:end}).rows.length,maxEvents);
 assert.throws(()=>aggregateIncidentBuckets([],{windowEnd:new Date(+end+1)}),TypeError);
 assert.throws(()=>aggregateIncidentBuckets([],{windowEnd:end,windowHours:49}),TypeError);
});
test('horodatage Firestore injectable et export vide sans inventer de signal',()=>{
 const ts=n=>({toMillis:()=>n});
 const result=aggregateIncidentBuckets([{...make(-1,0),hour:ts(+end-hourMs)}],{windowEnd:ts(+end),toTimestamp:ts});
 assert.equal(result.generatedAt.toMillis(),+end);
 assert.deepEqual(result.rows,[]);
 assert.throws(()=>aggregateIncidentBuckets([],{windowEnd:end,toTimestamp:()=>ts(+end-hourMs)}),TypeError);
});
