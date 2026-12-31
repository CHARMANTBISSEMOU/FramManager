import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {cloudServices} from '../cloudBackup/services';
const c=require('./context.cjs');
const m=require('./inbox.cjs');
const store=m.createReadStore(Storage);
const auth=cloudServices?.auth;
const identity=()=>{const user=auth?.getCurrentUser();return user?.emailVerified?{uid:user.uid,epoch:auth.getSessionVersion()}:null;};
const match=(x,y)=>x?.uid===y?.uid&&x?.epoch===y?.epoch;
const empty=Object.freeze({});
export default function useChatInbox(state,directory,ready,route){
 const [who,W]=useState(identity),[mail,M]=useState({signature:null,data:empty}),[reads,R]=useState(empty),[readError,Q]=useState(false);
 const latest=useRef(null),cache=useRef(empty),refresh=useRef(null),readRef=useRef(empty),sessionRef=useRef(null);
 const allowed=ready?m.scopes(state,directory,who?.uid):[],remote=allowed.filter(s=>s.mode==='owner'||s.mode==='member');
 const session=[state.session??'',who?.uid??'',who?.epoch??''].join('/');
 const signature=session+'|'+remote.map(s=>s.key+'/'+s.arrivalDate).join('|');
 const localReader=m.readIdentity('local',state.session),onlineReader=m.readIdentity('owner',state.session,who?.uid);
 const readSignature=[localReader,onlineReader].filter(Boolean).join('|');
 const readers=[localReader,onlineReader].filter(Boolean);
 latest.current={allowed,remote,route,session,signature,readers,ready};
 useEffect(()=>{const unsub=auth?.subscribe(()=>{const value=identity();W(old=>match(old,value)?old:value);});W(identity());return unsub;},[]);
 useEffect(()=>{
  let alive=true;sessionRef.current=readSignature;readRef.current=empty;R(empty);Q(false);
  for(const id of readers)void store.read(id).then(keys=>{if(alive){const next={...readRef.current,[id]:new Set([...(readRef.current[id]??[]),...keys])};readRef.current=next;R(next);}});
  return()=>{alive=false;};
 },[readSignature]);
 useEffect(()=>{
  let alive=true,active=AppState.currentState==='active',generation=0,cursor=0;
  const inFlight=new Map();cache.current=empty;M({signature,data:empty});
  const valid=n=>alive&&active&&AppState.currentState==='active'&&n===generation&&latest.current.signature===signature&&match(who,identity());
  function put(key,result){cache.current={...cache.current,[key]:result};M({signature,data:cache.current});}
  async function read(key){
   if(!valid(generation)||inFlight.has(key))return;
   const s=latest.current.remote.find(x=>x.key===key);if(!s)return;
   const n=generation,tag={};inFlight.set(key,tag);
   try{const result=await m.refreshScope(cloudServices.contextChat,s,cache.current[key]);if(valid(n)){
    const current=cache.current[key],rows=[...new Map([...(result.rows??[]),...(current?.optimistic??[])].map(x=>[x.id,x])).values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(-20);
    put(key,{...result,rows});
   }}
   catch(e){if(valid(n))put(key,{status:'error',rows:[],error:e.message});}
   finally{if(inFlight.get(key)===tag)inFlight.delete(key);}
  }
  function tick(){
   if(!valid(generation)||!ready||!who?.uid||!cloudServices?.contextChat)return;
   const all=latest.current.remote.map(s=>s.key);let priority=null;
   const r=latest.current.route;
   try{if(r.name==='company-chat-context'&&r.kind){priority=m.scopeKey(r,r.remote?'member':'owner');}}catch{}
   const batch=m.nextBatch(all,cursor,priority,2);cursor=batch.cursor;for(const key of batch.keys)void read(key);
  }
  refresh.current={signature,run:key=>{if(!key)tick();else void read(key);},merge:(key,row)=>{
   if(!valid(generation)||!latest.current.remote.some(s=>s.key===key))return;
   const old=cache.current[key]??{},rows=[...new Map([...(old.rows??[]),row].map(x=>[x.id,x])).values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(-20);
   put(key,{status:'ready',rows,optimistic:[...(old.optimistic??[]),row].slice(-20)});
  }};
  tick();const timer=setInterval(tick,6000),sub=AppState.addEventListener('change',v=>{
   active=v==='active';generation++;inFlight.clear();cache.current=empty;M({signature,data:empty});if(active)tick();
  });
  return()=>{alive=false;generation++;clearInterval(timer);sub.remove();if(refresh.current?.signature===signature)refresh.current=null;};
 },[signature,ready]);
 const current=mail.signature===signature?mail.data:empty;
 const rows=m.entries(state,allowed,current,reads);
 function markItems(items){
  const context=latest.current;if(!context.ready)return;
  const groups={};
  for(const row of items??[]){
   if(row.own||!context.readers.includes(row.scope.reader)||!context.allowed.some(s=>s.key===row.scope.key&&s.reader===row.scope.reader))continue;
   if(readRef.current[row.scope.reader]?.has(row.key))continue;
   (groups[row.scope.reader]??=[]).push(row.key);
  }
  if(!Object.keys(groups).length)return;
  const next={...readRef.current};for(const [id,keys] of Object.entries(groups)){next[id]=new Set([...(next[id]??[]),...keys]);}
  readRef.current=next;R(next);
  for(const [id,keys] of Object.entries(groups))void store.mark(id,keys).catch(()=>{if(sessionRef.current===readSignature){const again={...readRef.current,[id]:new Set([...(readRef.current[id]??[])].filter(k=>!keys.includes(k)))};readRef.current=again;R(again);Q(true);}});
 }
 const keyFor=(value,online,isRemote)=>m.scopeKey(value,online?(isRemote?'member':'owner'):'local');
 function markRoom(value,online,isRemote,messages){const key=keyFor(value,online,isRemote),s=latest.current.allowed.find(x=>x.key===key);if(s)markItems(messages.map(row=>m.item(s,row)).filter(Boolean));}
 return {rows,unread:rows.filter(x=>x.unread).length,loading:remote.some(s=>!current[s.key]),error:remote.some(s=>current[s.key]?.status==='error'),readError,
  refresh:()=>refresh.current?.run(),room:(scope,online,isRemote)=>current[keyFor(scope,online,isRemote)],
  refreshRoom:(scope,online,isRemote)=>refresh.current?.run(keyFor(scope,online,isRemote)),mergeRoom:(scope,online,isRemote,row)=>refresh.current?.merge(keyFor(scope,online,isRemote),row),
  markItems,markRoom,markGeneral:(orgId,messages)=>{const s=latest.current.allowed.find(x=>x.mode==='local-general'&&x.orgId===orgId);if(s)markItems(messages.map(row=>m.item(s,row)).filter(Boolean));},allowed,isCurrent:row=>latest.current.allowed.some(s=>s.key===row.scope.key&&s.reader===row.scope.reader)&&(!row.scope.uid||match(who,identity()))};
}
