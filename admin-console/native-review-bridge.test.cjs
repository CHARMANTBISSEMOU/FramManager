'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {applyNativeReviewRequest,names}=require('./native-review-bridge.cjs');
const {createIntervalReview,HOUR}=require('./interval-review.cjs');
const n=10*HOUR;
function mem(){
 const map=new Map();return {map,async transaction(fn){
  const staged=new Map(map);const result=await fn({
   get:async(c,id)=>staged.get(c+'/'+id),
   set:(c,id,d)=>staged.set(c+'/'+id,d),
   delete:(c,id)=>staged.delete(c+'/'+id)
  });map.clear();for(const [k,v] of staged)map.set(k,v);return result;
 }};
}
test('trusted application checks grant, preserves cursor, publishes only interval, consumes request',async()=>{
 const store=mem(),put=(c,id,v)=>store.map.set(c+'/'+id,v),get=(c,id)=>store.map.get(c+'/'+id);
 const old={intervalHours:168,cursor:0,revision:4},uid='admin';
 const grant={uid,role:'super-admin',active:true,capabilities:['reviews','reviews.write'],expiresAt:new Date(n+10000)};
 put(names.control,'settings',old);put(names.grants,uid,grant);
 put(names.requests,uid,{intervalHours:24,requestedAt:new Date(n-1)});
 assert.equal(await applyNativeReviewRequest({store,uid,now:()=>n}),true);
 assert.deepEqual(get(names.control,'settings'),{intervalHours:24,cursor:0,revision:5});
 assert.deepEqual(get(names.projections,'settings'),{intervalHours:24,configured:true});
 assert.equal(get(names.requests,uid),undefined);
 assert.equal(await applyNativeReviewRequest({store,uid,now:()=>n}),false);
 put(names.requests,uid,{intervalHours:1,requestedAt:new Date(n-1)});
 put(names.grants,uid,{...grant,active:false});
 assert.equal(await applyNativeReviewRequest({store,uid,now:()=>n}),false);
 assert.equal(get(names.control,'settings').intervalHours,24);
});
test('tampered request cannot set cursor or alter review settings',async()=>{
 const store=mem(),uid='admin';
 store.map.set(names.grants+'/'+uid,{uid,role:'super-admin',active:true,capabilities:['reviews','reviews.write'],expiresAt:new Date(n+10000)});
 store.map.set(names.requests+'/'+uid,{intervalHours:24,requestedAt:new Date(n-1),cursor:99});
 assert.equal(await applyNativeReviewRequest({store,uid,now:()=>n}),false);
 assert.equal(store.map.has(names.control+'/settings'),false);
});
test('default config atomically uses 168h, existing config wins, latest never publishes cursor or IDs',async()=>{
 const store=mem(),review=createIntervalReview({store:{runTransaction:fn=>store.transaction(fn)},now:()=>n});
 assert.equal((await review.ensureDefault()).intervalHours,168);
 await review.configure({intervalHours:2});
 assert.equal((await review.ensureDefault()).intervalHours,2);
 const later=createIntervalReview({store:{runTransaction:fn=>store.transaction(fn)},now:()=>n+2*HOUR});
 await later.certify({hour:n,events:[]});
 const result=await later.run();
 assert.equal(result.complete,false);
 const projection=store.map.get('projection/latest');
 assert.equal(projection.coveredHours,1);
 assert.equal(projection.complete,false);
 assert.ok(!('cursor' in projection)&&!('id' in projection));
});
