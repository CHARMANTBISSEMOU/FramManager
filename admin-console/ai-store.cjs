'use strict';

const COLLECTION='frammanagerAiKeyMetadata', CONTROL='frammanagerAiControl', AUDIT='frammanagerAiAudit';
const safeId=/^[A-Za-z0-9_-]{1,128}$/;
const actions=new Set(['ai.key.reserve','ai.key.failed','ai.key.add','ai.key.test','ai.key.test.failed','ai.key.test.ok','ai.key.model','ai.key.activate','ai.key.disable','ai.key.removing','ai.key.delete','ai.key.assign']);
const forbidden=()=>Object.assign(new Error('Accès non autorisé.'),{status:403});
function createAiStore(db,{now=Date.now}={}){
 const keys=db.collection(COLLECTION),audit=db.collection(AUDIT),control=db.collection(CONTROL);
 async function authorize(tx,info){
  const {actor,action,at}=info;
  if(!safeId.test(actor??'')||!actions.has(action)||!Number.isSafeInteger(at))throw forbidden();
  const grant=(await tx.get(db.collection('frammanagerAdminGrants').doc(actor))).data();
  if(grant?.role!=='super-admin'||grant.active!==true||grant.uid!==actor||!(grant.expiresAt?.toMillis?.()>now())||
     !grant.capabilities?.includes('ai.keys')||!grant.capabilities?.includes('ai.keys.write'))throw forbidden();
 }
 const audited=(tx,info,id)=>tx.create(audit.doc(),{actorUid:info.actor,action:info.action,keyId:id,createdAt:new Date(info.at)});
 const counter=control.doc('key-count');
 const validCount=row=>row===undefined?0:Number.isSafeInteger(row.count)&&row.count>=0?row.count:NaN;
 return {
  list:async limit=>(await keys.orderBy('createdAt','desc').limit(limit).get()).docs.map(x=>({...x.data(),id:x.id})),
  get:async id=>{const snap=await keys.doc(id).get();return snap.exists?{...snap.data(),id:snap.id}:undefined;},
  reserve:(record,info,limit)=>db.runTransaction(async tx=>{
   await authorize(tx,info);
   const count=validCount((await tx.get(counter)).data());
   if(!Number.isSafeInteger(count)||count>=limit)throw Object.assign(new Error('Nombre maximal de clés atteint.'),{status:429});
   tx.create(keys.doc(record.id),record);
   tx.set(counter,{count:count+1});
   audited(tx,info,record.id);
  }),
  mutate:(id,info,fn)=>db.runTransaction(async tx=>{
   await authorize(tx,info);
   const ref=keys.doc(id),old=(await tx.get(ref)).data(),record=fn(old?{...old,id}:undefined);
   if(!record||record.id!==id)throw new Error('Configuration IA incohérente.');
   tx.set(ref,record);audited(tx,info,id);return record;
  }),
  remove:(id,info)=>db.runTransaction(async tx=>{
   await authorize(tx,info);
   const ref=keys.doc(id),old=(await tx.get(ref)).data();
   if(!old)return;
   if(old.state!=='deleting')throw forbidden();
   const count=validCount((await tx.get(counter)).data()),purposesRef=control.doc('purposes'),purposes=(await tx.get(purposesRef)).data()??{};
   if(!Number.isSafeInteger(count)||count<1)throw new Error('Configuration IA incohérente.');
   tx.delete(ref);tx.set(counter,{count:count-1});tx.set(purposesRef,Object.fromEntries(Object.entries(purposes).filter(([k,v])=>['incidents','avicole'].includes(k)&&v!==id)));audited(tx,info,id);
  }),
  readPurposes:async()=>{const value=(await control.doc('purposes').get()).data()??{};return Object.fromEntries(['incidents','avicole'].filter(k=>/^[a-f0-9]{32}$/.test(value[k]??'')).map(k=>[k,value[k]]));},
  assignPurpose:(id,purpose,info)=>db.runTransaction(async tx=>{
   await authorize(tx,info);
   if(!/^[a-f0-9]{32}$/.test(id??'')||!['incidents','avicole'].includes(purpose))throw forbidden();
   const row=(await tx.get(keys.doc(id))).data(),ref=control.doc('purposes'),old=(await tx.get(ref)).data()??{};
   if(row?.state!=='ready'||row.active!==true||row.lastTestStatus!=='ok'||typeof row.model!=='string'||!row.catalog?.includes(row.model))throw Object.assign(Error('Clé active requise.'),{status:409});
   if(Object.keys(old).some(k=>!['incidents','avicole'].includes(k)||!(/^[a-f0-9]{32}$/.test(old[k]??''))))throw Error('Affectations IA incohérentes.');
   tx.set(ref,{...old,[purpose]:id});audited(tx,info,id);
  }),
  reserveInference:(keyId,{dailyLimit=4,minGapMs=15*60000,windowEnd}={})=>db.runTransaction(async tx=>{
   if(!Number.isSafeInteger(windowEnd)||!/^[a-f0-9]{32}$/.test(keyId??'')||!Number.isSafeInteger(dailyLimit)||dailyLimit<1||dailyLimit>24||!Number.isSafeInteger(minGapMs)||minGapMs<15*60000)throw forbidden();
   const record=(await tx.get(keys.doc(keyId))).data();
   if(!record||record.state!=='ready'||record.active!==true||record.lastTestStatus!=='ok')return false;
   const current=now(), day=new Date(current).toISOString().slice(0,10);
   const ref=control.doc('analysis-budget'),p=(await tx.get(ref)).data();
   if(p&&(!Number.isSafeInteger(p.used)||p.used<0||!Number.isSafeInteger(p.lastAt)))throw new Error('Budget IA incohérent.');
   const used=p?.day===day?p.used:0;
   if(windowEnd>current||windowEnd<current-48*60*60000||used>=dailyLimit||(p&&(current-p.lastAt<minGapMs||windowEnd<=(p.lastWindowEnd??0))))return false;
   tx.set(ref,{day,used:used+1,lastAt:current,lastWindowEnd:windowEnd});return true;
  })
 };
}
module.exports={createAiStore};
