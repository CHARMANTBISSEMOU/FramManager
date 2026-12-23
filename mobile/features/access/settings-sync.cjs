'use strict';
const {mutationOf}=require('../cloudBackup/model.cjs');
const freshFor=5*60*1000;
function syncStatus(state,user,configured,now=Date.now(),proof=null){
 const no=message=>({synced:false,message});
 if(state?.cloudResetPending)return no('Réinitialisation non terminée. Terminez-la avant toute sauvegarde.');
 if(!configured)return no('Sauvegarde en ligne non configurée. Les données restent sur cet appareil.');
 if(!user?.uid)return no('Connectez-vous dans Profil pour accéder à la synchronisation.');
 if(user.emailVerified!==true)return no('Vérifiez votre adresse e-mail pour utiliser la sauvegarde.');
 if(!state?.session||state.session!==state.localProfile?.id)return no('Ouvrez votre espace local pour vérifier sa sauvegarde.');
 if(proof?.pending)return no('Vérification de la copie Firebase en cours…');
 if(proof?.error)return no('La copie Firebase n’a pas pu être vérifiée. Vos données locales sont conservées.');
 if(proof?.reason==='missing')return no('Aucune sauvegarde confirmée sur Firebase pour ce compte.');
 if(proof?.reason==='different')return no('La copie en ligne ne correspond pas à cet appareil. Ouvrez la synchronisation pour vérifier.');
 if(!proof?.matched||proof.meta?.uid!==user.uid)return no('La copie en ligne n’a pas été vérifiée dans cette session.');
 if(proof.localMutation!==mutationOf(state))return no('Des modifications locales restent à synchroniser.');
 const time=Date.parse(proof.meta.verifiedAt), saved=Date.parse(proof.meta.savedAt);
 if(!Number.isSafeInteger(proof.meta.revision)||proof.meta.revision<1||!Number.isFinite(time)||time>now||now-time>freshFor||!Number.isFinite(saved)||saved>now)
  return no('La preuve de sauvegarde est absente ou périmée. Vérifiez la copie en ligne.');
 return {synced:true,message:'Copie Firebase n° '+proof.meta.revision+' vérifiée le '+new Date(time).toLocaleString('fr-FR')+'.'};
}
module.exports={syncStatus};
