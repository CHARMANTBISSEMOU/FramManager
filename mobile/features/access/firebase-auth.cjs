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
const MFA_TTL_MS=5*60_000,MFA_EXPIRED='La seconde vérification a expiré. Recommencez la connexion.', MFA_INVALID='Code incorrect ou expiré. Utilisez le code actuel de votre authentificateur.', MFA_UNSUPPORTED='Ce compte utilise une seconde vérification non prise en charge ici. Contactez le support.';
const CREATE='La création n’a pas abouti. Si vous avez déjà un compte, connectez-vous ou utilisez Mot de passe oublié.';
const badLogin=['INVALID_LOGIN_CREDENTIALS','INVALID_PASSWORD','EMAIL_NOT_FOUND','USER_DISABLED','MFA_REQUIRED'];
function emailAddress(raw){
 const email=String(raw??'').trim();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Entrez une adresse e-mail valide.');
 return email;
}
// The Secure Token REST endpoint can return the numeric Google project number
// rather than the human-readable Firebase ID. In that case check the audience,
// issuer and subject of the ID token returned by the trusted HTTPS endpoint.
// Firebase itself validates the token signature for all protected operations.
function matchesRefreshProject(response,projectId,uid){
 if(response?.project_id===projectId)return true;
 const n=response?.project_id;
 if(typeof n!=='string'||!/^\d{1,30}$/.test(n))return false;
 const parts=String(response.id_token??'').split('.');
 if(parts.length!==3||!parts[1]||parts[1].length>65536||!/^[A-Za-z0-9_-]+$/.test(parts[1]))return false;
 try{
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let bits=0,acc=0,raw='';
  for(const ch of parts[1]){acc=(acc<<6)|alphabet.indexOf(ch);bits+=6;if(bits>=8){bits-=8;raw+=String.fromCharCode((acc>>bits)&255);}}
  const claims=JSON.parse(raw);
  return claims?.aud===projectId&&claims.iss==='https://securetoken.google.com/'+projectId&&claims.sub===uid;
 }catch{return false;}
}
function createFirebaseAuth({projectId,apiKey,fetchImpl=globalThis.fetch,emulatorOrigin,now=Date.now,sessionStore}={}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||!/^[a-z0-9_-]+$/i.test(apiKey??'')||typeof fetchImpl!=='function')throw Error('Connexion en ligne non configurée.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):[1-9][0-9]{1,4}$/.test(emulatorOrigin))throw Error('Adresse de l’émulateur Firebase invalide.');
 const origin=service=>emulatorOrigin?emulatorOrigin+'/'+service:'https://'+service;
 let session=null,cachedUid=null,epoch=0,refresh=null,mfa=null,mfaTimer=null;const watchers=new Set(),verificationByUid=new Map();
 function emit(){for(const f of watchers)try{f();}catch{}}
 function subscribe(fn){watchers.add(fn);return ()=>watchers.delete(fn);}
 function clearMfa(){if(mfaTimer!==null)clearTimeout(mfaTimer);mfaTimer=null;mfa=null;}
 let storeTail=Promise.resolve(),restoring=null,restoreDone=!sessionStore,restoreState=sessionStore?'pending':'unavailable';
 function enqueueStore(task){
  if(!sessionStore)return Promise.resolve();
  const next=storeTail.then(task);
  storeTail=next.catch(()=>{});
  return next;
 }
 async function saveSession(value,e){
  if(!sessionStore)return;
  try{
   await enqueueStore(async()=>{if(e===epoch&&session===value)await sessionStore.write(JSON.stringify({version:1,projectId,uid:value.uid,refreshToken:value.refreshToken}));});
   if(e===epoch&&restoreState!=='saved'){restoreState='saved';emit();}
  }catch{
   // Failure must not expose the token or pretend it will survive a restart.
   if(e===epoch){restoreState='storage-error';emit();}
  }
 }
 function signOut(){
  const e=++epoch;session=null;cachedUid=null;refresh=null;clearMfa();restoreDone=true;restoreState=sessionStore?'signed-out':'unavailable';emit();
  return enqueueStore(async()=>{await sessionStore.clear();}).catch(()=>{
   if(e===epoch){restoreState='storage-error';emit();}throw Error('La déconnexion locale est effectuée mais le stockage sécurisé n’a pas pu être effacé. Réessayez avant de quitter.');
  });
 }
 const sessionRecoveryState=()=>restoreState;
 async function maintainSession(){
  if(session){
   await getIdToken();
   if(session&&restoreState==='storage-error')await saveSession(session,epoch);
   return getCurrentUser();
  }
  return restoreSession();
 }
 async function restoreSession(){
  if(restoreDone||session||!sessionStore)return getCurrentUser();
  if(restoring)return restoring;
  const e=epoch;
  restoreState='pending';emit();
  const task=(async()=>{
   try{
    const raw=await enqueueStore(()=>sessionStore.read());
    if(e!==epoch||session)return null;
    if(!raw){restoreDone=true;restoreState='signed-out';return null;}
    let saved;try{saved=JSON.parse(raw);}catch{}
    if(saved?.version!==1||saved.projectId!==projectId||typeof saved.uid!=='string'||!saved.uid||
       typeof saved.refreshToken!=='string'||!saved.refreshToken||saved.refreshToken.length>16384){
     await signOut();return null;
    }
    cachedUid=saved.uid;emit(); // local cache only; never an authenticated Firebase identity
    let refreshed;
    try{refreshed=await post('securetoken.googleapis.com','/v1/token',{grant_type:'refresh_token',refresh_token:saved.refreshToken},true);}
    catch(error){
     if(e!==epoch)return null;
     if(['TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_REFRESH_TOKEN','INVALID_GRANT'].includes(error.firebaseCode)){await signOut();return null;}
     restoreState='offline';return null;
    }
    if(e!==epoch)return null;
    if(refreshed.user_id!==saved.uid||(!emulatorOrigin&&!matchesRefreshProject(refreshed,projectId,saved.uid))){await signOut();return null;}
    const pending=tokens(refreshed.user_id,refreshed.id_token,refreshed.refresh_token,refreshed.expires_in);
    // Save a rotated credential before the lookup, which can fail offline.
    // The returned UID and project have already been checked; no session is
    // exposed until the account lookup succeeds.
    await enqueueStore(async()=>{
     if(e===epoch)await sessionStore.write(JSON.stringify({version:1,projectId,uid:pending.uid,refreshToken:pending.refreshToken}));
    });
    if(e!==epoch)return null;
    let account;
    try{account=await kit('lookup',{idToken:pending.idToken});}
    catch(error){
     if(e!==epoch)return null;
     if(['INVALID_ID_TOKEN','TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND'].includes(error.firebaseCode)){await signOut();return null;}
     restoreState='offline';return null;
    }
    if(e!==epoch)return null;
    const verified=account.users?.find(x=>x.localId===pending.uid);
    if(!verified||typeof verified.email!=='string'){await signOut();return null;}
    session={...pending,email:verified.email,emailVerified:verified.emailVerified===true};
    restoreDone=true;restoreState='saved';
    return e===epoch?getCurrentUser():null;
   }catch(error){
    if(e===epoch){restoreState=error.message===NETWORK?'offline':'storage-error';}
    return null;
   }finally{emit();}
  })();
  restoring=task;
  try{return await task;}finally{if(restoring===task)restoring=null;}
 }
 function mfaChallenge(){
  if(mfa&&now()>=mfa.expiresAt){clearMfa();return null;}
  return mfa?{required:true,expiresAt:mfa.expiresAt,factors:mfa.factors.map((_,index)=>({index,label:'Authentificateur '+(index+1)}))}:null;
 }
 function cancelMfa(){if(mfa||(!session&&!restoring)){clearMfa();epoch++;emit();}}
 function assertMfa(challenge){if(challenge!==mfa||epoch!==challenge.epoch||now()>=challenge.expiresAt){if(challenge===mfa)cancelMfa();throw Error(MFA_EXPIRED);}}
 function startMfa(a,email,e){
  if(e!==epoch)throw Error('Cette connexion a été annulée.');
  if(typeof a.mfaPendingCredential!=='string'||!a.mfaPendingCredential.length||a.mfaPendingCredential.length>16384)throw Error(MFA_UNSUPPORTED);
  const factors=[...new Set((Array.isArray(a.mfaInfo)?a.mfaInfo:[]).filter(x=>x?.totpInfo&&typeof x.totpInfo==='object'&&!Array.isArray(x.totpInfo)&&
   typeof x.mfaEnrollmentId==='string'&&x.mfaEnrollmentId.length>0&&x.mfaEnrollmentId.length<=512).map(x=>x.mfaEnrollmentId))];
  if(!factors.length||factors.length>20)throw Error(MFA_UNSUPPORTED);
  mfa={epoch:e,credential:a.mfaPendingCredential,uid:typeof a.localId==='string'&&a.localId?a.localId:null,email,factors,expiresAt:now()+MFA_TTL_MS,busy:false,attempts:0};
  const c=mfa;mfaTimer=setTimeout(()=>{if(mfa===c)cancelMfa();},MFA_TTL_MS);mfaTimer?.unref?.();
  emit();return null;
 }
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
 const getOfflineUid=()=>session?(session.emailVerified?session.uid:null):(['pending','offline'].includes(restoreState)?cachedUid:null);
 const getCurrentUser=()=>session?{uid:session.uid,email:session.email,emailVerified:session.emailVerified}:null;
 async function login(rawEmail,password,signup){
  const email=emailAddress(rawEmail);
  if(typeof password!=='string'||!password.length||password.length>4096)throw Error('Entrez votre mot de passe.');
  if(signup&&password.length<8)throw Error('Choisissez au moins 8 caractères.');
  const clearing=signOut(),e=epoch;await clearing;
  if(e!==epoch)throw Error('Cette connexion a été annulée.');
  try{
   const a=await kit(signup?'signUp':'signInWithPassword',{email,password,returnSecureToken:true});
   if(a.mfaPendingCredential){if(signup)throw Error(MFA_UNSUPPORTED);return startMfa(a,email,e);}
   const pending=tokens(a.localId,a.idToken,a.refreshToken,a.expiresIn);
   const lookup=await kit('lookup',{idToken:pending.idToken});
   if(e!==epoch)throw Error('Cette connexion a été annulée.');
   const verified=lookup.users?.find(x=>x.localId===pending.uid);
   if(!verified)throw Error(NETWORK);
   session={...pending,email:verified.email??a.email??email,emailVerified:verified.emailVerified===true};
   await saveSession(session,e);
   if(e!==epoch)throw Error('Cette connexion a été annulée.');
   emit();return getCurrentUser();
  }catch(error){
   if(signup&&['EMAIL_EXISTS','WEAK_PASSWORD','OPERATION_NOT_ALLOWED'].includes(error.firebaseCode))throw Error(CREATE);
   if(!signup&&badLogin.includes(error.firebaseCode))throw Error(INVALID);
   throw Error(error.message);
  }
 }
 async function finalizeMfa(index,code){
  const challenge=mfa;if(!challenge)throw Error(MFA_EXPIRED);
  assertMfa(challenge);
  if(challenge.busy)throw Error('Vérification déjà en cours.');
  if(!Number.isInteger(index)||!challenge.factors[index]||typeof code!=='string'||!/^\d{6}$/.test(code))throw Error('Choisissez votre authentificateur et saisissez six chiffres.');
  challenge.busy=true;challenge.attempts++;
  try{
   let result;
   try{result=await post('identitytoolkit.googleapis.com','/v2/accounts/mfaSignIn:finalize',{
    mfaPendingCredential:challenge.credential,mfaEnrollmentId:challenge.factors[index],totpVerificationInfo:{verificationCode:code}});}
   catch(e){
    assertMfa(challenge);
    if(['INVALID_TOTP_CODE','INVALID_CODE','INVALID_VERIFICATION_CODE','INVALID_TOTP_VERIFICATION_CODE','CODE_EXPIRED'].includes(e.firebaseCode)&&challenge.attempts<5)throw Error(MFA_INVALID);
    // Unknown/uncertain outcomes, expired sessions and throttling cannot be
    // retried blindly; no session is established from a partial response.
    cancelMfa();throw Error(e.message===SLOW?SLOW:MFA_EXPIRED);
   }
   assertMfa(challenge);
   if(typeof result?.idToken!=='string'||!result.idToken||typeof result.refreshToken!=='string'||!result.refreshToken){cancelMfa();throw Error(NETWORK);}
   let lookup;
   try{lookup=await kit('lookup',{idToken:result.idToken});}catch{if(challenge===mfa)cancelMfa();throw Error(NETWORK);}
   assertMfa(challenge);
   const verified=Array.isArray(lookup?.users)&&lookup.users.length===1?lookup.users[0]:null;
   if(!verified||typeof verified.localId!=='string'||!verified.localId||
      (challenge.uid&&verified.localId!==challenge.uid)||
      typeof verified.email!=='string'||verified.email.toLowerCase()!==challenge.email.toLowerCase()||verified.emailVerified!==true){
    cancelMfa();throw Error('Le compte vérifié ne correspond pas à la connexion demandée.');
   }
   // The finalize response omits expiresIn. Use a conservative local TTL,
   // then the normal secure-token refresh verifies UID/project and expiry.
   session={...tokens(verified.localId,result.idToken,result.refreshToken,300),email:verified.email,emailVerified:true};
   clearMfa();await saveSession(session,challenge.epoch);
   if(epoch!==challenge.epoch)throw Error(MFA_EXPIRED);
   emit();return getCurrentUser();
  }finally{challenge.busy=false;}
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
  if(!session&&!restoreDone)await restoreSession();
  if(!session)return null;
  if(!force&&session.expiresAt>now()+60000)return session.idToken;
  if(refresh?.epoch===epoch)return refresh.promise;
  const requestEpoch=epoch,previous=session;
  const promise=(async()=>{
   let a;
   try{a=await post('securetoken.googleapis.com','/v1/token',{grant_type:'refresh_token',refresh_token:previous.refreshToken},true);}
   catch(e){
    if(requestEpoch!==epoch)return null;
    if(['TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_REFRESH_TOKEN','INVALID_GRANT'].includes(e.firebaseCode)){await signOut();return null;}
    throw Error(e.message);
   }
   if(requestEpoch!==epoch)return null;
   if(a.user_id!==previous.uid||(!emulatorOrigin&&!matchesRefreshProject(a,projectId,previous.uid))){await signOut();return null;}
   session={...tokens(a.user_id,a.id_token,a.refresh_token,a.expires_in),email:previous.email,emailVerified:previous.emailVerified};
   await saveSession(session,requestEpoch);
   return requestEpoch===epoch?session?.idToken??null:null;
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
 return {signIn,signUp,mfaChallenge,finalizeMfa,cancelMfa,requestPasswordReset,getCurrentUser,getOfflineUid,getSessionVersion:()=>epoch,getIdToken,sendVerification,verificationState,recheckVerification,signOut,subscribe,restoreSession,sessionRecoveryState,maintainSession};
}
module.exports={createFirebaseAuth,RESET,INVALID,VERIFY_SENT,VERIFY_WAIT,VERIFY_THROTTLED,VERIFY_COOLDOWN_MS,VERIFY_THROTTLE_MS};
