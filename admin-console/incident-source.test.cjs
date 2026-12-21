'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {recordPushDelivery,publishClosedPushWindow}=require('./incident-source.cjs');
test('fenêtre fermée, uniquement compteurs d’issue push et pas de réécriture d’une autre source',async()=>{
 const documents=new Map();const start=Date.UTC(2026,11,21,8);
 const db={collection:c=>({doc:id=>c+'/'+id}),runTransaction:fn=>fn({get:async p=>({data:()=>documents.get(p)}),set:(p,v)=>documents.set(p,{...v,...(v.generatedAt?{generatedAt:{toMillis:()=>v.generatedAt.getTime()}}:{})})})};
 assert.equal(await publishClosedPushWindow(db,start+3600000),false);
 await recordPushDelivery(db,3,start+1);
 await recordPushDelivery(db,2,start+2);
 assert.equal(await publishClosedPushWindow(db,start+3600000),true);
 const items=documents.get('frammanagerAdminDiagnostics/summary').rows;
 assert.equal(items.length,5);
 assert.deepEqual(items[0],{event:'push-delivery-unconfirmed',surface:'server',release:'unknown'});
 assert.equal(await publishClosedPushWindow(db,start+3600001),false);
 await assert.rejects(recordPushDelivery(db,{error:'private'}));
});
