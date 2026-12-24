'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {cycle,decodeReport}=require('./spark-scheduled-review.cjs');
const end=Date.UTC(2026,11,24,12),hour=3600000,doc='projects/demo-frammanager/databases/(default)/documents',i=integerValue=>({integerValue:String(integerValue)}),s=stringValue=>({stringValue});
test('Revue planifiée : fenêtre fermée sans chevauchement, zéro signal non garanti, et relecture du reçu',async()=>{
 let published=null,commits=0;const calls=[];
 const client={doc,login:async()=>{},call:async(path,body)=>{
  calls.push({path,body});
  if(path.includes('ReviewSettings'))return {fields:{intervalHours:i(2)}};
  if(path===':runQuery')return [];
  if(path===':commit'){commits++;assert.equal(body.writes.length,2);published={fields:body.writes[1].update.fields,updateTime:'fake'};return {};}
  if(path.includes('ScheduledReports'))return published;
  throw Error('not expected');
 }};
 let r=await cycle({client,adminUid:'admin',now:()=>end+123});assert.equal(r.status,'published');assert.equal(r.end,end);assert.equal(commits,1);assert.equal(r.events,0);
 assert.match(decodeReport(published).status,/couverture réelle non garantie/);
 assert.equal((await cycle({client,adminUid:'admin',now:()=>end+hour})).status,'not-due');assert.equal(commits,1);
 assert.equal((await cycle({client,adminUid:'admin',now:()=>end+3*hour})).end,end+2*hour);assert.equal(commits,2);
 assert(calls.filter(x=>x.path===':runQuery').every(c=>c.body.structuredQuery.where.fieldFilter.value.booleanValue===true));
});
test('Refus de rapport incohérent',()=>{
 assert.throws(()=>decodeReport({fields:{start:i(end-hour),end:i(end),events:i(7),enabled:i(1),scanned:i(1),complete:{booleanValue:true},'sync-verification-failed':i(0),'sync-conflict':i(1),'storage-write-failed':i(0)}}),/incohérent/);
});
