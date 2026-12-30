'use strict';
const {backupMeta,mutationOf}=require('./model.cjs');
const resetModel=require('../workspaceReset/model.cjs');
const conflicts=require('./conflict.cjs');
const errorCode=e=>e?.code==='conflict'?'sync-conflict':
 ['invalid','unconfirmed'].includes(e?.code)?'sync-verification-failed':
 e?.code==='local-receipt'?'storage-write-failed':null;
function createBackupSync({auth,backup,publicDirectory,onDiagnostic=()=>{},onVerified=()=>{}}){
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
   if(state.cloudResetPending){if(automatic)return null;throw Error('Réinitialisation interrompue. Terminez-la dans Paramètres avant de sauvegarder.');}
   if(automatic&&(state.cloudBackupPreference?.uid!==expectedUid||state.cloudBackupPreference?.enabled!==true||previous===null||
      state.cloudBackupMeta.localMutation===localMutation))return null;
   let record;
   try{record=await backup.save(state,previous,expectedUid);}
   catch(e){
    if(e?.code!=='conflict'||typeof backup.read!=='function')throw e;
    // A previous write may have succeeded without a local receipt. Adopt it
    // only after reading and comparing the complete snapshot.
    const copy=await backup.read(expectedUid);
    if(auth.getCurrentUser()?.uid!==expectedUid||mutationOf(getState())!==localMutation)throw e;
    if(!copy){
     if(automatic)throw e;
     // Confirmed absence: a creation guarded by exists:false cannot overwrite anything.
     record=await backup.save(state,null,expectedUid);
    }else{
     if(!conflicts.compare(state,copy.state).same)throw e;
     // The canonical comparison tolerates object-key ordering. A complete
     // verification is still the source of the green confirmation.
     const verified=await backup.verify(state,expectedUid);
     if(verified.matched)record=verified.meta;
     else throw e;
    }
   }
   await storeReceipt(commit,expectedUid,record,localMutation);
   try{onVerified();}catch{}
   return record;
  }));
 }
 function verify({getState,commit,expectedUid,reconcile=false}){
  return serial(()=>observed(async()=>{
   const state=identity(getState,expectedUid),localMutation=mutationOf(state);
   if(state.cloudResetPending)throw Error('Réinitialisation en attente de confirmation.');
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
 function inspect({getState,expectedUid}){
  return serial(async()=>{
   const state=identity(getState,expectedUid),localMutation=mutationOf(state);
   if(state.cloudResetPending)throw Error('Réinitialisation en attente.');
   const copy=await backup.read(expectedUid);
   if(auth.getCurrentUser()?.uid!==expectedUid||mutationOf(getState())!==localMutation)throw Error('Les données ont changé. Relancez la comparaison.');
   return copy?{copy,localMutation,...conflicts.compare(state,copy.state),knownRevision:backupMeta(state,expectedUid)===copy.meta.revision}:null;
  });
 }
 function replaceAfterArchive({getState,commit,expectedUid,inspection,saveArchive}){
  return serial(()=>observed(async()=>{
   const state=identity(getState,expectedUid);
   const generation=auth.getSessionVersion?.();
   const guard=()=>{
    const current=identity(getState,expectedUid);
    if(auth.getSessionVersion?.()!==generation||current.cloudResetPending||mutationOf(current)!==inspection.localMutation)
     throw Error('Les données ou le compte ont changé. Relancez la comparaison.');
   };
   guard();
   const copy=await backup.read(expectedUid);
   if(!copy||copy.meta.revision!==inspection.copy.meta.revision||copy.meta.uid!==expectedUid||
       !conflicts.equal(copy.state,inspection.copy.state))throw Error('La copie Firebase a changé. Relancez la comparaison.');
   // User chooses a private folder. Never replace the only online copy
   // without first confirming a complete, readable archive of that copy.
   if(!await saveArchive(conflicts.archive(copy)))return null;
   guard();
   const record=await backup.save(state,copy.meta.revision,expectedUid);
   await storeReceipt(commit,expectedUid,record,inspection.localMutation);
   try{onVerified();}catch{}
   return record;
  }));
 }
 function resetWorkspace({getState,commit,expectedUid,confirmation,operationId,newProfileId,expectedMutation}){
  // Share the same queue as manual/automatic sync. The pending marker is
  // persisted *before* the remote change, so a process crash cannot silently
  // upload the old workspace again.
  const epoch=auth.getSessionVersion?.();
  const account=()=>{if(auth.getSessionVersion?.()!==epoch)throw Error('Le compte a changé. Réessayez.');return auth.getCurrentUser();};
  return serial(async()=>{
   resetModel.validateTarget(getState(),account(),expectedUid,confirmation);
   const locked=await commit(current=>{
    resetModel.validateTarget(current,account(),expectedUid,confirmation);
    if(mutationOf(current)!==expectedMutation)throw Error("Les données ont changé. Confirmez à nouveau.");
    return resetModel.beginReset(current,expectedUid,operationId);
   });
   const pending=locked.cloudResetPending,blank=resetModel.emptyWorkspace(locked,newProfileId);
   if(account()?.uid!==expectedUid)throw Error('Le compte a changé.');
   // Existing owner-only Firestore rules support a revision-conditional
   // replacement. This removes the previous business payload and trailing
   // fragments atomically; a verified empty snapshot remains for this account.
   const remote=await backup.status(expectedUid);
   if(account()?.uid!==expectedUid||remote&&remote.uid!==expectedUid)throw Error('Le compte a changé.');
   // Remove only explicitly published, owner-bound public cards, never another user's.
   for(const org of locked.organisations??[]){
    if(!org.directoryOnlineUid)continue;
    if(org.directoryOnlineUid!==expectedUid||!publicDirectory)throw Error('Retirez d’abord la fiche publique depuis le compte qui l’a publiée.');
    if(account()?.uid!==expectedUid||mutationOf(getState())!==pending.mutation)throw Error('Le compte ou les données ont changé.');
    await publicDirectory.remove(org.id,expectedUid);
   }
   const receipt=await backup.clearWorkspace(blank,remote?.revision??null,expectedUid);
   if(account()?.uid!==expectedUid)throw Error('Le compte a changé. Vos données locales sont conservées.');
   return commit(current=>{
    resetModel.validateTarget(current,account(),expectedUid,confirmation);
    return resetModel.finishReset(current,blank,receipt,pending);
   });
  });
 }
 return {flush,verify,inspect,replaceAfterArchive,resetWorkspace};
}
module.exports={createBackupSync,errorCode};
