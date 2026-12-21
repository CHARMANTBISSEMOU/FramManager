'use strict';
const CHANNEL='organisation-alerts';
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const granted=p=>p?.granted===true||p?.ios?.status===2;
function configure({native,api,consent,currentUid,isPhysical,platform,projectId,installationId,go,canOpenOrganisation}){
 let chain=Promise.resolve();
 const serial=work=>{const out=chain.then(work);chain=out.catch(()=>{});return out;};
 const record=(uid,enabled)=>consent.set(uid,enabled);
 const unregister=uid=>api.request(uid,'DELETE','/v1/me/notification-devices/'+installationId);
 async function sync(uid,{prompt=false}={}){
  if(!validId(uid)||uid!==currentUid()||!validId(installationId))return {enabled:false};
  if(!isPhysical||!['android','ios'].includes(platform)||!projectId)return {enabled:false,reason:'native-unavailable'};
  if(!prompt&&await consent.get(uid)!==true){await unregister(uid);return {enabled:false};}
  if(platform==='android')await native.setNotificationChannelAsync(CHANNEL,{name:'Alertes des entreprises',importance:native.AndroidImportance.DEFAULT});
  let permission=await native.getPermissionsAsync();
  if(prompt&&!granted(permission)&&permission.canAskAgain!==false)permission=await native.requestPermissionsAsync();
  if(uid!==currentUid())return {enabled:false};
  if(!granted(permission)){
   await record(uid,false);await unregister(uid);return {enabled:false,reason:'permission-denied'};
  }
  if(prompt)await record(uid,true);
  const token=(await native.getExpoPushTokenAsync({projectId})).data;
  if(uid!==currentUid()||await consent.get(uid)!==true)return {enabled:false};
  await api.request(uid,'PUT','/v1/me/notification-devices/'+installationId,{token,platform,consent:true});
  return {enabled:true};
 }
 const enable=()=>serial(()=>sync(currentUid(),{prompt:true}));
 const refresh=()=>serial(()=>sync(currentUid()));
 const disable=()=>serial(async()=>{
  const uid=currentUid();if(!validId(uid))return {enabled:false};
  await record(uid,false);await unregister(uid);return {enabled:false};
 });
 const inFlight=new Set(),seen=new Set();
 async function onTap(response){
  const uid=currentUid(),p=response?.notification?.request?.content?.data;
  if(!validId(uid)||p?.type!=='organisation-alert'||!validId(p.alertId))return false;
  const key=uid+':'+p.alertId;if(inFlight.has(key)||seen.has(key))return false;
  inFlight.add(key);
  try{
   const authorized=await api.request(uid,'GET','/v1/me/notification-alerts/'+p.alertId);
   if(uid!==currentUid()||authorized?.kind!=='module-link-request'||!validId(authorized.orgId)||!canOpenOrganisation(uid,authorized.orgId))return false;
   go({name:'module-links',orgId:authorized.orgId});
   if(seen.size>=200)seen.delete(seen.values().next().value);
   seen.add(key);return true;
  }catch{return false;}finally{inFlight.delete(key);}
 }
 function subscribe(){
  const taps=native.addNotificationResponseReceivedListener(x=>{void onTap(x);});
  const changes=native.addPushTokenListener(()=>{void refresh().catch(()=>{});});
  void native.getLastNotificationResponseAsync().then(x=>x&&onTap(x)).catch(()=>{});
  return ()=>{taps.remove();changes.remove();};
 }
 return {enable,refresh,disable,onTap,subscribe};
}
function authenticatedApi({baseUrl,getUser,fetchImpl}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw new Error('Adresse HTTPS serveur requise.');
 return {request:async(uid,method,path,body)=>{
  const user=getUser();if(user?.uid!==uid)throw new Error('Compte changé.');
  const auth=await user.getIdToken();
  if(getUser()?.uid!==uid)throw new Error('Compte changé.');
  const r=await fetchImpl(base.toString().replace(/\/$/,'')+path,{method,headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok)throw new Error('Notifications indisponibles.');
  return r.json();
 }};
}
module.exports={CHANNEL,configure,authenticatedApi};
