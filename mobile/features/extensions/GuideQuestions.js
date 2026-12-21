import React,{useState} from 'react';
import {View} from 'react-native';
import {Text,TextInput} from '../layout/AppText';
import {Action,ui} from '../access/chrome';
const {questions,byId,answerFor}=require('./guide-questions.cjs');

export default function GuideQuestions(){
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[result,setResult]=useState(null),[asked,setAsked]=useState(false);
 const choose=(question)=>{setResult(question);setAsked(true);};
 const search=()=>{if(query.trim())choose(answerFor(query));};
 return <View style={ui.box}>
  <Action compact mode="outline" label={open?'Masquer les questions du guide':'Questions du guide'} onPress={()=>setOpen(v=>!v)}/>
  {open&&<>
   <Text style={ui.muted}>Posez une question sur le compte ou la sauvegarde, ou choisissez un exemple.</Text>
   <TextInput style={ui.input} accessibilityLabel="Votre question" placeholder="Ex. : je n’ai pas reçu mon lien" value={query}
    onChangeText={v=>{setQuery(v);setAsked(false);}} maxLength={240} returnKeyType="search" onSubmitEditing={search}/>
   <Action compact label="Afficher la réponse" disabled={!query.trim()} onPress={search}/>
   {questions.map(q=><Action key={q.id} compact mode="quiet" label={q.label} onPress={()=>choose(byId(q.id))}/>)}
   {asked&&<Text accessibilityLiveRegion="polite" style={ui.note}>{result?.answer??'Je n’ai pas de réponse à cette question dans ce guide. Choisissez l’une des questions ci-dessus.'}</Text>}
  </>}
 </View>;
}
