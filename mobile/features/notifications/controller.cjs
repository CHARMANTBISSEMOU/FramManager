'use strict';
const CHANNEL='organisation-alerts';
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const validTicket=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const validProject=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const validToken=x=>typeof x==='string'&&/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{10,180}\]$/.test(x);
const unsupported='Les notifications Android ne sont pas configurées pour cette version.';
const offline='Le serveur des notifications est indisponible. Vérifiez votre connexion et réessayez.';
const removal='Le retrait de cet appareil n’est pas confirmé. Rétablissez Internet et réessayez avant de changer de compte.';
const mismatch='Cet appareil est encore associé à un autre compte. Reconnectez-vous à ce compte pour le dissocier.';
const STORE_KEY='frammanager.push.install.v1';
function notificationStore(storage,makeId){
 if(typeof storage?.getItem!=='function'||typeof storage?.setItem!=='function'||typeof makeId!=='function')throw Error(unsupported);
 async function get(create=false){
  const raw=await storage.getItem(STORE_KEY);
  if(raw==null&&!create)return null;
  if(raw==null){
   const saved={installationId:makeId(),ownerUid:null,desired:false,confirmed:false};
   await set(saved);return saved;
  }
  let saved;
  try{saved=JSON.parse(raw);}catch{throw Error('Les préférences de notification sont illisibles. Aucun appareil n’a été inscrit.');}
  if(!validId(saved?.installationId)||!(saved.ownerUid===null||validId(saved.ownerUid))||
    typeof saved.desired!=='boolean'||typeof saved.confirmed!=='boolean'||(!saved.ownerUid&&(saved.desired||saved.confirmed))||
    (saved.confirmed&&!saved.desired))throw Error('Les préférences de notification sont incohérentes. Aucun appareil n’a été inscrit.');
  return {installationId:saved.installationId,ownerUid:saved.ownerUid,desired:saved.desired,confirmed:saved.confirmed};
 }
 async function set({installationId,ownerUid,desired,confirmed}){
  if(!validId(installationId)||!(ownerUid===null||validId(ownerUid)))throw Error(unsupported);
  await storage.setItem(STORE_KEY,JSON.stringify({installationId,ownerUid,desired:desired===true,confirmed:confirmed===true}));
 }
 return {get,set};
}
function configure({native,api,store,currentUser,platform,supported,projectId,go,canOpenOrganisation,canOpenSupport,now=Date.now,report=()=>{}}){
 let queue=Promise.resolve(),lastRegistration=null, removalHold=0;
 const serial=work=>{const result=queue.then(work);queue=result.catch(()=>{});return result;};
 const ready=()=>platform==='android'&&supported===true&&validProject(projectId)&&!!native&&!!api;
 const snapshot=()=>currentUser();
 const active=(who,verified=false)=>{const next=currentUser();return validId(who?.uid)&&next?.uid===who.uid&&
   next.sessionVersion===who.sessionVersion&&(!verified||next.emailVerified===true);};
 const requireUid=(who,verified=false)=>{if(!active(who,verified))throw Error('Connectez-vous au compte Firebase concerné avec une adresse confirmée.');};
 const address=stored=>'/v1/me/notification-devices/'+stored.installationId;
 const emit=(who,result)=>{if(active(who))report(result,who.uid);return result;};
 async function remove(who,stored){
  requireUid(who);
  if(stored.ownerUid!==who.uid)throw Error(mismatch);
  await store.set({...stored,desired:false,confirmed:false});
  lastRegistration=null;
  if(!api)throw Error(removal);
  let response;
  try{response=await api.request(who,'DELETE',address(stored));}catch{throw Error(removal);}
  requireUid(who);
  if(response?.registered!==false)throw Error(removal);
  await store.set({...stored,ownerUid:null,desired:false,confirmed:false});
  return emit(who,{enabled:false});
 }
 async function sync(who,{intent=false,force=false}={}){
  requireUid(who,intent);
  let stored=await store.get(false);
  if(stored?.ownerUid&&stored.ownerUid!==who.uid){if(intent)throw Error(mismatch);return emit(who,{enabled:false,reason:'other-account'});}
  if(!intent&&!stored?.ownerUid)return emit(who,{enabled:false});
  if(!intent&&stored.ownerUid===who.uid&&!stored.desired)return remove(who,stored);
  if(!ready()){if(intent)throw Error(unsupported);return emit(who,{enabled:false,reason:'unavailable'});}
  if(who.emailVerified!==true)return emit(who,{enabled:false,reason:'login'});
  if(intent){
   stored??=await store.get(true);
   const status=await api.request(who,'GET',address(stored));
   requireUid(who,true);
   if(status?.available!==true)throw Error(offline);
   await native.setNotificationChannelAsync(CHANNEL,{name:'Alertes FramManager',importance:native.AndroidImportance.DEFAULT,
    lockscreenVisibility:native.AndroidNotificationVisibility?.PRIVATE});
  }
  let permission=await native.getPermissionsAsync();
  requireUid(who,true);
  if(intent&&!permission?.granted&&permission?.canAskAgain!==false){
   permission=await native.requestPermissionsAsync();
   requireUid(who,true);
  }
  if(!permission?.granted){
   if(stored.ownerUid===who.uid)await remove(who,stored);
   return emit(who,{enabled:false,reason:'permission-denied'});
  }
  if(!intent&&!force&&stored.confirmed&&lastRegistration?.uid===who.uid&&lastRegistration.sessionVersion===who.sessionVersion&&now()-lastRegistration.at<6*3600*1000)
   return emit(who,{enabled:true});
  // Mark the potential subscription before any write. If the response is lost,
  // the normal logout still revokes this installation rather than guessing.
  await store.set({...stored,ownerUid:who.uid,desired:true,confirmed:false});
  try{
   const token=(await native.getExpoPushTokenAsync({projectId}))?.data;
   requireUid(who,true);
   if(!validToken(token))throw Error(unsupported);
   const response=await api.request(who,'PUT',address(stored),{token,platform:'android',consent:true});
   requireUid(who,true);
   if(response?.registered!==true)throw Error(offline);
   await store.set({...stored,ownerUid:who.uid,desired:true,confirmed:true});
   lastRegistration={uid:who.uid,sessionVersion:who.sessionVersion,at:now()};
   return emit(who,{enabled:true});
  }catch(error){emit(who,{enabled:false,reason:'registration-pending'});throw error;}
 }
 function enable(){
  const who=snapshot();
  return serial(()=>{if(removalHold)throw Error(removal);return sync(who,{intent:true});});
 }
 function refresh(force=false){
  const who=snapshot();
  if(!active(who))return Promise.resolve({enabled:false});
  return serial(()=>removalHold?{enabled:false}:sync(who,{force})).catch(error=>{
   emit(who,{enabled:false,reason:'pending'});throw error;
  });
 }
 function disable({logout=false}={}){
  const who=snapshot();
  removalHold++;
  return serial(async()=>{
   if(!active(who))return {enabled:false};
   const stored=await store.get();
   if(!stored||stored.ownerUid===null)return emit(who,{enabled:false});
   if(stored.ownerUid!==who.uid)return emit(who,{enabled:false,reason:'other-account'});
   return remove(who,stored);
  }).catch(error=>{emit(who,{enabled:false,reason:'removal-pending'});throw error;})
    .finally(()=>{if(!logout)removalHold--;});
 }
 function releaseLogout(){removalHold=Math.max(0,removalHold-1);}
 const inFlight=new Set(),seen=new Set();
 async function onTap(response){
  const who=snapshot(),p=response?.notification?.request?.content?.data;
  if(!ready()||removalHold||!active(who,true)||p?.type!=='organisation-alert'||!validId(p?.alertId)||
    Object.keys(p).some(k=>!['type','alertId'].includes(k)))return false;
  if(response?.actionIdentifier&&native.DEFAULT_ACTION_IDENTIFIER&&response.actionIdentifier!==native.DEFAULT_ACTION_IDENTIFIER)return false;
  const key=who.uid+':'+p.alertId;if(inFlight.has(key)||seen.has(key))return false;
  inFlight.add(key);
  try{
   const pref=await store.get();
   if(pref?.ownerUid!==who.uid||pref.desired!==true||pref.confirmed!==true||!active(who,true))return false;
   if(!(await native.getPermissionsAsync())?.granted||!active(who,true))return false;
   const authorized=await api.request(who,'GET','/v1/me/notification-alerts/'+p.alertId,undefined,{fresh:true});
   if(!active(who,true)||removalHold)return false;
   const current=await store.get();
   if(current?.ownerUid!==who.uid||!current.desired||!current.confirmed||!active(who,true)||removalHold)return false;
   let route;
   if(authorized?.kind==='module-link-request'&&validId(authorized.orgId)&&canOpenOrganisation(who.uid,authorized.orgId))
    route={name:'module-links',orgId:authorized.orgId};
   if(authorized?.kind==='support-reply'&&validTicket(authorized.ticketId)&&canOpenSupport(who.uid,authorized.ticketId))
    route={name:'support-thread',ticketId:authorized.ticketId};
   if(authorized?.kind==='support-new')route={name:'settings',supportFromPush:true};
   if(!route)return false;
   go(route);
   if(seen.size>=200)seen.delete(seen.values().next().value);
   seen.add(key);return true;
  }catch{return false;}finally{inFlight.delete(key);}
 }
 function subscribe(){
  if(!ready())return ()=>{};
  let alive=true;
  const consume=async response=>{
   if(!alive||!response)return;
   try{await native.clearLastNotificationResponseAsync?.();}catch{}
   if(alive)await onTap(response);
  };
  const taps=native.addNotificationResponseReceivedListener(response=>{void consume(response);});
  const changes=native.addPushTokenListener(()=>{void refresh(true).catch(()=>{});});
  void native.getLastNotificationResponseAsync().then(response=>consume(response)).catch(()=>{});
  return ()=>{alive=false;taps.remove();changes.remove();};
 }
 return {ready,enable,refresh,disable,releaseLogout,onTap,subscribe};
}
function authenticatedApi({baseUrl,getUser,fetchImpl=globalThis.fetch}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||typeof fetchImpl!=='function')throw Error(unsupported);
 function same(a,b){return a?.uid===b.uid&&a?.sessionVersion===b.sessionVersion;}
 return {request:async(who,method,path,body,{fresh=false}={})=>{
  if(!/^\/v1\/me\/notification-(devices|alerts)\/[a-zA-Z0-9_-]{1,128}$/.test(path)||!['GET','PUT','DELETE'].includes(method))throw Error(unsupported);
  const user=getUser();
  if(!validId(who?.uid)||!same(user,who))throw Error('Le compte a changé.');
  const token=await user.getIdToken({force:fresh});
  if(!token||!same(getUser(),who))throw Error('Le compte a changé.');
  let response,data;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
  try{
   response=await fetchImpl(base.origin+path,{method,redirect:'error',signal:controller.signal,
    headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   data=await response.json();
  }catch{throw Error(offline);}
  finally{clearTimeout(timeout);}
  if(!same(getUser(),who))throw Error('Le compte a changé.');
  if(!response.ok)throw Error(response.status===409?mismatch:offline);
  return data;
 }};
}
module.exports={CHANNEL,configure,authenticatedApi,notificationStore,STORE_KEY};
