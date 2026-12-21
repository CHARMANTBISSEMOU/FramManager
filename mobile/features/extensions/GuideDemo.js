import React,{useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,ui} from '../access/chrome';
import GuidePreview from './GuidePreview';
import GuideQuestions from './GuideQuestions';
const {STEPS,move}=require('./guide-demo.cjs');

export default function GuideDemo({close,Narration,reportProblem}){
 const [step,setStep]=useState(0);
 const current=STEPS[step], last=step===STEPS.length-1;
 return <View style={{gap:10}}>
  <Text accessibilityRole="header" style={ui.tileTitle}>Guide de démarrage</Text>
  <Text accessibilityLiveRegion="polite" style={ui.muted}>{'Étape '+(step+1)+' sur '+STEPS.length+' · '+current.title}</Text>
  <Text style={ui.muted}>{current.text}</Text>
  {Narration&&<Narration key={current.id} step={current}/>}
  <View style={ui.row}>
   {step>0&&<Action compact mode="outline" label="Précédent" onPress={()=>setStep(s=>move(s,-1))}/>}
   {last?<Action compact label="Terminer" onPress={close}/>:<Action compact label="Suivant" onPress={()=>setStep(s=>move(s,1))}/>}
  </View>
  {!last&&<Action compact mode="quiet" label="Quitter le guide" onPress={close}/>}
  <GuideQuestions/>
  {reportProblem&&<Action mode="outline" label="Signaler un problème" onPress={reportProblem}/>}
  <View style={ui.box}>
   <Text style={ui.muted}>Aperçu de l’application · Données fictives</Text>
   <GuidePreview key={current.id} step={current}/>
  </View>
 </View>;
}
