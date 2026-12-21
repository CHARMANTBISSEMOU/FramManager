import React,{useEffect,useState} from 'react';
import { View } from 'react-native';
import { Text } from '../layout/AppText';
import * as Speech from 'expo-speech';
import {Spotlight} from './Spotlight';
import VoiceGuide from './VoiceGuide';
import GuideQuestions from './GuideQuestions';
import NavigationAssistant from './NavigationAssistant';
import {Action,Tile,ui} from '../access/chrome';
const m=require('./registry.cjs'),a=require('../access/model.cjs'),assistant=require('./assistant.cjs');
export default function Extensions({state,route,commit,go,children}){
 const [mode,setMode]=useState(null),[step,setStep]=useState(0),[voice,setVoice]=useState(false);
 const [notice,setNotice]=useState('');
 const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),band=farm?.bands.find(x=>x.id===route.bandId);
 const readable=route.bandId?a.canBand(org,state.session,farm,band):route.farmId?a.canFarm(org,state.session,farm):route.orgId?!!a.memberOf(org,state.session):true;
 const tour=m.registry.guide(route).filter(x=>!x.right||a.can(org,state.session,x.right));
 const current=tour[step];
 const settings=route.name==='settings';
 const assist=readable&&assistant.available(route);
 const show=readable&&(tour.length>0||settings||assist);
 useEffect(()=>{
  if(mode==='guide'&&voice&&current){
   Speech.speak(current.text,{language:'fr-FR',rate:0.92,onError:()=>setNotice('Lecture audio indisponible. Le texte reste à l’écran.')});
  }
  return ()=>{Speech.stop().catch(()=>{});};
 },[mode,voice,current]);
 function begin(replay=false){
  setNotice('');setStep(0);setVoice(m.storage(state).voice!==false);setMode(replay?'examples':'guide');
 }
 function stop(mark=true){
  setMode(null);setNotice('');
  if(mark)commit(s=>m.mark(s,route)).catch(e=>setNotice(e.message));
 }
 const markSeen=()=>{commit(s=>m.mark(s,route)).catch(e=>setNotice(e.message));};
 function guideStep(command){
  if(command==='skip'||step===tour.length-1)stop();
  else setStep(i=>i+1);
 }
 if(!show)return children;
 return <><View style={{gap:8}}>
  {!mode&&tour.length>0&&m.unseen(state,route)&&<View style={ui.box}>
   <Text style={ui.tileTitle}>Découvrir cet écran</Text>
   <Text style={ui.muted}>Un guide court, avec du texte et une lecture audio si vous le souhaitez.</Text>
   <View style={ui.row}><Action compact label="Voir le guide" onPress={()=>begin()}/><Action compact mode="quiet" label="Passer" onPress={markSeen}/></View>
  </View>}
  {settings&&<GuideQuestions/>}
  {settings&&<Tile title="Relancer le guide" detail="Réafficher les invitations du guide sur les écrans" onPress={()=>begin(true)}/>}
  {!mode&&assist&&<Action compact mode="quiet" label="Assistant de navigation" onPress={()=>{setNotice('');setMode('shortcuts');}}/>}
  {mode==='examples'&&<View style={ui.box}><Text style={ui.tileTitle}>Revoir le guide au prochain passage ?</Text>
   <Action compact label="Relancer" onPress={()=>commit(s=>m.pref(s,{seen:{}})).then(()=>{setMode(null);setNotice('Les guides sont de nouveau proposés.');},e=>setNotice(e.message))}/>
   <Action compact mode="quiet" label="Annuler" onPress={()=>stop(false)}/>
  </View>}
  {mode==='guide'&&current&&<View style={ui.box}>
   <Text style={ui.tileTitle}>Étape {step+1} sur {tour.length}</Text>
   <Tile tint title={'À repérer : '+current.target} detail={current.text}/>
   <Action compact mode="quiet" label={voice?'Couper la voix':'Écouter le guide'} onPress={()=>{setVoice(!voice);commit(s=>m.pref(s,{voice:!voice})).catch(e=>setNotice(e.message));}}/>
   <VoiceGuide key={step} onStep={guideStep} stopNarration={()=>Speech.stop()}/>
   <View style={ui.row}><Action compact label={step===tour.length-1?'J’ai compris':'Suivant'} onPress={()=>guideStep('next')}/><Action compact mode="quiet" label="Passer" onPress={()=>guideStep('skip')}/></View>
  </View>}
  {mode==='shortcuts'&&assist&&<NavigationAssistant state={state} route={route} go={go} close={()=>stop(false)}/>}
  {!!notice&&<Text accessibilityRole="alert" style={ui.note}>{notice}</Text>}
 </View><Spotlight.Provider value={mode==='guide'&&current?(current.anchors??[current.target]):[]}>{children}</Spotlight.Provider></>;
}
