import {useEffect,useState} from 'react';
import {AppState} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {cloudServices} from '../cloudBackup/services';
const {collectPages,responseKey,markRead}=require('./alerts.cjs');
const empty={sent:[],received:[],pending:[],unread:[],count:0,uid:null,error:null,queued:0,blocked:0};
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
 const services=cloudServices,user=services?.auth.getCurrentUser(),uid=services?.memberOffline.current();
 const owned=state.organisations.filter(o=>o.owner===state.session&&o.directoryOnlineUid===uid).map(o=>o.id);
 const ownedKey=owned.sort().join('|');
 useEffect(()=>services?.auth.subscribe(()=>S(n=>n+1)),[services]);
 useEffect(()=>{
  let active=true,busy=false;
  C(prev=>prev.uid===uid?prev:empty);
  if(!ready||!uid||!services)return;
  const load=async()=>{
   if(!active||busy||AppState.currentState!=='active')return;busy=true;
   try{
    // Restore cached membership immediately, even before the network check.
    const cached=await services.memberOffline.membershipRows(uid),outbox=await services.memberOffline.pending(uid);
    if(active&&services.memberOffline.current()===uid)C(prev=>({...prev,sent:cached,uid,queued:outbox.length,blocked:outbox.filter(x=>x.blocked).length}));
    if(!services.auth.getCurrentUser())await services.auth.maintainSession().catch(()=>{});
    if(services.memberOffline.current()!==uid)return;
    const {rows:sent,offline}=await services.memberOffline.refreshMemberships(uid);
    const keys=await readKeys(uid),unread=sent.filter(row=>row.status!=='pending'&&!keys.includes(responseKey(row)));
    if(active&&services.memberOffline.current()===uid)C(prev=>({...prev,...(offline?{received:[],pending:[]}:{}),sent,unread,uid,count:unread.length+(offline?0:prev.pending.length),error:offline?'Hors ligne · données locales conservées':null}));
    if(offline)return;
    const received=(await Promise.all([...new Set(owned)].map(id=>collectPages(cursor=>services.joinRequests.listReceived(id,cursor))))).flat();
    const pending=received.filter(row=>row.status==='pending');
    if(active&&services.memberOffline.current()===uid)C({...empty,sent,received,pending,unread,count:pending.length+unread.length,uid,error:null,queued:outbox.length,blocked:outbox.filter(x=>x.blocked).length});
    void services.memberOffline.prime(uid,sent).catch(()=>{});
    void services.memberOffline.flush(uid).catch(()=>{});
   }catch(e){if(active&&services.memberOffline.current()===uid){const sent=await services.memberOffline.membershipRows(uid).catch(()=>[]);if(active)C(prev=>({...prev,sent,uid,error:e.message}));}}
   finally{busy=false;}
  };
  void load();const timer=setInterval(load,6000);const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});
  return ()=>{active=false;clearInterval(timer);sub.remove();};
 },[ready,uid,ownedKey]);
 return current.uid===uid?current:empty;
}
