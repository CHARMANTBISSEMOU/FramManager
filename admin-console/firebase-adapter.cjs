'use strict';
const {createHash}=require('node:crypto');
const {createAdminHandler}=require('./server.cjs');
const sections=Object.freeze({
 activity:{active24h:'Comptes actifs sur 24 h',active7d:'Comptes actifs sur 7 jours',active30d:'Comptes actifs sur 30 jours',active365d:'Comptes actifs sur 365 jours',signIns24h:'Connexions sur 24 h'},
 organisations:{functional:'Entreprises fonctionnelles',registered:'Entreprises inscrites',farms:'Fermes enregistrées',activeFarms:'Fermes actives',bands:'Bandes enregistrées',activeBands:'Bandes actives'},
 users:{active:'Comptes actifs',disabled:'Comptes désactivés'},
 versions:{reportingDevices:'Appareils ayant remonté une version',upToDateDevices:'Appareils à jour',otherVersionDevices:'Appareils sur une autre version'},
 settings:{scopesConfigured:'Périmètres configurés',overridesApplied:'Dérogations appliquées'},
 rules:{activeGlobalGrants:'Habilitations globales actives',reviewsPending:'Revues en attente'},
 audit:{successful7d:'Opérations réussies sur 7 jours',denied7d:'Opérations refusées sur 7 jours'},
});
const privateCapabilities=new Set(['tickets','tickets.reply','tickets.manage']);
const safeKey=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const cookieName='__Host-frammanager_admin';
function getCookie(request) {
 const parts=(request.headers.get('cookie')??'').split(';').map(p=>p.trim()).filter(p=>p.startsWith(cookieName+'='));
 if(parts.length!==1)return null;
 const value=parts[0].slice(cookieName.length+1);
 return /^[A-Za-z0-9_.-]{1,8192}$/.test(value)?value:null;
}
const exchangeAgeMs=5*60*1000, cookieAgeMs=15*60*1000;
const exchangeReply=(status,setCookie)=>new Response(null,{status,headers:{
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 ...(setCookie?{'Set-Cookie':setCookie}:{})
}});
function exactOrigin(origin){
 if(typeof origin!=='string')throw new TypeError('Origine HTTPS exacte requise.');
 const u=new URL(origin);
 if(u.protocol!=='https:'||u.origin!==origin)throw new TypeError('Origine HTTPS exacte requise.');
 return origin;
}
function createFirebaseAdapter({auth,db,now=()=>Date.now(),maxAuthAgeMs=3600000,sessionOrigin,ticketStore,auditStore,diagnostics,aiKeys,reviewService,controlPilot}={}){
 const origin=sessionOrigin===undefined?null:exactOrigin(sessionOrigin);
 if(origin&&(typeof auth?.verifyIdToken!=='function'||typeof auth?.createSessionCookie!=='function'))
  throw new TypeError('Firebase Admin Auth doit prendre en charge la création des sessions.');
 if(typeof auth?.verifySessionCookie!=='function'||typeof db?.collection!=='function')throw new TypeError('Firebase Admin Auth et Firestore requis.');
 const databaseDoc=(collection,id)=>db.collection(collection).doc(id).get();
 async function verifySession(request){
  const cookie=getCookie(request);
  if(!cookie)return null;
  let token;
  try{token=await auth.verifySessionCookie(cookie,true);}catch{return null;}
  if(!verified(token,maxAuthAgeMs)||!Number.isSafeInteger(token.exp))return null;
  const expiresAt=Math.min(token.exp*1000,token.auth_time*1000+maxAuthAgeMs);
  if(!Number.isSafeInteger(expiresAt)||expiresAt<=now())return null;
  return {uid:token.uid,sessionId:createHash('sha256').update(cookie).digest('hex'),revoked:false,mfaVerified:true,authAt:token.auth_time*1000,expiresAt};
 }
 function verified(token,maxAge){
  const age=now()-token?.auth_time*1000;
  return safeKey(token?.uid)&&token?.frammanagerGlobalAdmin===true&&
   ['phone','totp'].includes(token?.firebase?.sign_in_second_factor)&&
   Number.isSafeInteger(token?.auth_time)&&Number.isFinite(age)&&age>=0&&age<=maxAge;
 }
 async function findAdminGrant(uid){
  if(!safeKey(uid))return;
  const d=(await databaseDoc('frammanagerAdminGrants',uid)).data();
  if(!d||d.uid!==uid||typeof d.expiresAt?.toMillis!=='function')return;
  const expiry=d.expiresAt.toMillis();
  if(!Number.isFinite(expiry)||expiry<=now())return;
  return {uid,role:d.role,active:d.active,expiresAt:expiry,capabilities:Array.isArray(d.capabilities)?d.capabilities.filter(id=>Object.hasOwn(sections,id)||privateCapabilities.has(id)||controlPilot?.available?.includes(id)||(diagnostics&&id==='diagnostics')||(aiKeys&&['ai.keys','ai.keys.write'].includes(id))||(reviewService&&['reviews','reviews.write'].includes(id))):[]};
 }
 const functions=Object.fromEntries(Object.entries(sections).map(([id,fields])=>[id,async()=>{
  const d=(await databaseDoc('frammanagerAdminProjections',id)).data();
  if(!d)return {available:false,rows:[]};
  const rows=Object.entries(fields).flatMap(([key,label])=>
    Number.isSafeInteger(d[key])&&d[key]>=0?[{label,value:d[key]}]:[]);
  return {available:rows.length>0,rows};
 }]));
 if(diagnostics)functions.diagnostics=diagnostics.dashboard;
 const handle=createAdminHandler({verifySession,findAdminGrant,functions,now,ticketStore,auditStore,sessionOrigin:origin,aiKeys,reviewService,controlPilot,diagnosticsPdf:diagnostics?.pdf});
 return async request=>{
  const route=new URL(request.url).pathname;
  if(request.method!=='POST'||!['/api/admin/session','/api/admin/logout'].includes(route)||!origin)return handle(request);
  if(request.headers.get('origin')!==origin)return exchangeReply(403);
  if(route==='/api/admin/logout')return exchangeReply(204,cookieName+'=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict');
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('authorization')??'')?.[1];
  if(!token||token.length>8192)return exchangeReply(403);
  let identity;
  try{identity=await auth.verifyIdToken(token,true);}catch{return exchangeReply(403);}
  if(!verified(identity,Math.min(exchangeAgeMs,maxAuthAgeMs)))return exchangeReply(403);
  try{
   const grant=await findAdminGrant(identity.uid);
   if(!grant||grant.role!=='super-admin'||grant.active!==true||grant.capabilities.length===0)return exchangeReply(403);
   const lifetime=Math.min(cookieAgeMs,grant.expiresAt-now(),maxAuthAgeMs-(now()-identity.auth_time*1000));
   // Firebase Admin accepts session cookies with a minimum lifetime of five minutes.
   if(!Number.isSafeInteger(lifetime)||lifetime<5*60*1000)return exchangeReply(403);
   const cookie=await auth.createSessionCookie(token,{expiresIn:lifetime});
   if(typeof cookie!=='string'||!/^[A-Za-z0-9_.-]{1,8192}$/.test(cookie))return exchangeReply(503);
   return exchangeReply(204,cookieName+'='+cookie+'; Max-Age='+Math.floor(lifetime/1000)+'; Path=/; HttpOnly; Secure; SameSite=Strict');
  }catch{return exchangeReply(503);}
 };
}
module.exports={createFirebaseAdapter,cookieName,sections};
