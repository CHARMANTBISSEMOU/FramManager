'use strict';
const {backupMeta,mutationOf}=require('./model.cjs');
function createBackupSync({auth,backup}){
 let queue=Promise.resolve();
 const serial=work=>{const run=queue.then(work);queue=run.catch(()=>{});return run;};
 function flush({getState,commit,automatic=false}){
  return serial(async()=>{
   const user=auth.getCurrentUser(), state=getState();
   if(!user?.emailVerified||state?.session!==state?.localProfile?.id||!state.localProfile)throw Error('Compte ou espace local non prêt.');
   const localMutation=mutationOf(state), previous=backupMeta(state,user.uid);
   if(automatic&&(state.cloudBackupPreference?.uid!==user.uid||state.cloudBackupPreference?.enabled!==true||previous===null||
      state.cloudBackupMeta.localMutation===localMutation))return null;
   const record=await backup.save(state,previous);
   if(auth.getCurrentUser()?.uid!==record.uid)throw Error('Le compte a changé. Reconnectez-vous.');
   try{await commit(s=>({...s,cloudBackupMeta:{...record,localMutation}}));}
   catch{throw Error('La sauvegarde existe en ligne, mais son repère n’a pas pu être écrit ici. Vérifiez-la avant de continuer.');}
   return record;
  });
 }
 return {flush};
}
module.exports={createBackupSync};
