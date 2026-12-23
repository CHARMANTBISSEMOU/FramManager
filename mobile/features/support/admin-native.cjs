'use strict';
// Dedicated short-lived admin session; never reads or changes backup credentials.
const ID=/^[a-f0-9]{32}$/;
const sf=stringValue=>({stringValue});
const value=(f,k)=>f?.[k]?.stringValue;
const date=f=>f?.createdAt?.timestampValue;
const col='frammanagerSupportTickets';
const review=require('./native-review.cjs');
const control=require('./native-control.cjs');
const ai=require('./native-ai.cjs');
function createNativeAdmin({projectId,apiKey,aiOrigin,relayPublicKey,relayRandom,fetchImpl=globalThis.fetch,now=Date.now}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||!/^[a-z0-9_-]+$/i.test(apiKey??''))throw Error('Administration non configurée.');
 const doc='projects/'+projectId+'/databases/(default)/documents';
 const root='https://firestore.googleapis.com/v1/'+doc,aiRoot=relayPublicKey?null:ai.safeOrigin(aiOrigin);
 let challenge=null,session=null,epoch=0;
 function close(){epoch++;challenge=null;session=null;}
 let relay=null;
 if(relayPublicKey){try{relay=require('./relay-native.cjs').createRelayClient({pem:relayPublicKey,projectId,random:relayRandom,call,session:()=>session&&session.expires>now()&&session.scopes.includes('ai.keys.write')?session:null});}catch{/* No fallback to insecure key submission. */}}
 async function req(url,body,token,missing=false){
  const ac=new AbortController(), timeout=setTimeout(()=>ac.abort(),15000);
  try{
   const r=await fetchImpl(url,{method:body?'POST':'GET',signal:ac.signal,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(missing&&r.status===404)return null;
   if(!r.ok)throw Error('Accès refusé ou service indisponible.');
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
 async function call(path,body,missing=false){
  const s=session;
  if(!s||s.expires<=now()){close();throw Error('Reconnectez-vous à l’administration.');}
  try{const result=await req(root+path,body,s.token,missing);
   if(session!==s)throw Error('Session fermée.');
   return result;
  }catch(e){close();throw e;}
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
 return {begin,finish,list,thread,reply,close,reviewState,changeInterval,controlState,aiList,aiReceipts,aiAdd,aiTest,aiModel,aiActivate,aiPurpose,aiRemove};
}
module.exports={createNativeAdmin};
