'use strict';
// Requests authorized by Firestore rules; trusted worker alone changes canonical state.
const HOUR=3600000;
const names={requests:'frammanagerNativeReviewRequests',projections:'frammanagerNativeReviewProjection',control:'frammanagerReviewControl',grants:'frammanagerAdminGrants'};
const uidOk=uid=>typeof uid==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(uid);
const ms=value=>typeof value?.toMillis==='function'?value.toMillis():value instanceof Date?value.getTime():NaN;
const intervalOk=n=>Number.isInteger(n)&&n>=1&&n<=168;
function validConfig(value){
 return value&&intervalOk(value.intervalHours)&&Number.isSafeInteger(value.cursor)&&value.cursor>=0&&value.cursor%HOUR===0&&Number.isSafeInteger(value.revision)&&value.revision>=1;
}
function currentGrant(g,uid,now){return g?.uid===uid&&g.active===true&&g.role==='super-admin'&&ms(g.expiresAt)>now&&Array.isArray(g.capabilities)&&g.capabilities.includes('reviews')&&g.capabilities.includes('reviews.write');}
async function applyNativeReviewRequest({store,uid,now=Date.now}){
 if(!uidOk(uid))return false;
 return store.transaction(async tx=>{
  const req=await tx.get(names.requests,uid);
  if(!req)return false;
  const g=await tx.get(names.grants,uid),old=await tx.get(names.control,'settings');
  const at=ms(req.requestedAt),time=now();
  if(Object.keys(req).length!==2||!intervalOk(req.intervalHours)||!Number.isFinite(at)||at>time||!currentGrant(g,uid,time)){
   tx.delete(names.requests,uid);return false;
  }
  if(old&&!validConfig(old))throw Error('Configuration de revue invalide.');
  // Revision and cursor are exclusively server-generated. Never reset existing cursor.
  const next={intervalHours:req.intervalHours,cursor:old?.cursor??Math.floor(time/HOUR)*HOUR,revision:(old?.revision??0)+1};
  tx.set(names.control,'settings',next);
  tx.set(names.projections,'settings',{intervalHours:next.intervalHours,configured:true});
  tx.delete(names.requests,uid);return true;
 });
}
function firebaseNativeReviewStore(db){return {transaction:fn=>db.runTransaction(t=>fn({
 get:async(c,id)=>(await t.get(db.collection(c).doc(id))).data(),
 set:(c,id,v)=>t.set(db.collection(c).doc(id),v),
 delete:(c,id)=>t.delete(db.collection(c).doc(id))
}))};}
async function applyPendingNativeReviews(db){
 // Bounded query, no raw fields logged. Grant rechecked inside each transaction.
 const rows=await db.collection(names.requests).orderBy('requestedAt','asc').limit(20).get();
 const store=firebaseNativeReviewStore(db);
 for(const row of rows.docs)await applyNativeReviewRequest({store,uid:row.id});
}
module.exports={applyNativeReviewRequest,applyPendingNativeReviews,names};
