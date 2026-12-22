'use strict';
// Dedicated short-lived admin session; never reads or changes backup credentials.
const ID=/^[a-f0-9]{32}$/;
const sf=stringValue=>({stringValue});
const value=(f,k)=>f?.[k]?.stringValue;
const date=f=>f?.createdAt?.timestampValue;
const col='frammanagerSupportTickets';
const review=require('./native-review.cjs');
const control=require('./native-control.cjs');
function createNativeAdmin({projectId,apiKey,fetchImpl=globalThis.fetch,now=Date.now}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||!/^[a-z0-9_-]+$/i.test(apiKey??''))throw Error('Administration non configurée.');
 const doc='projects/'+projectId+'/databases/(default)/documents';
 const root='https://firestore.googleapis.com/v1/'+doc;
 let challenge=null,session=null,epoch=0;
 function close(){epoch++;challenge=null;session=null;}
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
  return {reviews:caps.some(x=>x.stringValue==='reviews'),reviewWrite:caps.some(x=>x.stringValue==='reviews.write'),directory:scopes.includes('control.directory'),usage:scopes.includes('control.usage'),bands:scopes.includes('control.bands')};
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
 return {begin,finish,list,thread,reply,close,reviewState,changeInterval,controlState};
}
module.exports={createNativeAdmin};
