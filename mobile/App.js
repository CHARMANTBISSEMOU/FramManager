import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import ScrollView from './features/layout/FocusedScrollView';
import UpdateBanner from './features/updates/UpdateBanner';
import useCloudBackupAuto from './features/cloudBackup/auto';
import {usePushBridge} from './features/notifications/runtime';
import * as Updates from 'expo-updates';
import Storage from 'expo-sqlite/kv-store';
import AccessScreens from './features/access/AccessScreens';
import BandSettings from './features/bandSettings/BandSettings';
import Reports from './features/reports/Reports';
import Sales from './features/sales/Sales';
import Partners from './features/partners/Partners';
import Inventory from './features/inventory/Inventory';
import FeedStores from './features/feed/FeedStores';
import ModuleHub from './features/navigation/ModuleHub';
import ModuleIcon from './features/navigation/ModuleIcon';
import LinkScreens from './features/moduleLinks/LinkScreens';
import CompanyChat from './features/companyChat/CompanyChat';
import ContextChat from './features/companyChat/ContextChat';
import useChatInbox from './features/companyChat/useChatInbox';
import Alerts from './features/alerts/Alerts';
import OwnerAudit from './features/alerts/OwnerAudit';
import useDirectoryAlerts from './features/publicDirectory/useDirectoryAlerts';
import usePhotoSync from './features/publicDirectory/usePhotoSync';
import useVetPhotoPreparation from './features/reports/useVetPhotoPreparation';
import SharedScreens from './features/sharedWorkspace/Screens';
import ConflictScreen from './features/sharedWorkspace/ConflictScreen';
import useOwnerSync from './features/sharedWorkspace/useOwnerSync';
import StoreOps from './features/storeOps/StoreOps';
import FeedForecast from './features/feedForecast/FeedForecast';
import VetForecast from './features/vetForecast/VetForecast';
import {Text,TextSizeProvider} from './features/layout/AppText';
import Extensions from './features/extensions/Extensions';
import GuideNarration from './features/extensions/GuideNarration';
import {ui,colors} from './features/access/chrome';

const {createStartupUpdateRunner}=require('./startup-update');
const access=require('./features/access/model.cjs');
const {initialState}=access;
const runStartup=createStartupUpdateRunner(Updates,{enabled:!__DEV__});
const {createLocalState}=require('./features/storage/local-state.cjs');
const home={name:'home'};
const navigation=require('./features/navigation/modules.cjs');
const {alertSummary}=require('./features/alerts/model.cjs');
const {getLevel}=require('./features/layout/text-size.cjs');
const idOf=(route)=>[route.name,route.orgId,route.farmId,route.bandId,route.requestId,route.memberId,route.roleId,route.saleDate,route.date,route.rowId,route.person,route.accountId,route.kind,route.groupId,route.itemId,route.storeId,route.subject,route.price].join('/');
function useLocalState() {
 const [state,setState]=useState(initialState),[storageMessage,setStorageMessage]=useState(null);
 const [storageLoading,setStorageLoading]=useState(true);
 const local=useRef(null),pendingSave=useRef(null);
 if(!local.current)local.current=createLocalState(Storage);
 useEffect(()=>{
   let alive=true;
   local.current.load().then(result=>{if(alive){setState(result);setStorageLoading(false);}},error=>{if(alive){setStorageMessage(error.message);setStorageLoading(false);}});
   return ()=>{alive=false;};
 },[]);
 function commit(update){
  const task=local.current.commit(update).then(next=>{setState(next);return next;});
  pendingSave.current=task;
  const clear=()=>{if(pendingSave.current===task)pendingSave.current=null;};
  task.then(clear,clear);
  return task;
 }
 const waitForSave=async()=>{while(pendingSave.current)await pendingSave.current;};
 return {state,commit,storageMessage,storageLoading,waitForSave};
}
function Parcours({updateReady}) {
 const [stack,setStack]=useState([home]);
 const {state,commit,storageMessage,storageLoading,waitForSave}=useLocalState();
 useCloudBackupAuto(state,commit,!storageLoading&&!storageMessage);
 usePhotoSync(state,!storageLoading&&!storageMessage);
 const route=stack.at(-1),salesRef=useRef(null);
 useVetPhotoPreparation(state,commit,!storageLoading&&!storageMessage,route);
 const salesRoute=route.name.startsWith('sales')||route.name.startsWith('result');
 const saleOrg=route.name==='sales-edit'?access.orgOf(state,route.orgId):null;
 const saleFarm=saleOrg?.farms.find(f=>f.id===route.farmId);
 const saleBand=saleFarm?.bands.find(b=>b.id===route.bandId);
 const salesForm=!!(saleBand&&!saleBand.archived&&access.canBand(saleOrg,state.session,saleFarm,saleBand)&&
  access.can(saleOrg,state.session,'band.sales')&&access.can(saleOrg,state.session,'band.sales.write'));
 const go=(next,options={})=>setStack(prev=>options.replace?[...prev.slice(0,-1),next]:[...prev,next]);
 usePushBridge({state,go,ready:!storageLoading&&!storageMessage});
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
 const headerOrg=access.orgOf(state,route.orgId);
 const headerFarm=headerOrg?.farms.find(f=>f.id===route.farmId);
 const farmSettingsAvailable=route.name==='farm'&&access.canFarm(headerOrg,state.session,headerFarm)&&
  (access.can(headerOrg,state.session,'farm.settings')||access.can(headerOrg,state.session,'farm.access')||access.can(headerOrg,state.session,'company.partners.view')||access.can(headerOrg,state.session,'company.partners.manage'));
 const companySettingsAvailable=route.name==='company'&&access.memberOf(headerOrg,state.session);
 const settingsLabel=companySettingsAvailable?'Paramètres de l’entreprise':farmSettingsAvailable?'Paramètres de la ferme':null;

 const tabs=navigation.entries(state,route),tab=navigation.selected(route);
 const showTabs=navigation.mayShowBar(route);
 const directoryAlerts=useDirectoryAlerts(state,!storageLoading&&!storageMessage);
 const ownerSync=useOwnerSync(state,commit,directoryAlerts,!storageLoading&&!storageMessage,route);
 const chatInbox=useChatInbox(state,directoryAlerts,!storageLoading&&!storageMessage,route);
 const inboxCount=alertSummary(state).count+directoryAlerts.count+ownerSync.conflicts.length;
 const {width,fontScale}=useWindowDimensions();
 const columns=navigation.tabColumns(width,tabs.length,fontScale*getLevel(state.devicePreferences?.textSize).factor);
 const onTab=entry=>{
  if(entry.kind==='home'){if(!isHome)reset();return;}
  if(route.name===entry.route.name&&['settings','alerts'].includes(entry.kind))return;
  if(route.name==='company-chat'&&entry.kind==='chat'&&!route.orgId&&!route.legacyLocal)return;
  if(route.name==='module-hub'&&route.kind===entry.kind&&!route.orgId&&!route.farmId&&!route.subject)return;
  go(entry.route);
 };
 if(storageLoading)return <SafeAreaView style={ui.screen}><Text accessibilityLiveRegion="polite" style={ui.note}>Ouverture de votre espace…</Text></SafeAreaView>;
 return <TextSizeProvider value={state.devicePreferences?.textSize}><SafeAreaView style={ui.screen}>
  <StatusBar style="dark"/>
  {process.env.EXPO_PUBLIC_FRAMMANAGER_QA_BUILD==='1'?<Text accessibilityLabel="Recette uniquement" style={{backgroundColor:'#FDECC8',textAlign:'center',padding:4,color:'#664400',fontWeight:'bold'}}>RECETTE · DONNÉES FICTIVES</Text>:null}
  <View style={isHome?[ui.top,ui.topHome]:ui.pageTop}>
    {isHome?<View style={ui.topRow}><View style={ui.logo} accessibilityLabel="FramManager"><Text style={ui.logoText}>FM</Text></View>
    </View>:<View style={ui.topRow}><Pressable accessibilityRole="button" accessibilityLabel="Retour" hitSlop={8} onPress={()=>salesForm&&salesRef.current?salesRef.current.requestBack():back()} style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:pressed?colors.soft:colors.base,alignItems:"center",justifyContent:"center"})}><Text style={{fontSize:30,lineHeight:32,color:colors.navy}}>‹</Text></Pressable>{settingsLabel&&
     <Pressable accessibilityRole="button" accessibilityLabel={settingsLabel} onPress={()=>go(companySettingsAvailable?{name:'company-settings',orgId:route.orgId}:{name:'farm-settings-menu',orgId:route.orgId,farmId:route.farmId})} style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:pressed?colors.base:colors.soft,alignItems:'center',justifyContent:'center'})}>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={{fontSize:24,lineHeight:28,color:colors.navy}}>⚙</Text>
     </Pressable>} {route.name==='result-preview'&&<><Text accessibilityRole="header" style={ui.tileTitle}>Aperçu PDF</Text><View style={{width:62}}/></>}</View>}
  </View>
  {updateReady&&<UpdateBanner routeName={route.name} waitForSave={waitForSave}/>}
  {storageMessage&&<Text accessibilityRole="alert" style={ui.note}>{storageMessage}</Text>}
  <ScrollView key={idOf(route)} keyboardShouldPersistTaps="handled" contentContainerStyle={[ui.body,isHome&&ui.homeBody]}>
   <Extensions key={'extensions/'+idOf(route)} state={state} route={route} commit={commit} go={go} back={back} GuideNarration={GuideNarration}>
   {route.name==='shared-conflict'?<ConflictScreen key={idOf(route)} state={state} route={route} commit={commit} back={back}/>:route.name.startsWith('shared-')?<SharedScreens key={idOf(route)} route={route} go={go} back={back}/>:route.name.startsWith('partners-')?<Partners key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:route.name==='module-hub'?<ModuleHub state={state} route={route} go={go}/>:route.name.startsWith('owner-audit')?<OwnerAudit key={idOf(route)} state={state} route={route} go={go} commit={commit}/>:route.name==='alerts'?<Alerts state={state} go={go} directoryAlerts={directoryAlerts} ownerSync={ownerSync}/>:route.name==='company-chat-context'?<ContextChat key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit} directoryAlerts={directoryAlerts} chatInbox={chatInbox}/>:route.name.startsWith('company-chat')?<CompanyChat key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit} chatInbox={chatInbox}/>:route.name.startsWith('module-link')?<LinkScreens key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:route.name.startsWith('store-ops-')?<StoreOps key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:route.name.startsWith('feed-forecast')?<FeedForecast key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:route.name.startsWith('vet-forecast')?<VetForecast key={idOf(route)} state={state} route={route} go={go} back={back}/>:route.name.startsWith('feed-')?<FeedStores key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:route.name.startsWith('inventory-')?<Inventory key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:salesRoute?<Sales key={idOf(route)} ref={salesRef} state={state} route={route} go={go} back={back} commit={commit}/>:(route.name.startsWith('report')||route.name.startsWith('expense'))?<Reports key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:['band-settings','band-participants','band-formula','band-initial','band-adjustment'].includes(route.name)?<BandSettings key={idOf(route)} state={state} route={route} go={go} back={back} commit={commit}/>:<AccessScreens key={idOf(route)} state={state} route={route} go={go} back={back} reset={reset} commit={commit} directoryAlerts={directoryAlerts}/>}
   </Extensions>
  </ScrollView>
  {showTabs&&<View accessibilityRole="tablist" style={{flexDirection:'row',flexWrap:'wrap',backgroundColor:colors.white,borderTopColor:colors.line,borderTopWidth:1}}>
   {tabs.map(entry=><Pressable key={entry.kind} accessibilityRole="tab"
    accessibilityLabel={entry.kind==='alerts'&&inboxCount?entry.label+' · '+inboxCount+' demande(s)':entry.kind==='chat'&&chatInbox.unread?entry.label+' · '+chatInbox.unread+' message(s) non lu(s)':entry.label}
    accessibilityState={{selected:tab===entry.kind}} onPress={()=>onTab(entry)} style={({pressed})=>({
     width:(100/columns)+'%',alignItems:'center',justifyContent:'center',minHeight:50,paddingHorizontal:2,paddingVertical:4,
     backgroundColor:pressed?colors.soft:colors.white,
    })}>
    <View style={{minHeight:23,position:'relative'}}>
     <ModuleIcon kind={entry.kind} color={tab===entry.kind?colors.navy:colors.quiet}/>
     {((entry.kind==='alerts'&&inboxCount>0)||(entry.kind==='chat'&&chatInbox.unread>0))&&<View accessible={false} importantForAccessibility="no" style={{position:'absolute',right:-3,top:0,minWidth:17,height:17,paddingHorizontal:2,borderRadius:9,backgroundColor:colors.red,justifyContent:'center',alignItems:'center'}}><Text style={{fontSize:10,color:colors.white,fontWeight:'bold'}}>{(entry.kind==='chat'?chatInbox.unread:inboxCount)>99?'99+':String(entry.kind==='chat'?chatInbox.unread:inboxCount)}</Text></View>}
    </View>
    <Text style={{textAlign:'center',fontSize:11,color:tab===entry.kind?colors.navy:colors.quiet,fontWeight:tab===entry.kind?'800':'500'}}>{entry.label}</Text>
   </Pressable>)}
  </View>}
 </SafeAreaView></TextSizeProvider>;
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
