'use strict';

const questions=Object.freeze([
 Object.freeze({id:'verification',label:'Je n’ai pas reçu mon lien de confirmation',
  answer:'Vérifiez la boîte de réception et le dossier Spam ou Indésirables de l’adresse utilisée. Cherchez un message de noreply@frammanager-565e6.firebaseapp.com. Ouvrez le lien, puis revenez dans FramManager et appuyez sur « Vérifier mon adresse ». Ne demandez pas un autre lien si le premier est déjà arrivé.'}),
 Object.freeze({id:'password',label:'J’ai oublié mon mot de passe',
  answer:'Sur l’écran de connexion, choisissez « Mot de passe oublié » et indiquez l’adresse du compte. Cherchez le lien de réinitialisation dans la boîte de réception et les indésirables.'}),
 Object.freeze({id:'backup',label:'Comment récupérer mes données sur un autre téléphone ?',
  answer:'Sur l’ancien téléphone, choisissez « Sauvegarder maintenant » et attendez la confirmation. Sur le nouveau, connectez-vous au même compte et appuyez sur « Récupérer sur ce téléphone » avant de créer un espace local. La copie n’inclut pas les photos et les fichiers PDF locaux.'}),
]);
const byId=id=>questions.find(question=>question.id===id)??null;
function answerFor(raw) {
 const message=String(raw??'').slice(0,240).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/\b(mot(s)? de passe|password|reinitialiser|reinitialisation)\b/.test(message))return byId('password');
 if(/\b(spam(s)?|indesirable(s)?|confirmation|confirmer|verification|verifier)\b/.test(message)||
    (/\b(lien|mail|email|e-mail|message)\b/.test(message)&&/\b(recu|arrive|trouv|recevoir|renvoyer|envoye)/.test(message)))return byId('verification');
 if(/\b(sauvegarde|sauvegarder|restaurer|restauration|recuperer)\b/.test(message)||/\b(autre|nouveau) telephone\b/.test(message))return byId('backup');
 return null;
}
module.exports={questions,byId,answerFor};
