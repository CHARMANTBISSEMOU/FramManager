import React,{useEffect,useRef,useState} from 'react';
import { AppState, Platform, View } from 'react-native';
import { Text } from '../layout/AppText';
import {requireOptionalNativeModule} from 'expo';
import {Action,ui} from '../access/chrome';

const {createVoice}=require('./voice.cjs');
const voice=createVoice(Platform.OS==='android'?requireOptionalNativeModule('ExpoSpeechRecognition'):null,
 {android:Platform.OS==='android',api:Number(Platform.Version)});
const messages={
 unavailable:'La reconnaissance locale en français n’est pas disponible. Vous pouvez utiliser les boutons.',
 denied:'Microphone non autorisé. Vous pouvez utiliser les boutons.',
 unknown:'Commande non reconnue. Dites « suivant », « j’ai compris » ou « passer ».',
 timeout:'L’écoute est terminée. Réessayez ou utilisez les boutons.',
 busy:'L’écoute précédente se termine. Réessayez ou utilisez les boutons.',
};

export default function VoiceGuide({onStep,stopNarration}){
 const cancel=useRef(null);
 const [listening,setListening]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{
  const sub=AppState.addEventListener('change',next=>{
   if(next!=='active'&&cancel.current){cancel.current();cancel.current=null;setListening(false);}
  });
  return ()=>{cancel.current?.();cancel.current=null;sub.remove();};
 },[]);
 if(!voice.available())return null;
 function toggle(){
  if(cancel.current){cancel.current();cancel.current=null;setListening(false);return;}
  setListening(true);setNotice('');
  let done=false;
  const stop=voice.listen({
   beforeStart:stopNarration,
   canStart:()=>AppState.currentState==='active',
   onOutcome:outcome=>{
    done=true;cancel.current=null;setListening(false);
    if(outcome==='next'||outcome==='skip')onStep(outcome);
    else setNotice(messages[outcome]??messages.unavailable);
   },
  });
  if(!done)cancel.current=stop;
 }
 return <View style={{gap:4}}>
  <Action compact mode="outline" label={listening?'Arrêter l’écoute':'Dire une commande'} onPress={toggle}/>
  <Text style={ui.muted}>{listening?'Dites « suivant », « j’ai compris » ou « passer ».':'Micro activé à la demande. Reconnaissance sur cet appareil.'}</Text>
  {!!notice&&<Text accessibilityRole="alert" style={ui.note}>{notice}</Text>}
 </View>;
}
