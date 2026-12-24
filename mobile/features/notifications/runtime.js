import {useEffect,useRef,useState} from 'react';
import {AppState,Platform} from 'react-native';
import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import {cloudServices} from '../cloudBackup/services';
import {supportApi} from '../support/services';
import {remoteLinks} from '../moduleLinks/remote-services';
import {loadExpoNotifications} from './ExpoNotifications';
const {newId}=require('../support/support.cjs');
const access=require('../access/model.cjs');
const {configure,authenticatedApi,notificationStore}=require('./controller.cjs');

const auth=cloudServices?.auth;
const currentUser=()=>{
 const current=auth?.getCurrentUser();
 return current?{...current,sessionVersion:auth.getSessionVersion(),getIdToken:auth.getIdToken}:null;
};
const extra=Constants?.expoConfig?.extra;
const supported=Platform.OS==='android'&&Constants?.executionEnvironment!=='storeClient'&&
 extra?.frammanagerAndroidPushReady===true&&process.env.EXPO_PUBLIC_FRAMMANAGER_PUSH_ENABLED==='true';
const projectId=extra?.eas?.projectId??Constants?.easConfig?.projectId;
const native=supported?loadExpoNotifications():null;
let api=null;
if(supported&&auth&&process.env.EXPO_PUBLIC_FRAMMANAGER_PUSH_API_ORIGIN){
 try{api=authenticatedApi({baseUrl:process.env.EXPO_PUBLIC_FRAMMANAGER_PUSH_API_ORIGIN,getUser:currentUser});}catch{}
}
const store=notificationStore(Storage,newId);
const listeners=new Set();
let status={enabled:false}, owner=null, navigation=null;
const notify=()=>{for(const fn of listeners)fn();};
const driver=configure({native,api,store,currentUser,platform:Platform.OS,supported,projectId,
 go:route=>navigation?.go(route),
 canOpenOrganisation:(uid,orgId)=>{
  // The notification API already revalidated the recipient. For remote links,
  // the destination screen independently rechecks the live Firebase identity.
  if(remoteLinks?.identity()?.uid===uid)return true;
  const state=navigation?.state;
  const org=state&&access.orgOf(state,orgId);
  return !!state?.session&&org?.owner===state.session&&!!access.memberOf(org,state.session);
 },
 canOpenSupport:()=>!!navigation&&!!supportApi,
 report:(result,uid)=>{status=result;owner=uid;notify();}
});
function signOutIdentityIsCurrent(original){
 const next=currentUser();
 return !!next&&next.uid===original.uid&&next.sessionVersion===original.sessionVersion;
}
export async function signOutWithNotifications(){
 const original=currentUser();
 if(!original)return;
 try{
  await driver.disable({logout:true});
  if(signOutIdentityIsCurrent(original))await auth.signOut();
 }finally{driver.releaseLogout();}
}
export function usePushBridge({state,go,ready}){
 const latest=useRef({state,go});
 latest.current={state,go};
 useEffect(()=>{
  if(!ready||!driver.ready())return;
  const handle={get state(){return latest.current.state;},go:route=>latest.current.go(route)};
  navigation=handle;
  const stop=driver.subscribe();
  const foreground=AppState?.addEventListener?.('change',next=>{if(next==='active')void driver.refresh().catch(()=>{});});
  let lastIdentity=null;
  const update=()=>{
   const user=currentUser(), key=user&&[user.uid,user.sessionVersion,user.emailVerified].join('/');
   if(lastIdentity===key)return;
   lastIdentity=key;
   owner=null;status={enabled:false};notify();
   if(user)void driver.refresh().catch(()=>{});
  };
  const account=auth?.subscribe(update);
  update();
  return ()=>{if(navigation===handle)navigation=null;stop();account?.();foreground?.remove();};
 },[ready]);
}
export function usePushSettings(){
 const [,refresh]=useState(0);
 useEffect(()=>{
  const update=()=>refresh(v=>v+1);
  listeners.add(update);
  const stop=auth?.subscribe(update);
  return ()=>{listeners.delete(update);stop?.();};
 },[]);
 const user=currentUser();
 return {available:driver.ready(),connected:user?.emailVerified===true,status:owner===user?.uid?status:{enabled:false},
  enable:driver.enable,disable:driver.disable};
}
