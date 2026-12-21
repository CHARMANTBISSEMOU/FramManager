import React,{useEffect,useRef,useState} from 'react';
import {Modal, View} from 'react-native';
import {Text} from '../layout/AppText';
import NavigationAssistant from './NavigationAssistant';
import GuideDemo from './GuideDemo';
import SupportScreen from '../support/SupportScreen';
import {Action,ui} from '../access/chrome';
const a=require('../access/model.cjs'),assistant=require('./assistant.cjs');
const {GUIDE_ROUTE,canOffer,markWelcome}=require('./guide-demo.cjs');

export default function Extensions({state,route,commit,go,back,GuideNarration,children}){
 const [welcoming,setWelcoming]=useState(false),[showAssistant,setShowAssistant]=useState(false);
 const welcomeIssued=useRef(false);
 useEffect(()=>{
  if(welcomeIssued.current||!canOffer(state,route))return;
  welcomeIssued.current=true;
  setWelcoming(true);
  // L'ouverture seule consomme l'invitation, même si l'application est quittée
  // sans cliquer. Ne modifie que la préférence locale, jamais les données métier.
  commit(markWelcome).catch(()=>{});
 },[state,route,commit]);
 if(route.name===GUIDE_ROUTE)return <GuideDemo Narration={GuideNarration}
   close={back??(()=>go({name:'settings'}))} reportProblem={()=>go({name:'support-new',from:'guide'})}/>;
 if(['support-home','support-new','support-thread'].includes(route.name))return <SupportScreen route={route} go={go}/>;

 const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),band=farm?.bands.find(x=>x.id===route.bandId);
 const readable=route.bandId?a.canBand(org,state.session,farm,band):route.farmId?a.canFarm(org,state.session,farm):route.orgId?!!a.memberOf(org,state.session):true;
 const assist=route.name!=='home'&&readable&&assistant.available(route);
 function begin(){setWelcoming(false);go({name:GUIDE_ROUTE});}
 return <>
  {welcoming&&route.name==='home'&&<Modal transparent animationType="none" onRequestClose={()=>setWelcoming(false)}>
   <View style={{flex:1,justifyContent:'center',padding:20,backgroundColor:'#0007'}}>
    <View style={ui.box} accessibilityViewIsModal>
     <Text accessibilityRole="header" style={ui.tileTitle}>Bienvenue dans FramManager</Text>
     <Text style={ui.muted}>Découvrez les fonctions principales sur des exemples fictifs. Vous pourrez retrouver le guide dans Paramètres.</Text>
     <View style={ui.row}>
      <Action compact label="Démarrer le guide" onPress={begin}/>
      <Action compact mode="outline" label="Plus tard" onPress={()=>setWelcoming(false)}/>
     </View>
    </View>
   </View>
  </Modal>}
  {assist&&(showAssistant?<NavigationAssistant state={state} route={route} go={go} close={()=>setShowAssistant(false)}/>:<Action compact mode="quiet" label="Assistant de navigation" onPress={()=>setShowAssistant(true)}/>)}
  {children}
 </>;
}
