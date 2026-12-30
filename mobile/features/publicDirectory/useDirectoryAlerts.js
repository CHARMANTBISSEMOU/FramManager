import {useEffect,useState} from 'react';
import {AppState} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {cloudServices} from '../cloudBackup/services';
const {directoryAlerts,markRead}=require('./alerts.cjs');
const empty={sent:[],received:[],pending:[],unread:[],count:0,uid:null,error:null};
const storeKey=uid=>'frammanager.directory.alerts.read.'+uid;
let readTail=Promise.resolve();
async function readKeys(uid){
 try{const data=JSON.parse(await Storage.getItem(storeKey(uid))||'[]');return Array.isArray(data)?data.filter(x=>typeof x==='string'):[];}catch{return [];}
}
export function markDirectoryResponseRead(uid,row){
 if(!uid||row.status==='pending'||row.requesterUid!==uid)return Promise.resolve();
 const task=readTail.catch(()=>{}).then(async()=>{await Storage.setItem(storeKey(uid),JSON.stringify(markRead(await readKeys(uid),row)));});
 readTail=task;return task;
}
export default function useDirectoryAlerts(state,ready){
 const [current,C]=useState(empty),[,S]=useState(0);
 const services=cloudServices,user=services?.auth.getCurrentUser(),uid=user?.uid;
 const owned=state.organisations.filter(o=>o.owner===state.session&&o.directoryOnlineUid===uid).map(o=>o.id);
 const ownedKey=owned.sort().join('|');
 useEffect(()=>services?.auth.subscribe(()=>S(n=>n+1)),[services]);
 useEffect(()=>{
  let active=true,busy=false;
  C(empty);
  if(!ready||!uid||!user?.emailVerified||!services)return;
  const load=async()=>{
   if(!active||busy||AppState.currentState!=='active')return;busy=true;
   try{
    const result=await directoryAlerts(services.joinRequests,owned,await readKeys(uid));
    if(active&&services.auth.getCurrentUser()?.uid===uid)C({...result,uid,error:null});
   }catch(e){if(active&&services.auth.getCurrentUser()?.uid===uid)C(prev=>({...prev,uid,error:e.message}));}
   finally{busy=false;}
  };
  void load();const timer=setInterval(load,6000);const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});
  return ()=>{active=false;clearInterval(timer);sub.remove();};
 },[ready,uid,user?.emailVerified,ownedKey]);
 return current.uid===uid?current:empty;
}
