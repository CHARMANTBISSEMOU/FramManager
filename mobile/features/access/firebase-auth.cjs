'use strict';
const RESET='Si un compte correspond à cette adresse, vous recevrez un lien de réinitialisation.';
const INVALID='L’adresse ou le mot de passe est incorrect.';
const NETWORK='Impossible de joindre le service de connexion. Réessayez dans un instant.';
const SLOW='Trop de tentatives. Réessayez plus tard.';
const VERIFY_SENT='Lien envoyé. Vérifiez votre boîte de réception et les indésirables, puis appuyez sur « Vérifier mon adresse ».';
const VERIFY_WAIT='Attendez avant de demander un nouveau lien. Regardez aussi dans les indésirables ou vérifiez votre adresse sans renvoyer d’e-mail.';
const VERIFY_THROTTLED='Firebase limite temporairement les renvois. Vérifiez votre boîte de réception et les indésirables : le premier lien peut déjà être arrivé.';
const VERIFY_UNCERTAIN='L’envoi du lien n’a pas pu être confirmé. Vérifiez votre boîte de réception et les indésirables avant de réessayer.';
const VERIFY_COOLDOWN_MS=60_000, VERIFY_THROTTLE_MS=5*60_000;
const CREATE='La création n’a pas abouti. Si vous avez déjà un compte, connectez-vous ou utilisez Mot de passe oublié.';
const badLogin=['INVALID_LOGIN_CREDENTIALS','INVALID_PASSWORD','EMAIL_NOT_FOUND','USER_DISABLED','MFA_REQUIRED'];
function emailAddress(raw){
 const email=String(raw??'').trim();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Entrez une adresse e-mail valide.');
 return email;
}
function createFirebaseAuth({projectId,apiKey,fetchImpl=globalThis.fetch,emulatorOrigin,now=Date.now}={}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||!/^[a-z0-9_-]+$/i.test(apiKey??'')||typeof fetchImpl!=='function')throw Error('Connexion en ligne non configurée.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):[1-9][0-9]{1,4}$/.test(emulatorOrigin))throw Error('Adresse de l’émulateur Firebase invalide.');
 const origin=service=>emulatorOrigin?emulatorOrigin+'/'+service:'https://'+service;
 let session=null,epoch=0,refresh=null;const watchers=new Set(),verificationByUid=new Map();
 function emit(){for(const f of watchers)try{f();}catch{}}
 function subscribe(fn){watchers.add(fn);return ()=>watchers.delete(fn);}
 function signOut(){epoch++;session=null;refresh=null;emit();}
 async function post(service,path,body,form=false){
  let reply,data;
  try{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
   try{
    reply=await fetchImpl(origin(service)+path+'?key='+encodeURIComponent(apiKey),{method:'POST',signal:controller.signal,
     headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json','X-Firebase-Locale':'fr'},
     body:form?Object.entries(body).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&'):JSON.stringify(body)});
    data=await reply.json();
   }finally{clearTimeout(timer);}
  }catch{throw Error(NETWORK);}
  if(!reply.ok){
   const code=String(data?.error?.message??'').split(/[ :]/)[0];
   throw Object.assign(Error(reply.status===429||code==='TOO_MANY_ATTEMPTS_TRY_LATER'?SLOW:NETWORK),{firebaseCode:code,httpStatus:reply.status});
  }
  return data;
 }
 const kit=(path,body)=>post('identitytoolkit.googleapis.com','/v1/accounts:'+path,body);
 function tokens(uid,idToken,refreshToken,expiresIn){
  const seconds=Number(expiresIn);
  if(typeof uid!=='string'||!uid||typeof idToken!=='string'||!idToken||typeof refreshToken!=='string'||!refreshToken||!Number.isFinite(seconds)||seconds<=0)throw Error(NETWORK);
  return {uid,idToken,refreshToken,expiresAt:now()+seconds*1000};
 }
 const getCurrentUser=()=>session?{uid:session.uid,email:session.email,emailVerified:session.emailVerified}:null;
 async function login(rawEmail,password,signup){
  const email=emailAddress(rawEmail);
  if(typeof password!=='string'||!password.length||password.length>4096)throw Error('Entrez votre mot de passe.');
  if(signup&&password.length<8)throw Error('Choisissez au moins 8 caractères.');
  signOut();const e=epoch;
  try{
   const a=await kit(signup?'signUp':'signInWithPassword',{email,password,returnSecureToken:true});
   if(a.mfaPendingCredential)throw Error('La seconde vérification doit être effectuée depuis le portail de connexion.');
   const pending=tokens(a.localId,a.idToken,a.refreshToken,a.expiresIn);
   const lookup=await kit('lookup',{idToken:pending.idToken});
   if(e!==epoch)throw Error('Cette connexion a été annulée.');
   const verified=lookup.users?.find(x=>x.localId===pending.uid);
   if(!verified)throw Error(NETWORK);
   session={...pending,email:verified.email??a.email??email,emailVerified:verified.emailVerified===true};
   emit();return getCurrentUser();
  }catch(error){
   if(signup&&['EMAIL_EXISTS','WEAK_PASSWORD','OPERATION_NOT_ALLOWED'].includes(error.firebaseCode))throw Error(CREATE);
   if(!signup&&badLogin.includes(error.firebaseCode))throw Error(INVALID);
   throw Error(error.message);
  }
 }
 const signIn=(email,password)=>login(email,password,false);
 const signUp=(email,password)=>login(email,password,true);
 async function requestPasswordReset(rawEmail){
  const email=emailAddress(rawEmail);
  try{await kit('sendOobCode',{requestType:'PASSWORD_RESET',email});}
  catch(e){
   if(!['EMAIL_NOT_FOUND','USER_NOT_FOUND','USER_DISABLED','TOO_MANY_ATTEMPTS_TRY_LATER'].includes(e.firebaseCode)&&e.message!==SLOW)throw Error(NETWORK);
  }
  return RESET;
 }
 async function getIdToken({force=false}={}){
  if(!session)return null;
  if(!force&&session.expiresAt>now()+60000)return session.idToken;
  if(refresh?.epoch===epoch)return refresh.promise;
  const requestEpoch=epoch,previous=session;
  const promise=(async()=>{
   let a;
   try{a=await post('securetoken.googleapis.com','/v1/token',{grant_type:'refresh_token',refresh_token:previous.refreshToken},true);}
   catch(e){
    if(requestEpoch!==epoch)return null;
    if(['TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_REFRESH_TOKEN','INVALID_GRANT'].includes(e.firebaseCode)){signOut();return null;}
    throw Error(e.message);
   }
   if(requestEpoch!==epoch)return null;
   if(a.user_id!==previous.uid||(!emulatorOrigin&&a.project_id!==projectId)){signOut();return null;}
   session={...tokens(a.user_id,a.id_token,a.refresh_token,a.expires_in),email:previous.email,emailVerified:previous.emailVerified};
   return session.idToken;
  })();
  refresh={epoch:requestEpoch,promise};
  try{return await promise;}finally{if(refresh?.promise===promise)refresh=null;}
 }
 function verificationState(){
  const info=session&&verificationByUid.get(session.uid);
  return {pending:info?.pending===true,availableAt:info?.availableAt??0};
 }
 async function sendVerification(){
  if(!session)throw Error('Connectez-vous d’abord.');
  if(session.emailVerified)return 'Cette adresse est déjà confirmée.';
  const {uid}=session,e=epoch;
  const previous=verificationByUid.get(uid);
  if(previous?.pending||previous?.availableAt>now())throw Error(VERIFY_WAIT);
  for(const [key,value] of verificationByUid){
   if(!value.pending&&value.availableAt<=now())verificationByUid.delete(key);
  }
  const info={pending:true,availableAt:now()+VERIFY_COOLDOWN_MS};
  verificationByUid.set(uid,info);emit();
  try{
   const idToken=await getIdToken();
   if(e!==epoch||!idToken)throw Error('Reconnectez-vous.');
   try{await kit('sendOobCode',{requestType:'VERIFY_EMAIL',idToken});}
   catch(error){
    if(e!==epoch)throw Error('La connexion a changé. Vérifiez le compte affiché.');
    if(error.httpStatus===429||['TOO_MANY_ATTEMPTS_TRY_LATER','QUOTA_EXCEEDED'].includes(error.firebaseCode)){
     info.availableAt=now()+VERIFY_THROTTLE_MS;
     throw Error(VERIFY_THROTTLED);
    }
    throw Error(VERIFY_UNCERTAIN);
   }
   if(e!==epoch)throw Error('La connexion a changé. Vérifiez le compte affiché.');
   return VERIFY_SENT;
  }finally{
   info.pending=false;
   info.availableAt=Math.max(info.availableAt,now()+VERIFY_COOLDOWN_MS);
   emit();
  }
 }
 async function recheckVerification(){
  if(!session)throw Error('Connectez-vous d’abord.');
  const {uid}=session,e=epoch;
  const idToken=await getIdToken();
  if(e!==epoch||!idToken)throw Error('Reconnectez-vous.');
  const lookup=await kit('lookup',{idToken});
  const account=lookup.users?.find(x=>x.localId===uid);
  if(e!==epoch||session?.uid!==uid||!account)throw Error('Reconnectez-vous.');
  if(account.emailVerified!==true)return false;
  // Never reuse a refresh begun before the verification lookup completed.
  if(refresh?.epoch===e){
   const prior=await refresh.promise;
   if(!prior||e!==epoch||session?.uid!==uid)throw Error('Reconnectez-vous.');
  }
  const renewed=await getIdToken({force:true});
  if(!renewed||e!==epoch||session?.uid!==uid)throw Error('Reconnectez-vous.');
  session={...session,email:account.email??session.email,emailVerified:true};
  emit();return true;
 }
 return {signIn,signUp,requestPasswordReset,getCurrentUser,getSessionVersion:()=>epoch,getIdToken,sendVerification,verificationState,recheckVerification,signOut,subscribe};
}
module.exports={createFirebaseAuth,RESET,INVALID,VERIFY_SENT,VERIFY_WAIT,VERIFY_THROTTLED,VERIFY_COOLDOWN_MS,VERIFY_THROTTLE_MS};
