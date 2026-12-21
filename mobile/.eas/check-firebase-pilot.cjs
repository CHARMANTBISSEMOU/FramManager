'use strict';
// A deliberately failing sign-in is read-only: no user is created, no email is
// sent, no Firestore document is written and no configuration value is logged.
async function main() {
 const project = process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
 const key = process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY;
 if (project !== 'frammanager-565e6' || !key) throw Error('Configuration Preview absente ou incorrecte.');
 const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(key), {
  method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email:'nonexistent-' + require('node:crypto').randomUUID() + '@example.invalid',password:'Pilot-Never-A-Real-Password-2026!',returnSecureToken:true}),
  signal:AbortSignal.timeout(12000)
 });
 const j = await r.json();
 if (r.status !== 400 || j?.error?.message !== 'INVALID_LOGIN_CREDENTIALS') throw Error('Le refus générique Firebase est absent. Vérifier le fournisseur e-mail et la protection contre l’énumération, sans publier l’OTA.');
 console.log('Firebase : configuration acceptée et réponse de connexion générique confirmée.');
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
