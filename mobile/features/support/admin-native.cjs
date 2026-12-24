'use strict';
// Separate admin session; persistent only after server-confirmed two-account enrollment.
const ID=/^[a-f0-9]{32}$/;
const sf=stringValue=>({stringValue});
const value=(f,k)=>f?.[k]?.stringValue;
const date=f=>f?.createdAt?.timestampValue;
const col='frammanagerSupportTickets';
const review=require('./native-review.cjs');
const control=require('./native-control.cjs');
const ai=require('./native-ai.cjs');
function createNativeAdmin({projectId,apiKey,aiOrigin,relayPublicKey,relayRandom,fetchImpl=globalThis.fetch,now=Date.now,sessionStore}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||!/^[a-z0-9_-]+$/i.test(apiKey??''))throw Error('Administration non configurée.');
 const doc='projects/'+projectId+'/databases/(default)/documents';
 const root='https://firestore.googleapis.com/v1/'+doc,aiRoot=relayPublicKey?null:ai.safeOrigin(aiOrigin);
 let challenge=null,pair=null,session=null,epoch=0,storeTail=Promise.resolve();
 const stored=task=>{const next=storeTail.then(task);storeTail=next.catch(()=>{});return next;};
 function close(){epoch++;challenge=null;pair=null;session=null;}
 let relay=null;
 if(relayPublicKey){try{relay=require('./relay-native.cjs').createRelayClient({pem:relayPublicKey,projectId,random:relayRandom,call,session:()=>session&&session.expires>now()&&session.scopes.includes('ai.keys.write')?session:null});}catch{/* No fallback to insecure key submission. */}}
 async function req(url,body,token,missing=false){
  const ac=new AbortController(), timeout=setTimeout(()=>ac.abort(),15000);
  try{
   const r=await fetchImpl(url,{method:body?'POST':'GET',redirect:'error',signal:ac.signal,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(missing&&r.status===404)return null;
   if(!r.ok)throw Object.assign(Error('Accès refusé ou service indisponible.'),{status:r.status});
   return await r.json();
  }finally{clearTimeout(timeout);}
 }
 const auth=(path,body)=>req('https://identitytoolkit.googleapis.com/'+path+'?key='+encodeURIComponent(apiKey),body);
 async function begin(email,password){
  close();const e=epoch;
  const a=await auth('v1/accounts:signInWithPassword',{email:email.trim(),password,returnSecureToken:true});
  if(e!==epoch)throw Error('Connexion annulée.');
  const factors=(Array.isArray(a.mfaInfo)?a.mfaInfo:[]).filter(x=>x.totpInfo&&typeof x.mfaEnrollmentId==='string');
  if(typeof a.mfaPendingCredential!=='string'||!factors.length)throw Error('Un compte doté d’un authentificateur est indispensable.');
  challenge={pending:a.mfaPendingCredential,factors,expires:now()+300000};
  return factors.map(x=>({id:x.mfaEnrollmentId,label:x.displayName||'Authentificateur'}));
 }
 async function finish(id,code){
  const c=challenge,e=epoch;
  if(!c||c.expires<=now()||!c.factors.some(x=>x.mfaEnrollmentId===id)||!/^\d{6}$/.test(code))throw Error('Vérification expirée ou code invalide.');
  const t=await auth('v2/accounts/mfaSignIn:finalize',{mfaPendingCredential:c.pending,mfaEnrollmentId:id,totpVerificationInfo:{verificationCode:code}});
  challenge=null;
  if(e!==epoch||typeof t.idToken!=='string')throw Error('Connexion annulée.');
  const user=(await auth('v1/accounts:lookup',{idToken:t.idToken})).users?.[0];
  if(e!==epoch||user?.emailVerified!==true||!/^[-_a-zA-Z0-9]{1,128}$/.test(user?.localId??''))throw Error('Compte non autorisé.');
  // The Firestore rules, not the client, enforce MFA, global claim and live grant.
  const grant=await req(root+'/frammanagerAdminGrants/'+user.localId,null,t.idToken);
  if(e!==epoch||value(grant.fields,'role')!=='super-admin')throw Error('Accès refusé.');
  const caps=grant.fields?.capabilities?.arrayValue?.values??[];
  const scopes=caps.map(x=>x.stringValue);
  session={token:t.idToken,uid:user.localId,expires:now()+240000,scopes};
  return {reviews:caps.some(x=>x.stringValue==='reviews'),reviewWrite:caps.some(x=>x.stringValue==='reviews.write'),directory:scopes.includes('control.directory'),usage:scopes.includes('control.usage'),bands:scopes.includes('control.bands'),ai:!!(relay||aiRoot)&&scopes.includes('ai.keys'),aiWrite:!!(relay||aiRoot)&&scopes.includes('ai.keys')&&scopes.includes('ai.keys.write'),aiRelay:!!relay};
 }

 // Only a server-signed Firebase auth_time accepted by the Firestore rules
 // authorizes a session. This local decoder merely copies the claim.
 function authTime(token){
  const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const b=String(token).split('.')[1]?.replace(/-/g,'+').replace(/_/g,'/');
  if(!b||b.length>16000)throw Error('Jeton de connexion invalide.');
  let bits=0,acc=0,out='';
  for(const c of b){if(c==='=')break;const n=chars.indexOf(c);if(n<0)throw Error('Jeton invalide.');acc=(acc<<6)|n;bits+=6;if(bits>=8){bits-=8;out+=String.fromCharCode((acc>>bits)&255);}}
  let t;try{t=JSON.parse(out).auth_time;}catch{throw Error('Jeton invalide.');}
  if(!Number.isSafeInteger(t)||t<=0)throw Error('Connexion non confirmée.');
  return t;
 }
 async function verifiedPassword(email,password,allowUnverified=false){
  const a=await auth('v1/accounts:signInWithPassword',{email:email.trim(),password,returnSecureToken:true});
  if(typeof a.idToken!=='string'||a.mfaPendingCredential)throw Error('Utilisez le parcours avec authentificateur pour ce compte.');
  const user=(await auth('v1/accounts:lookup',{idToken:a.idToken})).users?.[0];
  if((!allowUnverified&&user?.emailVerified!==true)||!/^[-_a-zA-Z0-9]{1,128}$/.test(user?.localId??'')||typeof user.email!=='string')
   throw Error('Compte non autorisé ou e-mail non confirmé.');
  return {token:a.idToken,uid:user.localId,email:user.email,verified:user.emailVerified===true,authTime:authTime(a.idToken),refreshToken:a.refreshToken,tokenExpires:now()+Math.min(Number(a.expiresIn)||3600,3600)*1000};
 }
 const pairId=uid=>'/frammanagerAdminPairSessions/'+uid;
 // Enrollment only creates or verifies an ordinary Firebase identity.
 // It never creates a pair grant, nor accesses the local workspace or backup.
 async function setupConfirmationAccount(email,password,mode){
  close();const e=epoch;
  if(typeof email!=='string'||!email.trim()||typeof password!=='string'||password.length<8||
    !['create','verify'].includes(mode))throw Error('Adresse et mot de passe (8 caractères minimum) requis.');
  let b;
  if(mode==='create'){
   const created=await auth('v1/accounts:signUp',{email:email.trim(),password,returnSecureToken:true});
   if(e!==epoch||typeof created.idToken!=='string')throw Error('Création non confirmée.');
   const user=(await auth('v1/accounts:lookup',{idToken:created.idToken})).users?.[0];
   if(!user||typeof user.email!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(user.localId??''))throw Error('Compte non confirmé.');
   b={token:created.idToken,uid:user.localId,email:user.email,verified:user.emailVerified===true};
  }else b=await verifiedPassword(email,password,true);
  if(e!==epoch)throw Error('Session fermée.');
  if(!b.verified)await auth('v1/accounts:sendOobCode',{requestType:'VERIFY_EMAIL',idToken:b.token});
  if(e!==epoch)throw Error('Session fermée.');
  return {email:b.email,verified:b.verified};
 }
 async function beginPair(email,password){
  close();const e=epoch;
  const a=await verifiedPassword(email,password);
  if(e!==epoch)throw Error('Connexion annulée.');
  // A missing document is accepted only if the Firestore rules authorize its GET.
  // A permission-denied response never opens this path. The rules also bind the
  // second verified identity, both sessions and every support operation.
  const record=await req(root+'/frammanagerAdminPairs/'+a.uid,null,a.token,true);
  const g=record?.fields,pinned=record===null;
  const second=pinned?null:value(g,'approverUid'),secondEmail=pinned?null:value(g,'approverEmail'),
    grantEpoch=pinned?'0'.repeat(32):value(g,'epoch');
  if(e!==epoch||(!pinned&&(value(g,'primaryUid')!==a.uid||value(g,'primaryEmail')!==a.email||
    g?.active?.booleanValue!==true||second===a.uid||secondEmail===a.email||
    !/^[-_a-zA-Z0-9]{1,128}$/.test(second??'')||!secondEmail||!ID.test(grantEpoch??''))))
   throw Error('Ce compte n’est pas habilité.');
  const nonce=require('./support.cjs').newId(),started=now();
  const persistent=!!sessionStore&&typeof a.refreshToken==='string'&&a.refreshToken.length>0;
  const fields={nonce:sf(nonce),epoch:sf(grantEpoch),authTime:{integerValue:String(a.authTime)},stage:sf('pending'),...(persistent?{persistent:{booleanValue:true}}:{})};
  await req(root+':commit',{writes:[{update:{name:doc+pairId(a.uid),fields},
   updateTransforms:[{fieldPath:'openedAt',setToServerValue:'REQUEST_TIME'}]}]},a.token);
  if(e!==epoch)throw Error('Connexion annulée.');
  pair={primary:a,second,secondEmail,pinned,nonce,grantEpoch,persistent,expires:started+120000};
  return pinned?{email:null,pinned:true}:{email:secondEmail};
 }
 async function verifyPairEmail(password){
  const c=pair,e=epoch;
  if(!c||c.expires<=now())throw Error('Demande expirée. Recommencez la connexion.');
  const b=await verifiedPassword(c.secondEmail,password,true);
  if(e!==epoch||pair!==c||b.uid!==c.second||b.email!==c.secondEmail)throw Error('Compte incorrect.');
  if(b.verified)return 'verified';
  await auth('v1/accounts:sendOobCode',{requestType:'VERIFY_EMAIL',idToken:b.token});
  if(e!==epoch||pair!==c)throw Error('Session fermée.');
  close();return 'sent';
 }
 async function finishPair(password,providedEmail){
  const c=pair,e=epoch;
  if(!c||c.expires<=now())throw Error('Demande expirée. Recommencez la connexion.');
  const wanted=c.secondEmail??(typeof providedEmail==='string'?providedEmail.trim():'');
  if(!wanted||wanted.toLowerCase()===c.primary.email.toLowerCase())throw Error('Utilisez votre deuxième adresse distincte.');
  const b=await verifiedPassword(wanted,password);
  if(e!==epoch||pair!==c||(!c.pinned&&(b.uid!==c.second||b.email!==c.secondEmail))||b.uid===c.primary.uid)
   throw Error('Le deuxième compte est incorrect.');
  const path=pairId(c.primary.uid);
  const before=await req(root+path,null,b.token);
  if(e!==epoch||pair!==c||value(before.fields,'nonce')!==c.nonce||
    value(before.fields,'epoch')!==c.grantEpoch||value(before.fields,'stage')!=='pending'||
    Number(before.fields?.authTime?.integerValue)!==c.primary.authTime||!before.updateTime)
   throw Error('Demande remplacée ou expirée.');
  const fields={stage:sf('approved'),approverUid:sf(b.uid),approvalAuthTime:{integerValue:String(b.authTime)}};
  await req(root+':commit',{writes:[{update:{name:doc+path,fields},updateMask:{fieldPaths:Object.keys(fields)},
    currentDocument:{updateTime:before.updateTime},updateTransforms:[{fieldPath:'approvedAt',setToServerValue:'REQUEST_TIME'}]}]},b.token);
  const receipt=(await req(root+path,null,c.primary.token)).fields;
  if(e!==epoch||pair!==c||value(receipt,'nonce')!==c.nonce||value(receipt,'stage')!=='approved'||
    value(receipt,'approverUid')!==b.uid||Number(receipt?.authTime?.integerValue)!==c.primary.authTime)
   throw Error('Confirmation non reçue.');
  pair=null;
  // The server binds the approved receipt to the original Firebase auth_time.
  // Only a refresh credential for that exact identity is saved, never a password.
  const persistent=c.persistent&&receipt?.persistent?.booleanValue===true;
  session={token:c.primary.token,uid:c.primary.uid,authTime:c.primary.authTime,nonce:c.nonce,grantEpoch:c.grantEpoch,
   expires:persistent?c.primary.tokenExpires:Math.min(now()+240000,c.primary.authTime*1000+295000),
   refreshToken:persistent?c.primary.refreshToken:null,persistent,scopes:['tickets','tickets.reply','diagnostics']};
  if(persistent){
   try{await persist(session,e);}catch{close();throw Error('Stockage sécurisé indisponible. La connexion ne peut pas être conservée.');}
  }
  return pairCapabilities(persistent);
 }
 const pairCapabilities=persistent=>({paired:true,persistent,diagnostics:persistent,ai:false,reviewWrite:false,reviews:false,directory:false,usage:false,bands:false});
 function persist(s,e){
  if(!sessionStore)return Promise.resolve();
  return stored(async()=>{if(e!==epoch||session!==s)throw Error('Session fermée.');
   await sessionStore.write(JSON.stringify({version:1,projectId,uid:s.uid,authTime:s.authTime,nonce:s.nonce,grantEpoch:s.grantEpoch,refreshToken:s.refreshToken}));});
 }
 function validSaved(v){
  return v?.version===1&&v.projectId===projectId&&/^[-_a-zA-Z0-9]{1,128}$/.test(v.uid??'')&&
   Number.isSafeInteger(v.authTime)&&v.authTime>0&&ID.test(v.nonce??'')&&ID.test(v.grantEpoch??'')&&
   typeof v.refreshToken==='string'&&v.refreshToken.length>0&&v.refreshToken.length<=16384;
 }
 async function refreshPair(v,e){
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),15000);
  let a;
  try{
   const r=await fetchImpl('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(apiKey),{
    method:'POST',redirect:'error',signal:ac.signal,headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(v.refreshToken)});
   if(!r.ok)throw Object.assign(Error('Session non confirmée.'),{status:r.status});
   a=await r.json();
  }finally{clearTimeout(timer);}
  if(e!==epoch)throw Error('Session fermée.');
  if(a.user_id!==v.uid||a.project_id!==projectId||authTime(a.id_token)!==v.authTime||
    typeof a.refresh_token!=='string'||!a.refresh_token||!Number.isFinite(Number(a.expires_in))||Number(a.expires_in)<=0)
   throw Object.assign(Error('Identité de session incohérente.'),{status:403});
  const token=a.id_token;
  // Revalidate live receipt and its grant through Firestore on every restoration.
  // A revoked grant, changed email, newer login or revoked receipt is denied.
  const receipt=(await req(root+pairId(v.uid),null,token)).fields;
  if(e!==epoch||value(receipt,'stage')!=='approved'||value(receipt,'nonce')!==v.nonce||
    value(receipt,'epoch')!==v.grantEpoch||Number(receipt?.authTime?.integerValue)!==v.authTime||
    receipt?.persistent?.booleanValue!==true)throw Object.assign(Error('Habilitation retirée ou session remplacée.'),{status:403});
  session={...v,token,expires:now()+Math.min(Number(a.expires_in),3600)*1000,refreshToken:a.refresh_token,persistent:true,scopes:['tickets','tickets.reply','diagnostics']};
  await persist(session,e);
  return session;
 }
 async function restore(){
  if(!sessionStore)return null;
  close();const e=epoch;
  try{
   const raw=await stored(()=>sessionStore.read());
   if(e!==epoch)return null;
   if(!raw)return null;
   let v;try{v=JSON.parse(raw);}catch{}
   if(!validSaved(v)){await stored(()=>sessionStore.clear());return null;}
   await refreshPair(v,e);
   return e===epoch?pairCapabilities(true):null;
  }catch(error){
   if(e!==epoch)return null;
   close();
   if([400,401,403,404].includes(error.status)){await stored(()=>sessionStore.clear());return null;}
   throw Error('Connexion à Firebase indisponible. Votre session est conservée : réessayez.');
  }
 }
 async function signOut(){
  const s=session;
  // Explicit sign-out revokes the corresponding server receipt when reachable.
  try{
   if(s?.persistent){
    if(s.expires<=now()+30000)await refreshPair(s,epoch);
    const active=session;
    if(active)await req(root+':commit',{writes:[{update:{name:doc+pairId(active.uid),fields:{stage:sf('revoked')}},updateMask:{fieldPaths:['stage']}}]},active.token);
   }
  }catch{/* offline: the local encrypted credential is still deleted */}
  finally{close();if(sessionStore)await stored(()=>sessionStore.clear());}
 }
 async function call(path,body,missing=false){
  let s=session;
  if(!s){throw Error('Reconnectez-vous à l’administration.');}
  try{
   if(s.persistent&&s.expires<=now()+30000)s=await refreshPair(s,epoch);
   if(s.expires<=now()){close();throw Error('Reconnectez-vous à l’administration.');}
   const result=await req(root+path,body,s.token,missing);
   if(session!==s)throw Error('Session fermée.');
   return result;
  }catch(e){
   if([401,403].includes(e.status)){
    if(s?.persistent){
     // A per-resource denial (e.g. user withdrawing telemetry consent) does not
     // revoke a still valid paired login. Only an invalid receipt clears it.
     try{const r=(await req(root+pairId(s.uid),null,s.token)).fields;if(value(r,'stage')!=='approved'||value(r,'nonce')!==s.nonce||value(r,'epoch')!==s.grantEpoch)throw Object.assign(Error('Session révoquée.'),{status:403});}
     catch(check){if([401,403,404].includes(check.status)){close();if(sessionStore)await stored(()=>sessionStore.clear());}}
    }else close();
   }
   else if(!s?.persistent)close();
   throw e;
  }
 }
 const query=(path,collection,limit=40)=>call(path+':runQuery',{structuredQuery:{from:[{collectionId:collection}],orderBy:[{field:{fieldPath:'createdAt'},direction:'DESCENDING'}],limit}});
 const parse=rows=>rows.map(r=>r.document).filter(Boolean);
 const docId=d=>d.name.split('/').at(-1);
 function tid(id){if(!ID.test(id))throw Error('Identifiant invalide.');return '/'+col+'/'+id;}
 async function list(){return parse(await query('',col)).map(d=>({id:docId(d),subject:value(d.fields,'subject'),status:value(d.fields,'status'),createdAt:date(d.fields)}));}
 async function thread(id){
  const path=tid(id), ticket=await call(path);
  const docs=parse(await query(path,'messages'));
  return {status:value(ticket.fields,'status'),subject:value(ticket.fields,'subject'),messages:docs.reverse().map(d=>({id:docId(d),author:value(d.fields,'author'),text:value(d.fields,'text'),createdAt:date(d.fields)}))};
 }
 async function reply(id,mid,text){
  const path=tid(id);
  if(!ID.test(mid)||typeof text!=='string'||!text.trim()||text.length>2000)throw Error('Message invalide.');
  const s=session;if(!s)throw Error('Reconnectez-vous.');
  const create=(path,fields)=>({update:{name:doc+path,fields},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]});
  await call(':commit',{writes:[create(path+'/messages/'+mid,{author:sf('support'),text:sf(text.trim())}),
   create('/frammanagerSupportAudit/'+id+mid,{actorUid:sf(s.uid),ticketId:sf(id),messageId:sf(mid),action:sf('reply')})]});
 }

 async function resolve(id){
  const path=tid(id),s=session;
  if(!s||!s.scopes.includes('tickets.reply'))throw Error('Accès non autorisé.');
  await call(':commit',{writes:[{update:{name:doc+path,fields:{status:sf('resolved')}},
    updateMask:{fieldPaths:['status']},updateTransforms:[{fieldPath:'resolvedAt',setToServerValue:'REQUEST_TIME'}]},
    {update:{name:doc+'/frammanagerSupportResolutionAudit/'+id,fields:{actorUid:sf(s.uid),action:sf('resolve')}},
    currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]}]});
 }
 async function sparkSettings(){
  const s=session;if(!s?.persistent)throw Error('Accès non autorisé.');
  return require('./spark-review.cjs').settings(await call('/frammanagerSparkReviewSettings/'+s.uid,null,true));
 }
 async function sparkInterval(hours){
  const s=session;if(!s?.persistent||!Number.isInteger(hours)||hours<1||hours>168)throw Error('Fréquence invalide.');
  await call(':commit',{writes:[{update:{name:doc+'/frammanagerSparkReviewSettings/'+s.uid,fields:{intervalHours:{integerValue:String(hours)}}},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]});
  return sparkSettings();
 }
 async function sparkDashboard(from,to,step){if(!session?.persistent)throw Error('Accès non autorisé.');return require('./spark-usage.cjs').dashboard(call,from,to,step);}
 async function sparkScheduledReview(){const s=session;if(!s?.persistent)throw Error('Accès non autorisé.');return require('./spark-review.cjs').decodeReport(await call('/frammanagerSparkScheduledReports/'+s.uid,null,true));}
 async function sparkAutoConfig(){const s=session;if(!s?.persistent)throw Error('Accès non autorisé.');const r=require('./spark-auto-ai.cjs').readConfig(await call('/frammanagerSparkAiConfig/'+s.uid,null,true));return r&&{enabled:r.enabled,updatedAt:r.updatedAt};}
 async function sparkAutoSet(enabled,prepare,random){
  const uid=await assertSpark();if(typeof enabled!=='boolean'||typeof random!=='function')throw Error('Configuration invalide.');
  const bytes=await random(16);if(!(bytes instanceof Uint8Array)||bytes.length!==16)throw Error('Chiffrement indisponible.');
  const configId=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const box=enabled?await prepare(uid,configId):undefined;if(session?.uid!==uid||!session?.persistent)throw Error('Accès non autorisé.');
  const fields=require('./spark-auto-ai.cjs').fieldsOfConfig({enabled,configId,box});
  await call(':commit',{writes:[{update:{name:doc+'/frammanagerSparkAiConfig/'+uid,fields},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]});
  const result=await sparkAutoConfig();if(result?.enabled!==enabled)throw Error('Configuration non confirmée.');
  return result;
 }
 async function sparkAutoResult(end){const s=session;if(!s?.persistent||!Number.isSafeInteger(end)||end%3600000)throw Error('Accès non autorisé.');return require('./spark-auto-ai.cjs').readResult(await call('/frammanagerSparkScheduledAi/'+s.uid+'/windows/'+end,null,true),end);}
 async function sparkReview(hours){if(!session?.persistent)throw Error('Accès non autorisé.');return require('./spark-review.cjs').collect(call,hours,now());}
 async function assertSpark(){if(!session?.persistent)throw Object.assign(Error('Accès non autorisé.'),{code:'auth'});await sparkSettings();return session.uid;}
 async function reviewState(){
  const s=session;if(!s)throw Error('Reconnectez-vous.');
  const settings=await call('/frammanagerNativeReviewProjection/settings',null,true);
  const pending=await call('/frammanagerNativeReviewRequests/'+s.uid,null,true);
  const latest=review.projection(await call('/frammanagerNativeReviewProjection/latest',null,true));
  if(latest)latest.analysis=review.analysis(await call('/frammanagerNativeReviewProjection/analysis',null,true),latest);
  return {configured:settings?.fields?.configured?.booleanValue===true,
   intervalHours:settings?review.interval(Number(settings.fields?.intervalHours?.integerValue)):168,
   pending:pending?review.interval(Number(pending.fields?.intervalHours?.integerValue)):null,latest};
 }
 async function changeInterval(value){
  const n=review.interval(value),s=session;if(!s)throw Error('Reconnectez-vous.');
  await call(':commit',{writes:[{update:{name:doc+'/frammanagerNativeReviewRequests/'+s.uid,fields:{intervalHours:{integerValue:String(n)}}},updateTransforms:[{fieldPath:'requestedAt',setToServerValue:'REQUEST_TIME'}]}]});
 }
 async function controlState(section,period){
  const s=session;if(!s||!['directory','usage','bands'].includes(section)||!s.scopes.includes('control.'+section))throw Error('Accès non autorisé.');
  const result=await call('/frammanagerAdminControlProjections/'+section,null,true);
  if(section==='directory')return {users:control.list(result,'users'),organisations:control.list(result,'organisations')};
  if(section==='bands')return control.list(result,'bands');
  return control.usage(result,period);
 }
 async function aiCall(suffix,method='GET',body){
  const s=session;
  if(!aiRoot||!s||s.expires<=now()||!s.scopes.includes('ai.keys')||(method!=='GET'&&!s.scopes.includes('ai.keys.write')))throw Object.assign(Error('Accès aux clés IA non autorisé.'),{code:'auth'});
  try{
   const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),20000);
   try{
    const r=await fetchImpl(aiRoot+'/v1/admin-native/ai/keys'+suffix,{method,redirect:'error',signal:ac.signal,headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    if(session!==s||s.expires<=now())throw Error('Session fermée.');
    if(r.status===401||r.status===403){close();throw Object.assign(Error('Accès refusé.'),{code:'auth'});}
    if(!r.ok)throw Object.assign(Error('Opération IA non confirmée.'),{status:r.status});
    const result=r.status===204?null:await r.json();
    if(session!==s||s.expires<=now())throw Error('Session fermée.');
    return result;
   }finally{clearTimeout(timer);}
  }catch(e){if(e?.code==='auth'||session!==s||s.expires<=now())throw Object.assign(Error('Reconnectez-vous à l’administration.'),{code:'auth'});const messages={400:'Valeur non valide.',409:'Testez la clé et choisissez un modèle.',429:'Attendez avant de réessayer.',502:'Le fournisseur n’a pas confirmé la clé.'};throw Error(messages[e?.status]??'Gestion IA non confirmée. Actualisez avant de réessayer.');}
 }
 const aiId=id=>{if(!ai.ID.test(id??''))throw Error('Clé invalide.');return '/'+id;};
 async function aiList(){
  if(!relay)return ai.keys(await aiCall(''));
  const data=await call('/frammanagerAdminAiRelayProjection/current',null,true);
  return data?ai.keys(review.decodeDoc(data.fields)):[];
 }
 async function aiReceipts(){
  if(!relay)return [];
  const s=session;if(!s||!s.scopes.includes('ai.keys'))throw Error('Accès non autorisé.');
  const docs=await call('/frammanagerAdminAiRelay/'+s.uid+':runQuery',{structuredQuery:{from:[{collectionId:'receipts'}],orderBy:[{field:{fieldPath:'requestedAt'},direction:'DESCENDING'}],limit:20}});
  return docs.map(d=>{const raw=review.decodeDoc(d.document?.fields),id=d.document?.name?.split('/').at(-1);
   if(!ai.ID.test(id??'')||!['pending','en-cours','termine','echec','refuse'].includes(raw.status))return null;
   const models=Array.isArray(raw.models)?raw.models.filter(m=>ai.MODEL.test(m)).slice(0,240):[];
   return {id,status:raw.status,keyId:ai.ID.test(raw.keyId??'')?raw.keyId:null,models};
  }).filter(Boolean);
 }
 async function aiAdd(provider,label,apiKey){if(!ai.PROVIDERS.includes(provider)||!ai.labelOk(label)||!ai.secretOk(apiKey)||label.includes(apiKey))throw Error('Fournisseur, libellé ou clé invalide.');if(relay)return relay.submit({operation:'add',params:{provider,label,apiKey}});await aiCall('','POST',{provider,label,apiKey});}
 async function aiTest(id){if(relay){aiId(id);await relay.submit({operation:'test',params:{id}});return [];}return ai.models(await aiCall(aiId(id)+'/test','POST'));}
 async function aiModel(id,model){if(!ai.MODEL.test(model??''))throw Error('Modèle invalide.');if(relay){aiId(id);return relay.submit({operation:'model',params:{id,model}});}await aiCall(aiId(id)+'/model','POST',{model});}
 async function aiActivate(id,active){if(typeof active!=='boolean')throw Error('État invalide.');if(relay){aiId(id);return relay.submit({operation:'activation',params:{id,active}});}await aiCall(aiId(id)+'/activation','POST',{active});}
 async function aiPurpose(id,purpose){if(!['incidents','avicole'].includes(purpose))throw Error('Service invalide.');if(relay){aiId(id);return relay.submit({operation:'purpose',params:{id,purpose}});}await aiCall(aiId(id)+'/purpose','POST',{purpose});}
 async function aiRemove(id){if(relay){aiId(id);return relay.submit({operation:'delete',params:{id}});}await aiCall(aiId(id),'DELETE');}
 return {begin,finish,beginPair,finishPair,verifyPairEmail,setupConfirmationAccount,list,thread,reply,resolve,close,restore,signOut,sparkSettings,sparkInterval,sparkReview,sparkScheduledReview,sparkAutoConfig,sparkAutoSet,sparkAutoResult,sparkDashboard,assertSpark,reviewState,changeInterval,controlState,aiList,aiReceipts,aiAdd,aiTest,aiModel,aiActivate,aiPurpose,aiRemove};
}
module.exports={createNativeAdmin};
