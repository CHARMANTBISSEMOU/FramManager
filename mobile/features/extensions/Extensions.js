import React,{useEffect,useState} from 'react';
import {Text,View} from 'react-native';
import * as Speech from 'expo-speech';
import {Spotlight} from './Spotlight';
import VoiceGuide from './VoiceGuide';
import {Action,Field,Tile,ui} from '../access/chrome';
const m=require('./registry.cjs'),a=require('../access/model.cjs');
export default function Extensions({state,route,commit,go,children}){
 const [mode,setMode]=useState(null),[step,setStep]=useState(0),[voice,setVoice]=useState(false);
 const [query,setQuery]=useState(''),[preview,setPreview]=useState(null),[notice,setNotice]=useState('');
 const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),band=farm?.bands.find(x=>x.id===route.bandId);
 const readable=route.bandId?a.canBand(org,state.session,farm,band):route.farmId?a.canFarm(org,state.session,farm):route.orgId?!!a.memberOf(org,state.session):true;
 const tour=m.registry.guide(route).filter(x=>!x.right||a.can(org,state.session,x.right));
 const current=tour[step];
 const settings=route.name==='settings';
 const show=readable&&(tour.length>0||settings);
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
 function navigate(){
  const target=preview?.id&&m.registry.destination(preview.id,state,route);
  if(!target){setNotice('Cette page n’est plus disponible pour ce compte.');setPreview(null);return;}
  setMode(null);go(target);
 }
 function find(){
  const result=m.registry.interpret(query,state,route);
  if(!result.id){
   setPreview(null);setNotice(result.reason==='denied'?'Choisissez d’abord une entreprise, une ferme et une bande auxquelles vous avez accès.':'Commande non reconnue. Choisissez un raccourci ci-dessous.');
  }else{setPreview(result);setNotice('');}
 }
 if(!show)return children;
 return <><View style={{gap:8}}>
  {!mode&&tour.length>0&&m.unseen(state,route)&&<View style={ui.box}>
   <Text style={ui.tileTitle}>Découvrir cet écran</Text>
   <Text style={ui.muted}>Un guide court, avec du texte et une lecture audio si vous le souhaitez.</Text>
   <View style={ui.row}><Action compact label="Voir le guide" onPress={()=>begin()}/><Action compact mode="quiet" label="Passer" onPress={markSeen}/></View>
  </View>}
  {settings&&<Tile title="Relancer le guide" detail="Réafficher les invitations du guide sur les écrans" onPress={()=>begin(true)}/>}
  {!mode&&<Action compact mode="quiet" label="Raccourcis de navigation" onPress={()=>{setNotice('');setMode('shortcuts');}}/>}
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
  {mode==='shortcuts'&&<View style={ui.box}>
   <Text style={ui.tileTitle}>Où souhaitez-vous aller ?</Text>
   <Field label="Commande" value={query} onChangeText={v=>{setQuery(v);setPreview(null);}} placeholder="Exemple : ouvrir les rapports"/>
   <Action compact mode="outline" label="Trouver la page" disabled={!query.trim()} onPress={find}/>
   {preview&&<Action compact label={'Ouvrir : '+preview.title} onPress={navigate}/>}
   {m.registry.choices(state,route).filter(x=>x.id!==route.name).map(x=><Tile key={x.id} title={x.title} onPress={()=>{setPreview(x);setNotice('');}}/>)}
   <Action compact mode="quiet" label="Fermer" onPress={()=>stop(false)}/>
  </View>}
  {!!notice&&<Text accessibilityRole="alert" style={ui.note}>{notice}</Text>}
 </View><Spotlight.Provider value={mode==='guide'&&current?(current.anchors??[current.target]):[]}>{children}</Spotlight.Provider></>;
}
