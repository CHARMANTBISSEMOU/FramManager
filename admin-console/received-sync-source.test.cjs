'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HOUR,createIntervalReview,reportPdf}=require('./interval-review.cjs');
const {readReceivedHour,runReceivedReview}=require('./received-sync-source.cjs');
const row=(id,at,code='sync-conflict',uid='secretUid')=>({id,ref:{path:'frammanagerSyncDiagnosticOwners/'+uid+'/syncDiagnosticEvents/'+id},data:()=>({event:code,surface:'mobile',release:'unknown',createdAt:{toMillis:()=>at}})});
function dbFactory(records,broken=new Set()){
 return {collectionGroup(name){assert.equal(name,'syncDiagnosticEvents');let from,to,n;
  return {where(field,op,val){assert.equal(field,'createdAt');if(op==='>=')from=+val;else if(op==='<')to=+val;else throw Error();return this;},orderBy(f,dir){assert.equal(f,'createdAt');assert.equal(dir,'asc');return this;},limit(v){assert.equal(v,301);n=v;return this;},async get(){if(broken.has(from))throw Error('missing index');const docs=records.filter(r=>{const at=r.data().createdAt.toMillis();return at>=from&&at<to;}).slice(0,n);return {docs,size:docs.length};}};
 }};
}
function mem(){const data=new Map();return {data,async runTransaction(fn){const next=new Map(data),r=await fn({get:async(k,i)=>structuredClone(next.get(k+'/'+i)),set:(k,i,v)=>next.set(k+'/'+i,structuredClone(v))});data.clear();for(const x of next)data.set(...x);return r;}};}
test('exact closed server-received period and opaque dedup; no uid or raw event id',async()=>{
 const start=HOUR*300,id='a'.repeat(32),other='b'.repeat(32);
 const db=dbFactory([row(id,start),row(id,start+1,'sync-conflict','otherUid'),row(other,start+HOUR)]);
 const result=await readReceivedHour(db,start,start+HOUR);
 assert.equal(result.events.length,1);assert.match(result.events[0].id,/^[a-f0-9]{64}$/);
 assert.ok(!JSON.stringify(result).includes('secretUid'));assert.ok(!JSON.stringify(result).includes('otherUid'));assert.ok(!JSON.stringify(result).includes(id));
 await assert.rejects(readReceivedHour(db,start,start+HOUR-1));
});
test('overflow, unexpected path, malformed code or extra payload reject entire hour',async()=>{
 const start=HOUR*300,now=start+HOUR,id='a'.repeat(32);
 const overflowing=Array.from({length:301},(_,i)=>row(i.toString(16).padStart(32,'0'),start+i));
 await assert.rejects(readReceivedHour(dbFactory(overflowing),start,now));
 await assert.rejects(readReceivedHour(dbFactory([row(id,start,'invalid')]),start,now));
 await assert.rejects(readReceivedHour(dbFactory([{...row(id,start),ref:{path:'other/user/syncDiagnosticEvents/'+id}}]),start,now));
 const doc=row(id,start),original=doc.data;doc.data=()=>({...original(),message:'SECRET'});
 await assert.rejects(readReceivedHour(dbFactory([doc]),start,now));
 await assert.rejects(readReceivedHour(dbFactory([row(id,start),row(id,start,'storage-write-failed')]),start,now));
});
test('default week, earlier signals included, missing hour no all-clear even if old certificate; retry advances once',async()=>{
 let now=HOUR*300;const start=now,store=mem(),review=createIntervalReview({store,now:()=>now,receivedOnly:true});
 const broken=new Set(),records=[row('a'.repeat(32),start),row('b'.repeat(32),start+166*HOUR,'sync-verification-failed')];
 const db=dbFactory(records,broken);
 assert.equal((await review.ensureDefault()).intervalHours,168);
 assert.equal((await runReceivedReview({db,review,now:()=>now})).status,'pas-encore');
 now+=168*HOUR;
 // Previous valid certificate cannot mask a newly failing source read.
 await review.certify(await readReceivedHour(db,start+24*HOUR,now));broken.add(start+24*HOUR);
 let result=await runReceivedReview({db,review,now:()=>now});
 assert.equal(result.complete,false);assert.equal(result.coveredHours,167);assert.equal(result.summary.total,2);
 assert.equal((await review.getSettings()).cursor,start);
 broken.clear();result=await runReceivedReview({db,review,now:()=>now});
 assert.equal(result.complete,true);assert.equal(result.source,'received-sync-events');assert.equal(result.summary.total,2);
 assert.equal((await review.getSettings()).cursor,now);
 assert.match(reportPdf(result).toString(),/non recus, appareils hors ligne/);
 assert.equal((await runReceivedReview({db,review,now:()=>now})).status,'pas-encore');
});
test('configuration revision changes during collection do not certify a different window',async()=>{
 let now=HOUR*300;const review=createIntervalReview({store:mem(),now:()=>now,receivedOnly:true});
 const c=await review.configure({intervalHours:1});now+=HOUR;await review.configure({intervalHours:1});
 assert.equal((await review.run({expectedRevision:c.revision})).status,'configuration-modifiee');
});
