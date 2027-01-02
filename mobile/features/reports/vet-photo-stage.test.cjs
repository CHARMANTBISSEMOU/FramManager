'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const photo=require('./vet-photo.cjs'),{createPhotoStage,ownerPhotoJobs,materializeOwnerPhoto}=require('./vet-photo-stage.cjs');
const {encodePayload}=require('../sharedWorkspace/records.cjs');
const encode=require('../publicDirectory/vendor/jpeg-encoder.cjs');
const scope={orgId:'org',farmId:'farm',bandId:'band'},date='2026-12-31';
const bytes=new Uint8Array(encode({width:24,height:24,data:new Uint8Array(24*24*4).fill(155)},80).data);
const b64=photo.compress(bytes),args={scope,date,id:'photo-test-1',actor:'owner-local-vet-photo-123',source:'fixture',size:bytes.length,width:24,height:24};
function storage(){
 const raw=new Map(),cache=new Map();let fail=false,codecCalls=0;
 const key=x=>x.parts.join('/');
 const files={header:async()=>bytes.slice(0,8),copyRaw:async(loc,source,size)=>{assert.equal(size,bytes.length);raw.set(key(loc),bytes)},readCompressed:async loc=>cache.get(key(loc)),readRaw:async loc=>raw.get(key(loc)),writeCompressed:async(loc,s)=>{if(fail)throw Error('écriture fictive interrompue');cache.set(key(loc),s)},dropRaw:async loc=>raw.delete(key(loc)),rawUri:async loc=>'file://private/'+key(loc)};
 return {raw,cache,files,fail:v=>fail=v,make:()=>createPhotoStage({files,compress:async b=>{assert.equal(b,bytes);codecCalls++;return b64;}}),calls:()=>codecCalls};
}
test('local capture stores private original without waiting for codec, restart and concurrent prepare reuse confirmed compressed bytes',async()=>{
 const io=storage();let stage=io.make();
 const ref=await stage.stage(args);
 assert.equal(io.raw.size,1);assert.equal(io.calls(),0);assert.equal(io.cache.size,0);
 assert.match(await stage.preview(scope,date,ref),/^file:/);
 assert(!encodePayload('report',date,{products:[{id:'row',...ref}]}).includes('photoPending'));
 stage=io.make();
 const encoded=await Promise.all([stage.prepare(scope,date,ref),stage.prepare(scope,date,ref)]);
 assert.deepEqual(encoded,[b64,b64]);assert.equal(io.calls(),1);assert.equal(io.raw.size,0);
 stage=io.make();assert.equal(await stage.prepare(scope,date,ref),b64);assert.equal(io.calls(),1);
});
test('interrupted compression cache write preserves original for later retry',async()=>{
 const io=storage(),stage=io.make();const ref=await stage.stage(args);io.fail(true);
 await assert.rejects(stage.prepare(scope,date,ref),/interrompue/);
 assert.equal(io.raw.size,1);assert.equal(io.cache.size,0);io.fail(false);
 assert.equal(await io.make().prepare(scope,date,ref),b64);assert.equal(io.raw.size,0);
});
test('huge or unrecognized inputs reject before raw write',async()=>{
 const io=storage(),stage=io.make();
 await assert.rejects(stage.stage({...args,size:photo.MAX_INPUT_BYTES+1}),/32 Mo/);
 await assert.rejects(stage.stage({...args,width:10000,height:10000}),/grande/);
 await assert.rejects(createPhotoStage({files:{...io.files,header:async()=>new Uint8Array(8)}}).stage(args),/JPEG ou PNG/);
 assert.equal(io.raw.size,0);assert.equal(io.calls(),0);
});
test('owner background materialization applies only correct actor and photo, keeps revision and outbox identity',async()=>{
 const io=storage(),ref=await io.make().stage(args),row={id:'vet-1',name:'',...ref};
 const entry={products:[row],deaths:1,date,revision:2};
 const band={id:'band',reports:{[date]:entry},reportDrafts:{[date]:entry},localOutbox:[{id:'stable-op',kind:'report',key:date,payload:entry}]};
 const state={session:'local-vet-photo-123',organisations:[{id:'org',owner:'local-vet-photo-123',farms:[{id:'farm',bands:[band]}]}]};
 assert(photo.hasPendingLocalPhotos(state));const jobs=ownerPhotoJobs(state);assert.equal(jobs.length,1);
 assert.strictEqual(materializeOwnerPhoto({...state,session:'local-other-user'},jobs[0],b64).organisations,state.organisations);
 const result=materializeOwnerPhoto(state,jobs[0],b64);const next=result.organisations[0].farms[0].bands[0];
 assert(!photo.hasPendingLocalPhotos(result));assert.equal(next.reports[date].revision,2);assert.equal(next.reports[date].products[0].photoB64,b64);assert.equal(next.localOutbox[0].id,'stable-op');assert.equal(next.reports[date].deaths,1);
 assert.strictEqual(materializeOwnerPhoto(result,jobs[0],b64),result);
});
