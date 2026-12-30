import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {File} from 'expo-file-system';
import {cloudServices} from '../cloudBackup/services';
const {syncPublishedPhoto}=require('./photo-sync.cjs');
export default function usePhotoSync(state,ready){
 const [seq,S]=useState(0),latest=useRef(state),running=useRef(false),done=useRef(new Map());
 latest.current=state;
 useEffect(()=>cloudServices?.auth.subscribe(()=>S(n=>n+1)),[]);
 const uid=cloudServices?.auth.getCurrentUser()?.uid;
 const signature=JSON.stringify(state.organisations.filter(o=>o.owner===state.session&&o.published&&o.directoryOnlineUid===uid&&typeof o.directoryPhotoVisibility==='boolean').map(o=>[o.id,o.photo??null,o.directoryPhotoVisibility]));
 useEffect(()=>{
  if(!cloudServices)return;
  let active=true;
  const run=async()=>{
   if(!ready||!uid||!cloudServices||running.current||AppState.currentState!=='active')return;
   const user=cloudServices.auth.getCurrentUser();if(user?.uid!==uid||!user.emailVerified)return;
   running.current=true;
   try{
    for(const org of latest.current.organisations){
     if(!active||cloudServices.auth.getCurrentUser()?.uid!==uid)break;
     if(org.owner!==latest.current.session||!org.published||org.directoryOnlineUid!==uid||typeof org.directoryPhotoVisibility!=='boolean')continue;
     const token=JSON.stringify([uid,org.photo??null,org.directoryPhotoVisibility]);
     if(done.current.get(org.id)===token)continue;
     try{
      await syncPublishedPhoto({state:latest.current,orgId:org.id,user,api:cloudServices.publicDirectory,
       loadPhoto:async(uri,max)=>{if(!/^file:\/\//i.test(uri))throw Error('Photo locale indisponible.');const f=new File(uri);if(!f.exists||!f.size||f.size>max)throw Error('Photo locale indisponible.');return new Uint8Array(await f.arrayBuffer());}});
      if(active)done.current.set(org.id,token);
     }catch{/* Retry after network recovery; never discard the local image. */}
    }
   }finally{running.current=false;}
  };
  const timer=setTimeout(run,1000),period=setInterval(run,30000),focus=AppState.addEventListener('change',v=>{if(v==='active')void run();});
  return()=>{active=false;clearTimeout(timer);clearInterval(period);focus.remove();};
 },[ready,uid,signature,seq]);
}
