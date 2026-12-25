import React,{useEffect,useRef,useState} from 'react';
import {AppState,View} from 'react-native';
import {Text} from '../layout/AppText';
import {ui} from '../access/chrome';
import {cloudServices as services} from './services';
const {syncStatus}=require('../access/settings-sync.cjs');
const {mutationOf}=require('./model.cjs');

export default function SyncStatus({state,user}){
 const [proof,setProof]=useState(null);
 const current=useRef(state);current.current=state;
 const uid=user?.uid,mutation=mutationOf(state),revision=state.cloudBackupMeta?.revision,sessionVersion=services?.auth.getSessionVersion?.();
 useEffect(()=>{
  let active=true, generation=0;
  const clear=()=>{generation++;if(active)setProof(null);};
  if(state.cloudResetPending||!services||!uid||!user.emailVerified||!state.localProfile||state.session!==state.localProfile.id){setProof(null);return;}
  const run=async()=>{
   const request=++generation;setProof({pending:true});
   try{
    const result=await services.sync.verify({getState:()=>current.current,expectedUid:uid});
    if(active&&request===generation)setProof({...result,sessionVersion});
   }catch{if(active&&request===generation)setProof({error:true});}
  };
  if(AppState.currentState==null||AppState.currentState==='active')run();
  const sub=AppState.addEventListener?.('change',v=>v==='active'?run():clear());
  const timer=setInterval(()=>{if(AppState.currentState==='active')run();},4*60*1000);
  const unsubscribe=services.auth.subscribe(()=>{if(services.auth.getSessionVersion?.()!==sessionVersion||services.auth.getCurrentUser()?.uid!==uid)clear();});
  return ()=>{active=false;generation++;clearInterval(timer);sub?.remove();unsubscribe?.();};
 },[uid,user?.emailVerified,mutation,revision,state.session,sessionVersion,state.cloudResetPending]);
 const currentProof=proof?.matched&&proof.sessionVersion!==sessionVersion?null:proof;
 const recovery=services?.auth.sessionRecoveryState?.();
 const sync=!uid&&['pending','offline','storage-error'].includes(recovery)?{synced:false,message:'Connexion conservée ou en cours de vérification. Les données locales restent intactes.'}:syncStatus(state,user,!!services,Date.now(),currentProof);
 return <View style={ui.box} accessibilityLiveRegion="polite">
  <Text style={[ui.tileTitle,{color:sync.synced?'#17643C':'#9C2424'}]}>{sync.synced?'✓ Synchronisées':proof?.pending?'Vérification en cours…':'× Non synchronisées'}</Text>
  <Text style={ui.muted}>{sync.message}</Text>
 </View>;
}
