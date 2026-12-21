'use strict';
const RESET='Si un compte correspond à cette adresse, vous recevrez un lien de réinitialisation.';
const INVALID='L’adresse ou le mot de passe est incorrect.';
const NETWORK='Impossible de joindre le service de connexion. Réessayez dans un instant.';
const SLOW='Trop de tentatives. Réessayez plus tard.';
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
 let session=null,epoch=0,refresh=null;const watchers=new Set();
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
   throw Object.assign(Error(reply.status===429||code==='TOO_MANY_ATTEMPTS_TRY_LATER'?SLOW:NETWORK),{firebaseCode:code});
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
 async function getIdToken(){
  if(!session)return null;
  if(session.expiresAt>now()+60000)return session.idToken;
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
 async function sendVerification(){
  if(!session)throw Error('Connectez-vous d’abord.');
  const e=epoch,idToken=await getIdToken();
  if(e!==epoch||!idToken)throw Error('Reconnectez-vous.');
  await kit('sendOobCode',{requestType:'VERIFY_EMAIL',idToken});
  return 'Lien de confirmation envoyé. Après confirmation, reconnectez-vous.';
 }
 return {signIn,signUp,requestPasswordReset,getCurrentUser,getIdToken,sendVerification,signOut,subscribe};
}
module.exports={createFirebaseAuth,RESET,INVALID};
