import React,{useState} from 'react';
import {useAudioPlayer,useAudioPlayerStatus} from 'expo-audio';
import {Text} from '../layout/AppText';
import {Action,ui} from '../access/chrome';

const clips={
 bande:require('../../assets/guide-audio/bande.mp3'),
 rapports:require('../../assets/guide-audio/rapports.mp3'),
 magasin:require('../../assets/guide-audio/magasin.mp3'),
 pharmacie:require('../../assets/guide-audio/pharmacie.mp3'),
 stock:require('../../assets/guide-audio/stock.mp3'),
 pdf:require('../../assets/guide-audio/pdf.mp3'),
};
export default function GuideNarration({step}){
 const player=useAudioPlayer(clips[step.id]??null);
 const status=useAudioPlayerStatus(player);
 const [error,setError]=useState(false);
 const listen=async()=>{
  setError(false);
  try{
   if(status.playing){player.pause();return;}
   if(status.didJustFinish||(status.duration>0&&status.currentTime>=status.duration-.12))await player.seekTo(0);
   player.play();
  }catch{setError(true);}
 };
 if(!clips[step.id])return null;
 return <><Action compact mode="outline" label={status.playing?'Mettre la narration en pause':'Écouter cette étape'} onPress={listen}/>
  {error&&<Text accessibilityRole="alert" style={ui.muted}>La lecture est indisponible. Le texte reste à l’écran.</Text>}
 </>;
}
