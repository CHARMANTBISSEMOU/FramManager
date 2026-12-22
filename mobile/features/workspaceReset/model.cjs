'use strict';
const {initialState}=require('../access/model.cjs');
const {createLocalProfile}=require('../access/local-profile.cjs');
const {mutationOf,pack}=require('../cloudBackup/model.cjs');
const CONFIRM='EFFACER';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
function validateTarget(state,user,uid,confirmation){
 check(confirmation===CONFIRM,'Recopiez EFFACER pour confirmer.');
 check(user?.uid===uid&&user.emailVerified===true,'Connectez-vous au compte Firebase avec une adresse vérifiée.');
 check(!state.cloudWorkspace&&!state.cloudOrganisations&&!state.remoteOrganisations,'Les espaces partagés en ligne ne peuvent pas être réinitialisés ici.');
 check((!state.cloudBackupMeta||state.cloudBackupMeta.uid===uid)&&(!state.cloudResetPending||state.cloudResetPending.uid===uid)&&(!state.cloudBackupPreference||state.cloudBackupPreference.uid===uid),'Ce téléphone est lié à un autre compte Firebase. Reconnectez-vous au compte correspondant.');
 return state;
}
function emptyWorkspace(state,newProfileId){
 const profile=state.localProfile;
 const blank=createLocalProfile(initialState(),profile?.id??newProfileId,profile?.name??'Mon espace');
 if(state.devicePreferences?.textSize)blank.devicePreferences={textSize:state.devicePreferences.textSize};
 // Only identity/accessibility survives; no organisations, stock, chat,
 // requests, trash, formulas, movements or prices from the old workspace.
 pack(blank);
 return blank;
}
function beginReset(state,uid,operationId){
 check(typeof operationId==='string'&&operationId.length>5,'Réinitialisation invalide.');
 return {...state,cloudBackupPreference:{uid,enabled:false},cloudResetPending:{uid,operationId,mutation:mutationOf(state)}};
}
function finishReset(state,blank,receipt,pending){
 check(state.cloudResetPending?.operationId===pending.operationId&&mutationOf(state)===pending.mutation,'Les données ont changé pendant la réinitialisation. Elles sont conservées ici ; relancez la vérification.');
 check(receipt?.uid===pending.uid&&Number.isSafeInteger(receipt.revision)&&receipt.verifiedAt,'Effacement en ligne non confirmé.');
 return {...blank,cloudBackupPreference:{uid:pending.uid,enabled:false},cloudBackupMeta:{...receipt,localMutation:mutationOf(state)+1}};
}
module.exports={CONFIRM,validateTarget,emptyWorkspace,beginReset,finishReset};
