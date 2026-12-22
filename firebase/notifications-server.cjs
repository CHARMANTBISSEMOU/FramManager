'use strict';
const {createHash}=require('node:crypto');
const {ApiError}=require('./workspace-server.cjs');
const DAY=86400000;
const CHANNEL='organisation-alerts';
const supportKinds=new Set(['support-new','support-reply']);
const ticketId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const authInstant=(x,end)=>Number.isSafeInteger(x)&&x>0&&x*1000<=end+5000;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const tokenOk=x=>typeof x==='string'&&/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{10,180}\]$/.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const device=(uid,install)=>'users/'+uid+'/pushDevices/'+install;
const owner=token=>'pushTokenOwners/'+hash(token);
const invalid=(status=400)=>{throw new ApiError(status);};
function notificationServer({store,verifyIdToken,send,recordReceipt,isSessionActive,enabled=false,now=Date.now}){
 const ready=()=>enabled===true&&typeof send==='function'&&typeof isSessionActive==='function';
 async function allowed(tx,uid,alertId,identity=null){
  const row=await tx.get('users/'+uid+'/alerts/'+alertId);
  if(row?.recipientUid!==uid)return null;
  if(supportKinds.has(row.kind)){
   if(!ticketId(row.ticketId))return null;
   const ticket=await tx.get('frammanagerSupportTickets/'+row.ticketId);
   if(!ticket||!id(ticket.ownerUid))return null;
   if(row.kind==='support-reply')return ticket.ownerUid===uid?{kind:row.kind,ticketId:row.ticketId}:null;
   if(identity&&identity.frammanagerGlobalAdmin!==true)return null;
   const grant=await tx.get('frammanagerAdminGrants/'+uid);
   const expires=grant?.expiresAt?.toMillis?.();
   return grant?.uid===uid&&grant.active===true&&grant.role==='super-admin'&&expires>now()&&
    Array.isArray(grant.capabilities)&&grant.capabilities.includes('tickets')?{kind:'support-new'}:null;
  }
  if(row.kind!=='module-link-request'||!id(row.orgId))return null;
  const path='organisations/'+row.orgId;
  const o=await tx.get(path),m=await tx.get(path+'/members/'+uid);
  if(o?.ownerUid!==uid||m?.active!==true)return null;
  if(row.requestId!==undefined){
   if(!id(row.requestId))return null;
   const link=await tx.get(path+'/moduleLinkRequests/'+row.requestId);
   if(link?.status!=='pending'||link.recipientUid!==uid||link.alertId!==alertId)return null;
  }
  return {orgId:row.orgId,kind:row.kind};
 }
 async function handle({method,url,authorization,body={}}){
  const bearer=typeof authorization==='string'&&authorization.match(/^Bearer ([^\s]+)$/);
  if(!bearer||bearer[1].length>8192)invalid(401);
  let auth;try{auth=await verifyIdToken(bearer[1],true);}catch{invalid(401);}
  const uid=auth?.uid;if(!id(uid))invalid(401);
  const match=url.match(/^\/v1\/me\/notification-devices\/([^/?]+)$/);
  if(match&&['GET','PUT','DELETE'].includes(method)){
   const install=match[1]; if(!id(install))invalid();
   if(method!=='DELETE'&&(!ready()||auth.email_verified!==true||!authInstant(auth.auth_time,now())))invalid(!ready()?503:403);
   if(method==='GET')return {available:true};
   if(method==='PUT'&&(!tokenOk(body.token)||body.consent!==true||!['android','ios'].includes(body.platform)))invalid();
   return store.transaction(async tx=>{
    const p=device(uid,install),old=await tx.get(p);
    const oldPath=old?.token?owner(old.token):null,oldOwner=oldPath?await tx.get(oldPath):null;
    if(method==='DELETE'){
     if(oldOwner?.path===p)tx.delete(oldPath);
     if(old)tx.delete(p);
     return {registered:false};
    }
    const nextPath=owner(body.token), prior=nextPath===oldPath?oldOwner:await tx.get(nextPath);
    if(prior&&prior.path!==p&&prior.expiresAt>now())invalid(409);
    if(oldPath&&oldPath!==nextPath&&oldOwner?.path===p)tx.delete(oldPath);
    const expiresAt=now()+30*DAY;
    tx.set(nextPath,{path:p,expiresAt});tx.set(p,{token:body.token,platform:body.platform,expiresAt,authTime:auth.auth_time});
    return {registered:true};
   });
  }
  const tap=url.match(/^\/v1\/me\/notification-alerts\/([^/?]+)$/);
  if(tap&&method==='GET'){
   if(!id(tap[1]))invalid();
   if(!ready()||auth.email_verified!==true||!authInstant(auth.auth_time,now()))invalid(!ready()?503:403);
   return store.transaction(async tx=>{
    const r=await allowed(tx,uid,tap[1],auth);if(!r)invalid(404);
    return r;
   });
  }
  invalid(404);
 }
 // Called only by trusted worker once workspace.createPdgAlert committed.
 async function dispatch({uid,alertId}){
  if(!id(uid)||!id(alertId))invalid();
  if(!ready())return {accepted:0,skipped:0,unconfirmed:0};
  const candidates=await store.transaction(async tx=>await allowed(tx,uid,alertId)?tx.list('users/'+uid+'/pushDevices',{limit:100}):[]);
  const result={accepted:0,skipped:0,unconfirmed:0};
  for(const dev of candidates){
   if(!id(dev.id))continue;
   const p=device(uid,dev.id);
   const prior=await store.transaction(tx=>tx.get(p));
   if(!prior||!authInstant(prior.authTime,now())||!await Promise.resolve().then(()=>isSessionActive(uid,prior.authTime)).catch(()=>false)){
    result.skipped++;continue;
   }
   const claim=await store.transaction(async tx=>{
    if(!await allowed(tx,uid,alertId))return null;
    const d=await tx.get(p);
    if(!d||d.authTime!==prior.authTime||d.token!==prior.token||d.expiresAt<=now()||!tokenOk(d.token)||(await tx.get(owner(d.token)))?.path!==p)return null;
    const marker='pushDispatchClaims/'+hash(JSON.stringify([uid,alertId,dev.id]));
    if(await tx.get(marker))return null;
    tx.set(marker,{claimedAt:now()});return d;
   });
   if(!claim){result.skipped++;continue;}
   // Generic lock-screen text + an opaque alert ID; no tenant or business information.
   let ticket;try{ticket=await send({to:claim.token,channelId:CHANNEL,title:'FramManager',body:'Une alerte est disponible.',data:{type:'organisation-alert',alertId}});}catch{result.unconfirmed++;continue;}
   if(ticket?.status==='ok'){
    result.accepted++;
    if(recordReceipt&&typeof ticket.id==='string')try{
     await recordReceipt(ticket.id,{uid,installationId:dev.id,token:claim.token});
    }catch{result.unconfirmed++;}
   }
   else {
    result.unconfirmed++;
    if(ticket?.details?.error==='DeviceNotRegistered')await revokeToken(uid,dev.id,claim.token);
   }
  }
  return result;
 }
 async function revokeToken(uid,installationId,expectedToken){
  if(!id(uid)||!id(installationId)||!tokenOk(expectedToken))invalid();
  return store.transaction(async tx=>{
   const p=device(uid,installationId),d=await tx.get(p),k=owner(expectedToken),index=await tx.get(k);
   if(d?.token===expectedToken){if(index?.path===p)tx.delete(k);tx.delete(p);}
  });
 }
 async function dispatchAlert(alertId){
  if(!id(alertId))invalid();
  const event=await store.transaction(tx=>tx.get('workspaceAlertEvents/'+alertId));
  if(!id(event?.recipientUid))return {accepted:0,skipped:0,unconfirmed:0};
  return dispatch({uid:event.recipientUid,alertId});
 }
 return {handle,dispatchAlert,revokeToken};
}
function firestoreNotificationStore(db){
 return {transaction:work=>db.runTransaction(tx=>work({
  get:async p=>(await tx.get(db.doc(p))).data(),
  list:async(p,{limit})=>(await tx.get(db.collection(p).limit(limit))).docs.map(d=>({id:d.id})),
  set:(p,d)=>tx.set(db.doc(p),d),delete:p=>tx.delete(db.doc(p))
 }))};
}
function expoTransport({fetchImpl,accessToken}){
 if(!accessToken)throw new Error('Accès Expo serveur non configuré.');
 return async message=>{
  const r=await fetchImpl('https://exp.host/--/api/v2/push/send',{method:'POST',headers:{Authorization:'Bearer '+accessToken,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(message)});
  if(!r.ok)throw new Error('Remise Expo non confirmée.');
  const body=await r.json();return Array.isArray(body.data)?body.data[0]:body.data;
 };
}
function firebaseDeviceSessionGuard(auth){
 if(typeof auth?.getUser!=='function')throw new TypeError('Firebase Admin Auth requis.');
 return async(uid,authTime)=>{
  try{
   const user=await auth.getUser(uid);
   const validAfter=Date.parse(user.tokensValidAfterTime);
   return user.uid===uid&&user.disabled===false&&user.emailVerified===true&&
    Number.isFinite(validAfter)&&Number.isSafeInteger(authTime)&&authTime*1000>=validAfter;
  }catch{return false;}
 };
}
module.exports={notificationServer,firestoreNotificationStore,expoTransport,firebaseDeviceSessionGuard};
