import React,{useRef,useState} from 'react';
import {Alert,View} from 'react-native';
import {Text} from '../layout/AppText';
import * as Updates from 'expo-updates';
import {Action,colors,ui} from '../access/chrome';
const {createRestart,needsConfirmation}=require('./restart.cjs');

export default function UpdateBanner({routeName,waitForSave}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const confirming=useRef(false);
 const wait=useRef(waitForSave);
 wait.current=waitForSave;
 const action=useRef(null);
 if(!action.current)action.current=createRestart({
  waitForSave:()=>wait.current(),
  reload:()=>Updates.reloadAsync(),
  onBusy:flag=>{setBusy(flag);if(flag)setError('');},
  onError:()=>setError('Redémarrage impossible. Réessayez ou fermez puis rouvrez FramManager.'),
 });
 function press(){
  if(busy||confirming.current)return;
  if(!needsConfirmation(routeName)){void action.current(true);return;}
  confirming.current=true;
  const cancel=()=>{confirming.current=false;};
  Alert.alert('Redémarrer l’application ?','Les modifications non enregistrées peuvent être perdues.',[
   {text:'Plus tard',style:'cancel',onPress:cancel},
   {text:'Redémarrer',onPress:()=>{cancel();void action.current(true);}},
  ],{cancelable:true,onDismiss:cancel});
 }
 return <View style={{backgroundColor:colors.soft,paddingHorizontal:14,paddingVertical:8,gap:4}}>
  <Text accessibilityLiveRegion="polite" style={ui.fieldLabel}>Mise à jour téléchargée</Text>
  <View style={{alignSelf:'flex-start',maxWidth:'100%'}}>
   <Action compact label={busy?'Redémarrage…':'Redémarrer l’application'} disabled={busy} onPress={press}/>
  </View>
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </View>;
}
