import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {cloudServices} from './services';
const {backupMeta,mutationOf}=require('./model.cjs');

export default function useCloudBackupAuto(state,commit,ready){
 const ref=useRef({state,commit});
 ref.current={state,commit};
 const [seq,signal]=useState(0);
 useEffect(()=>{
  if(!cloudServices)return;
  const unsubscribe=cloudServices.auth.subscribe(()=>signal(n=>n+1));
  const restore=()=>{void cloudServices.auth.restoreSession().catch(()=>{});};
  restore();
  const focus=AppState?.addEventListener?.('change',v=>{if(v==='active'){restore();signal(n=>n+1);cloudServices.diagnosticDelivery?.flush();void cloudServices.activityReporting?.ping(ref.current.state);}});
  const restoreTimer=setInterval(()=>{if(AppState?.currentState==='active'&&cloudServices.auth.sessionRecoveryState()==='offline')restore();},60000);
  const diagnosticTimer=cloudServices.diagnosticDelivery?setInterval(()=>{if(AppState.currentState==='active')cloudServices.diagnosticDelivery.flush();},60000):null;
  return ()=>{unsubscribe();focus?.remove();clearInterval(restoreTimer);if(diagnosticTimer!==null)clearInterval(diagnosticTimer);};
 },[]);
 useEffect(()=>{
  if(!ready||!cloudServices?.activityReporting)return;
  const timer=setTimeout(()=>{if(AppState.currentState==='active')void cloudServices.activityReporting.ping(ref.current.state);},5000);
  const periodic=setInterval(()=>{if(AppState.currentState==='active')void cloudServices.activityReporting.ping(ref.current.state);},60000);
  return ()=>{clearTimeout(timer);clearInterval(periodic);};
 },[ready,state,seq]);
 useEffect(()=>{
  const uid=cloudServices?.auth.getCurrentUser()?.uid;
  if(!uid||!ready||state.cloudResetPending||state.cloudBackupPreference?.uid!==uid||!state.cloudBackupPreference.enabled||
     backupMeta(state,uid)===null||state.cloudBackupMeta.localMutation===mutationOf(state))return;
  let active=true, retry;
  const run=async()=>{
   try{await cloudServices.sync.flush({getState:()=>ref.current.state,commit:f=>ref.current.commit(f),expectedUid:uid,automatic:true});}
   catch(e){if(active&&e.code==='offline'&&!retry)retry=setTimeout(run,60000);}
  };
  const timer=setTimeout(run,1800);
  return ()=>{active=false;clearTimeout(timer);clearTimeout(retry);};
 },[ready,state,seq]);
}
