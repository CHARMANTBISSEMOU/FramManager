'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createReceiptService,DELAY,MAX_AGE}=require('./notifications-receipts.cjs');
function fakeDb(){
 const rows=new Map();
 const ref=id=>({
  set:async x=>rows.set(id,x),
  update:async x=>rows.set(id,{...rows.get(id),...x}),
  delete:async()=>rows.delete(id),
 });
 const collection={where:(_,op,at)=>({orderBy:()=>({limit:()=>({get:async()=>({
  docs:[...rows].filter(([,x])=>x.checkAfter<=at).map(([id,x])=>({id,data:()=>x,ref:ref(id)}))
 })})})})};
 return {rows,doc:p=>ref(p.split('/').at(-1)),collection:()=>collection};
}
test('attend les reçus, retire uniquement le jeton attendu et ne relance pas le push',async()=>{
 const db=fakeDb(),remote=[],revoked=[];let t=0;
 const service=createReceiptService({db,now:()=>t,revokeToken:async(...x)=>revoked.push(x),
  fetchReceipts:async ids=>{remote.push(ids);return {bad:{status:'error',details:{error:'DeviceNotRegistered'}},ok:{status:'ok'}};}});
 for(const id of ['ok','bad','later'])await service.record(id,{uid:'u',installationId:'device1',token:'expected'});
 assert.deepEqual(await service.poll(),{delivered:0,invalid:0,expired:0});assert.equal(remote.length,0);
 t=DELAY;assert.deepEqual(await service.poll(),{delivered:1,invalid:1,expired:0});
 assert.deepEqual(revoked,[['u','device1','expected']]);assert.deepEqual([...db.rows.keys()],['later']);
 t=MAX_AGE+1;assert.deepEqual(await service.poll(),{delivered:0,invalid:0,expired:1});assert.equal(db.rows.size,0);
});
