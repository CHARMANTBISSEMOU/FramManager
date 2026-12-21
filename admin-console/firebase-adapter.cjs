'use strict';
const {createAdminHandler}=require('./server.cjs');
const sections=Object.freeze({
 activity:{active24h:'Comptes actifs sur 24 h',signIns24h:'Connexions sur 24 h'},
 organisations:{functional:'Entreprises fonctionnelles',registered:'Entreprises inscrites'},
 users:{active:'Comptes actifs',disabled:'Comptes désactivés'},
 versions:{reportingDevices:'Appareils ayant remonté une version',upToDateDevices:'Appareils à jour'},
 settings:{scopesConfigured:'Périmètres configurés',overridesApplied:'Dérogations appliquées'},
 rules:{activeGlobalGrants:'Habilitations globales actives',reviewsPending:'Revues en attente'},
 audit:{successful7d:'Opérations réussies sur 7 jours',denied7d:'Opérations refusées sur 7 jours'},
});
const safeKey=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const cookieName='__Host-frammanager_admin';
function getCookie(request) {
 const parts=(request.headers.get('cookie')??'').split(';').map(p=>p.trim()).filter(p=>p.startsWith(cookieName+'='));
 if(parts.length!==1)return null;
 const value=parts[0].slice(cookieName.length+1);
 return /^[A-Za-z0-9_.-]{1,8192}$/.test(value)?value:null;
}
function createFirebaseAdapter({auth,db,now=()=>Date.now(),maxAuthAgeMs=3600000}={}){
 if(typeof auth?.verifySessionCookie!=='function'||typeof db?.collection!=='function')throw new TypeError('Firebase Admin Auth et Firestore requis.');
 const databaseDoc=(collection,id)=>db.collection(collection).doc(id).get();
 async function verifySession(request){
  const cookie=getCookie(request);
  if(!cookie)return null;
  let token;
  try{token=await auth.verifySessionCookie(cookie,true);}catch{return null;}
  const age=now()-token?.auth_time*1000;
  if(!safeKey(token?.uid)||token?.frammanagerGlobalAdmin!==true||
     !['phone','totp'].includes(token?.firebase?.sign_in_second_factor)||
     !Number.isFinite(age)||age<0||age>maxAuthAgeMs)return null;
  return {uid:token.uid,revoked:false,mfaVerified:true};
 }
 async function findAdminGrant(uid){
  if(!safeKey(uid))return;
  const d=(await databaseDoc('frammanagerAdminGrants',uid)).data();
  if(!d||d.uid!==uid||typeof d.expiresAt?.toMillis!=='function')return;
  const expiry=d.expiresAt.toMillis();
  if(!Number.isFinite(expiry)||expiry<=now())return;
  return {uid,role:d.role,active:d.active,expiresAt:expiry,capabilities:Array.isArray(d.capabilities)?d.capabilities.filter(id=>Object.hasOwn(sections,id)):[]};
 }
 const functions=Object.fromEntries(Object.entries(sections).map(([id,fields])=>[id,async()=>{
  const d=(await databaseDoc('frammanagerAdminProjections',id)).data();
  if(!d)return {available:false,rows:[]};
  const rows=Object.entries(fields).flatMap(([key,label])=>
    Number.isSafeInteger(d[key])&&d[key]>=0?[{label,value:d[key]}]:[]);
  return {available:rows.length>0,rows};
 }]));
 return createAdminHandler({verifySession,findAdminGrant,functions,now});
}
module.exports={createFirebaseAdapter,cookieName,sections};
