'use strict';
// Firebase Auth *client* relay, not an administrator SDK. Its dedicated identity
// may only read consenting technical streams and publish three aggregate counts.
const {collect,codes,settings,decodeReport}=require('../mobile/features/support/spark-review.cjs');
const hour=3600000,uidOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const iv=n=>({integerValue:String(n)}), bv=booleanValue=>({booleanValue});
const projectOK=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{4,29}$/.test(x);
function createClient({projectId,apiKey,email,password,relayUid,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!projectOK(projectId)||!uidOK(relayUid)||typeof apiKey!=='string'||!apiKey||typeof email!=='string'||!email||typeof password!=='string'||password.length<16)throw Error('Configuration de relais invalide.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}$/.test(emulatorOrigin))throw Error('Émulateur local requis.');
 const authUrl=(emulatorOrigin?emulatorOrigin+'/identitytoolkit.googleapis.com':'https://identitytoolkit.googleapis.com')+'/v1/accounts:signInWithPassword?key='+encodeURIComponent(apiKey);
 const doc='projects/'+projectId+'/databases/(default)/documents',root=(emulatorOrigin?'http://127.0.0.1:8080':'https://firestore.googleapis.com')+'/v1/'+doc;
 let token=null;
 async function request(url,body,auth,missing=false){
  const r=await fetchImpl(url,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),headers:{...(body?{'Content-Type':'application/json'}:{}),...(auth?{Authorization:'Bearer '+auth}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(missing&&r.status===404)return null;
  if(!r.ok)throw Object.assign(Error('Requête Firebase non confirmée.'),{status:r.status});
  return r.json();
 }
 async function login(){
  const a=await request(authUrl,{email,password,returnSecureToken:true});
  if(a.localId!==relayUid||typeof a.idToken!=='string'||a.email!==email||a.mfaPendingCredential)throw Error('Identité du relais non confirmée.');
  const claims=JSON.parse(Buffer.from(a.idToken.split('.')[1],'base64url').toString());
  if(claims.aud!==projectId||claims.sub!==relayUid)throw Error('Projet du relais incorrect.');
  token=a.idToken;
 }
 async function call(path,body,missing=false){
  if(!token)throw Error('Relais non connecté.');
  return request(root+path,body,token,missing);
 }
 return {login,call,doc};
}
async function cycle({client,adminUid,now=Date.now,autoAi}){
 if(!uidOK(adminUid))throw Error('Destinataire non configuré.');
 await client.login();const call=client.call;
 const path='/frammanagerSparkScheduledReports/'+adminUid;
 const hours=settings(await call('/frammanagerSparkReviewSettings/'+adminUid,null,true));
 const old=await call(path,null,true),previous=decodeReport(old);
 const current=Math.floor(now()/hour)*hour;
 // Choose one closed window on each invocation, no overlapping or duplicated
 // counts on ordinary retry. If delayed, first report the oldest unmet window.
 const end=previous?previous.end+hours*hour:current;
 if(end>current)return {status:'not-due',intervalHours:hours};
 const start=end-hours*hour;
 // The existing bounded collector validates each event. Only opted-in owners
 // may be listed; no user data ever appear in the result.
 const scoped=(p,body,missing)=>{
  if(p===':runQuery'&&body?.structuredQuery?.from?.[0]?.collectionId==='frammanagerSyncDiagnosticConsent'){
   body={structuredQuery:{...body.structuredQuery,where:{fieldFilter:{field:{fieldPath:'enabled'},op:'EQUAL',value:bv(true)}}}};
  }
  return call(p,body,missing);
 };
 const r=await collect(scoped,hours,end,{exclusiveEnd:true,maxEvents:Math.min(3000,hours*300)});
 const fields={start:iv(start),end:iv(end),enabled:iv(r.enabled),scanned:iv(r.scanned),events:iv(r.events),complete:bv(r.complete)};
 for(const code of Object.keys(codes))fields[code]=iv(r.groups.find(g=>g.code===code)?.count??0);
 const write=(p,condition)=>({update:{name:client.doc+p,fields},currentDocument:condition,updateTransforms:[{fieldPath:'publishedAt',setToServerValue:'REQUEST_TIME'}]});
 const history=path+'/windows/'+end;
 // No duplicate report if two scheduled jobs overlap. Both writes are atomic.
 await call(':commit',{writes:[write(history,{exists:false}),write(path,old?{updateTime:old.updateTime}:{exists:false})]});
 const confirmed=decodeReport(await call(path));
 if(confirmed.end!==end||confirmed.events!==r.events)throw Error('Publication non confirmée.');
 let analysis;
 if(autoAi)try{analysis=(await require('./spark-auto-ai.cjs').analyse({client,adminUid,report:confirmed,now,...autoAi})).status;}catch{analysis='not-confirmed';}
 return {status:'published',intervalHours:hours,events:r.events,readComplete:r.complete,accounts:r.scanned,end,...(analysis?{analysis}:{} )};
}
module.exports={createClient,cycle,decodeReport};
if(require.main===module)(async()=>{
 const e=process.env;
 if(e.FRAM_SPARK_RELAY_ENABLED!=='yes'||e.FRAM_FREE_COST_GUARD_CONFIRMED!=='yes')throw Error('Relais non activé.');
 const target=e.FRAM_SPARK_TARGET??'recipe';
 if(!['recipe','production'].includes(target))throw Error('Cible inconnue.');
 const production=target==='production';
 if(production&&e.FRAM_SPARK_CONFIRM_PRODUCTION!=='yes')throw Error('Production non approuvée.');
 const c=JSON.parse((production?e.FRAM_SPARK_PRODUCTION_CREDENTIALS:e.FRAM_SPARK_RECIPE_CREDENTIALS)??'{}');
 if(c.projectId!==(production?'frammanager-565e6':'frammanager-admin-recette')||
    !uidOK(c.adminUid)||(!production&&c.adminUid!=='recette-supervision-technique')||
    (production&&(c.adminUid===c.relayUid||c.adminUid==='recette-supervision-technique')))throw Error('Mauvais projet ou destinataire.');
 const client=createClient(c);
 const r=await cycle({client,adminUid:c.adminUid,autoAi:e.FRAM_SPARK_AUTO_AI_ENABLED==='yes'?{projectId:c.projectId,privatePem:e.FRAM_SPARK_AI_PRIVATE_KEY}:undefined});
 console.log(JSON.stringify(r)); // strictly aggregate receipt
})().catch(()=>{console.error('Revue non confirmée.');process.exitCode=1;});
