'use strict';
const {backupMeta,mutationOf}=require('../cloudBackup/model.cjs');
const freshFor=24*60*60*1000;
function syncStatus(state,user,configured,now=Date.now()){
 const no=message=>({synced:false,message});
 if(!configured)return no('Sauvegarde en ligne non configurée. Les données restent sur cet appareil.');
 if(!user?.uid)return no('Connectez-vous dans Profil pour accéder à la synchronisation.');
 if(user.emailVerified!==true)return no('Vérifiez votre adresse e-mail pour utiliser la sauvegarde.');
 if(!state?.session||state.session!==state.localProfile?.id)return no('Ouvrez votre espace local pour vérifier sa sauvegarde.');
 const receipt=state?.cloudBackupMeta;
 const time=typeof receipt?.savedAt==='string'?Date.parse(receipt.savedAt):NaN;
 if(backupMeta(state,user.uid)===null||receipt.revision<1||!Number.isFinite(time)||time>now)return no('Aucune sauvegarde confirmée pour ce compte.');
 if(receipt.localMutation!==mutationOf(state))return no('Des modifications locales restent à synchroniser.');
 if(now-time>freshFor)return no('La dernière sauvegarde confirmée date de plus de 24 heures.');
 return {synced:true,message:'Sauvegarde confirmée le '+new Date(time).toLocaleString('fr-FR')+'.'};
}
module.exports={syncStatus};
