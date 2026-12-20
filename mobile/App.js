import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import Storage from 'expo-sqlite/kv-store';
import AccessScreens from './features/access/AccessScreens';
import BandSettings from './features/bandSettings/BandSettings';
import Reports from './features/reports/Reports';
import Sales from './features/sales/Sales';
import Inventory from './features/inventory/Inventory';
import {Action,ui,colors} from './features/access/chrome';

const {createStartupUpdateRunner}=require('./startup-update');
const {initialState}=require('./features/access/model.cjs');
const runStartup=createStartupUpdateRunner(Updates,{enabled:!__DEV__});
const storageKey='frammanager-v2-local-state-v1';
const home={name:'home'};
const tabs=[['home','Accueil','⌂'],['directory','Annuaire','▤'],['account','Compte','◉'],['settings','Paramètres','⚙']];
const tabScreens=new Set(['home','directory','account','login','settings','company','farm','band','reports','sales','expenses','result','archives']);
const idOf=(route)=>[route.name,route.orgId,route.farmId,route.bandId,route.requestId,route.memberId,route.roleId,route.saleDate,route.person,route.kind,route.itemId,route.subject,route.price].join('/');
function useLocalState() {
 const [state,setState]=useState(initialState),[storageMessage,setStorageMessage]=useState(null);
 const current=useRef(state),loaded=useRef(false),canWrite=useRef(true),queue=useRef(Promise.resolve());
 useEffect(()=>{
   let alive=true;
   (async()=>{
    try {
     const raw=await Storage.getItem(storageKey);
     if(!alive)return;
     if(raw){
      const result=JSON.parse(raw);
      if(result?.schema!==1||!Array.isArray(result.organisations)||!Array.isArray(result.requests))throw new Error('Format local inconnu');
      current.current=result;setState(result);
     }
    } catch {
     if(!alive)return;
     canWrite.current=false;setStorageMessage('Le stockage local est indisponible. Aucune donnée existante n’a été remplacée.');
    } finally {if(alive)loaded.current=true;}
   })();
   return ()=>{alive=false;};
 },[]);
 function commit(update){
   const task=queue.current.catch(()=>undefined).then(async()=>{
     if(!loaded.current)throw new Error('Le stockage se prépare. Réessayez dans un instant.');
     if(!canWrite.current)throw new Error('Le stockage local est indisponible. Aucune modification n’a été enregistrée.');
     const next=update(current.current);
     if(next===current.current)return next;
     try{await Storage.setItem(storageKey,JSON.stringify(next));}catch{throw new Error('L’enregistrement local a échoué. Vos modifications n’ont pas été validées.');}
     current.current=next;setState(next);return next;
   });
   queue.current=task;return task;
 }
 return {state,commit,storageMessage};
}
function Parcours({updateReady}) {
 const [stack,setStack]=useState([home]);
 const {state,commit,storageMessage}=useLocalState();
 const route=stack.at(-1),salesRef=useRef(null);
 const salesRoute=route.name.startsWith('sales')||route.name.startsWith('result');
 const salesForm=route.name==='sales-edit';
 const go=(next,options={})=>setStack(prev=>options.replace?[...prev.slice(0,-1),next]:[...prev,next]);
 const back=()=>setStack(prev=>prev.length>1?prev.slice(0,-1):prev);
 const reset=()=>setStack([home]);
 useEffect(()=>{
  const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
    if(stack.length<=1)return false;
    if(salesForm&&salesRef.current)salesRef.current.requestBack();
    else back();
    return true;
  });return()=>sub.remove();
 },[stack.length,salesForm]);
 const isHome=route.name==='home';
 const tab=route.name==='login'?'account':tabs.some(([key])=>route.name===key)?route.name:'home';
 const showTabs=tabScreens.has(route.name);
 const onTab=name=>{if(name===tab&&route.name===name)return;setStack(name==='home'?[home]:[home,{name}]);};
 return <SafeAreaView style={ui.screen}>
  <StatusBar style="dark"/>
  <View style={[ui.top,isHome&&ui.topHome]}>
    {isHome?<View style={ui.topRow}><View style={ui.logo} accessibilityLabel="FaremManager"><Text style={ui.logoText}>FM</Text></View>
      <Action compact label={state.session?'Compte':'Ouvrir mon espace'} mode="outline" onPress={()=>go({name:state.session?'account':'login'})}/>
    </View>:<View style={ui.topRow}><Pressable accessibilityRole="button" accessibilityLabel="Retour" hitSlop={8} onPress={()=>salesForm&&salesRef.current?salesRef.current.requestBack():back()} style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:pressed?colors.soft:colors.base,alignItems:"center",justifyContent:"center"})}><Text style={{fontSize:30,lineHeight:32,color:colors.navy}}>‹</Text></Pressable>{salesForm&&<Action compact label="Enregistrer" onPress={()=>salesRef.current?.save()}/>} {route.name==='result-preview'&&<><Text accessibilityRole="header" style={ui.tileTitle}>Aperçu PDF</Text><View style={{width:62}}/></>}</View>}
  </View>
  {updateReady&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={ui.note}>Mise à jour téléchargée. Fermez complètement puis rouvrez FaremManager quand vous êtes prêt à l’appliquer.</Text>}
  {storageMessage&&<Text accessibilityRole="alert" style={ui.note}>{storageMessage}</Text>}
  <ScrollView key={idOf(route)} keyboardShouldPersistTaps="handled" contentContainerStyle={[ui.body,isHome&&ui.homeBody]}>
   {route.name.startsWith('inventory-')?<Inventory key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:salesRoute?<Sales key={idOf(route)} ref={salesRef} state={state} route={route} go={go} back={back} commit={commit}/>:(route.name.startsWith('report')||route.name.startsWith('expense'))?<Reports key={idOf(route)+'/'+(route.date??route.rowId??'')} state={state} route={route} go={go} back={back} commit={commit}/>:['band-settings','band-participants','band-formula','band-initial','band-adjustment'].includes(route.name)?<BandSettings key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:<AccessScreens key={idOf(route)} state={state} route={route} go={go} back={back} reset={reset} commit={commit}/>}
  </ScrollView>
  {showTabs&&<View accessibilityRole="tablist" style={{flexDirection:'row',backgroundColor:colors.white,borderTopColor:colors.line,borderTopWidth:1}}>{tabs.map(([name,label,icon])=><Pressable key={name} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:tab===name}} onPress={()=>onTab(name)} style={({pressed})=>({flex:1,alignItems:'center',justifyContent:'center',minHeight:54,paddingHorizontal:2,backgroundColor:pressed?colors.soft:colors.white})}><Text style={{fontSize:20,color:tab===name?colors.navy:colors.quiet}}>{icon}</Text><Text numberOfLines={1} style={{fontSize:11,color:tab===name?colors.navy:colors.quiet,fontWeight:tab===name?'800':'500'}}>{label}</Text></Pressable>)}</View>}
 </SafeAreaView>;
}
export default function App() {
 const [updateReady,setUpdateReady]=useState(false);
 useEffect(()=>{
   let mounted=true;
   runStartup().then(result=>{if(mounted&&result==='restart-needed')setUpdateReady(true);});
   return()=>{mounted=false;};
 },[]);
 return <SafeAreaProvider><Parcours updateReady={updateReady}/></SafeAreaProvider>;
}
