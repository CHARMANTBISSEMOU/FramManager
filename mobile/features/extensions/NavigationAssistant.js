import React,{useState} from 'react';
import { View } from 'react-native';
import { Text } from '../layout/AppText';
import {Action,Field,Tile,ui} from '../access/chrome';
const a=require('./assistant.cjs'), agent=require('./agent-contract.cjs');
const messages={
 denied:'Ce raccourci n’est pas disponible ici. Ouvrez l’entreprise, la ferme ou la bande concernée et vérifiez vos droits.',
 same:'Vous êtes déjà sur cette page.',
 unknown:'Je ne reconnais pas cette demande. Choisissez un des raccourcis proposés.',
};
export default function NavigationAssistant({state,route,go,close}){
 const [query,setQuery]=useState(''),[preview,setPreview]=useState(null),[notice,setNotice]=useState('');
 const [expanded,setExpanded]=useState(false);
 const turn=agent.start(state,route),options=turn.payload.actions;
 function show(id){
  const draft=agent.propose(turn,{version:agent.version,actionId:id},state,route);
  setPreview(draft.id?{turn,draft}:null);
  setNotice(draft.id?'':messages[draft.reason]??messages.denied);
 }
 function find(){
  const result=a.suggest(query,state,route);
  if(result.id)show(result.id);else{setPreview(null);setNotice(messages[result.reason]??messages.denied);}
 }
 function open(){
  const target=agent.confirm(preview?.turn,preview?.draft,state,route);
  if(!target){setPreview(null);setNotice(messages.denied);return;}
  close();go(target);
 }
 return <View style={ui.box}>
  <Text style={ui.tileTitle}>Assistant de navigation</Text>
  <Text style={ui.muted}>Je peux ouvrir des pages et préparer la saisie. C’est vous qui enregistrez.</Text>
  <Field label="Où souhaitez-vous aller ?" value={query} maxLength={120}
   onChangeText={v=>{setQuery(v);setPreview(null);setNotice('');}}
   placeholder={route.bandId?'Ex. je voudrais saisir un rapport':'Ex. créer une entreprise'}/>
  <Action compact mode="outline" label="Trouver la page" disabled={!query.trim()} onPress={find}/>
  {preview&&<View style={{gap:6}}>
   <Tile tint title={preview.draft.title} detail={preview.draft.detail||undefined}/>
   {preview.draft.form&&<Text style={ui.muted}>Ouvre la saisie sans enregistrer de données.</Text>}
   <Action compact label={'Ouvrir : '+preview.draft.title} onPress={open}/>
  </View>}
  {!!notice&&<Text accessibilityRole="alert" style={ui.note}>{notice}</Text>}
  <Action compact mode="quiet" label={expanded?'Masquer les raccourcis':'Voir les raccourcis disponibles'} onPress={()=>setExpanded(!expanded)}/>
  {expanded&&options.map(x=><Tile key={x.id} title={x.title} onPress={()=>show(x.id)}/>)}
  <Action compact mode="quiet" label="Fermer l’assistant" onPress={close}/>
 </View>;
}
