'use strict';
const {backupMeta,mutationOf}=require('./model.cjs');
const errorCode=e=>e?.code==='conflict'?'sync-conflict':
 ['invalid','unconfirmed'].includes(e?.code)?'sync-verification-failed':
 e?.code==='local-receipt'?'storage-write-failed':null;
function createBackupSync({auth,backup,onDiagnostic=()=>{},onVerified=()=>{}}){
 let queue=Promise.resolve();
 const serial=work=>{const run=queue.then(work);queue=run.catch(()=>{});return run;};
 function identity(getState,expectedUid){
  const user=auth.getCurrentUser(),state=getState();
  if(!expectedUid||user?.uid!==expectedUid)throw Error('Le compte a changé. Vérifiez le destinataire et réessayez.');
  if(!user.emailVerified||!state?.localProfile||state.session!==state.localProfile.id)throw Error('Compte ou espace local non prêt.');
  return state;
 }
 async function storeReceipt(commit,expectedUid,record,localMutation){
  if(auth.getCurrentUser()?.uid!==expectedUid||record.uid!==expectedUid)throw Error('Le compte a changé. Reconnectez-vous.');
  try{await commit(s=>{
   if(auth.getCurrentUser()?.uid!==expectedUid)throw Error('Le compte a changé. Reconnectez-vous.');
   return {...s,cloudBackupMeta:{...record,localMutation}};
  });}
  catch{throw Object.assign(Error('La sauvegarde existe en ligne, mais son repère n’a pas pu être écrit ici. Vérifiez-la avant de continuer.'),{code:'local-receipt'});}
 }
 async function observed(work){
  try{return await work();}
  catch(e){const event=errorCode(e);if(event)try{onDiagnostic({event,surface:'mobile',release:'unknown'});}catch{}throw e;}
 }
 function flush({getState,commit,expectedUid,automatic=false}){
  return serial(()=>observed(async()=>{
   const state=identity(getState,expectedUid),localMutation=mutationOf(state),previous=backupMeta(state,expectedUid);
   if(automatic&&(state.cloudBackupPreference?.uid!==expectedUid||state.cloudBackupPreference?.enabled!==true||previous===null||
      state.cloudBackupMeta.localMutation===localMutation))return null;
   const record=await backup.save(state,previous,expectedUid);
   await storeReceipt(commit,expectedUid,record,localMutation);
   try{onVerified();}catch{}
   return record;
  }));
 }
 function verify({getState,commit,expectedUid,reconcile=false}){
  return serial(()=>observed(async()=>{
   const state=identity(getState,expectedUid),localMutation=mutationOf(state);
   const result=await backup.verify(state,expectedUid);
   if(auth.getCurrentUser()?.uid!==expectedUid)throw Error('Le compte a changé. Reconnectez-vous.');
   if(mutationOf(getState())!==localMutation)return {matched:false,reason:'local-changed'};
   if(result.matched){
    if(result.meta.uid!==expectedUid)throw Error('Le compte a changé. Reconnectez-vous.');
    if(reconcile)await storeReceipt(commit,expectedUid,result.meta,localMutation);
    try{onVerified();}catch{}
    return {...result,localMutation};
   }
   // A missing or different server copy is a genuine warning only where
   // we previously had proof and have no intentional changes pending.
   if(backupMeta(state,expectedUid)!==null&&state.cloudBackupMeta.localMutation===localMutation){
    try{onDiagnostic({event:'sync-verification-failed',surface:'mobile',release:'unknown'});}catch{}
   }
   return result;
  }));
 }
 return {flush,verify};
}
module.exports={createBackupSync,errorCode};
