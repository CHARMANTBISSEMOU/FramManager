import React,{useState,useEffect,useRef} from 'react';
import {View,AppState} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Tile,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
import {shareRemotePdf} from './attachments';
const {createNativeChat}=require('./native-chat.cjs');
const {newId}=require('../support/support.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const auth=cloudServices?.auth;
export const sharedChatReady=process.env.EXPO_PUBLIC_FRAMMANAGER_SHARED_CHAT==='true'&&!!projectId&&!!auth;
export const sharedChatApi=sharedChatReady?createNativeChat({projectId,auth}):null;
const api=sharedChatApi;
export const sharedPdfReady=sharedChatReady&&process.env.EXPO_PUBLIC_FRAMMANAGER_SHARED_PDF==='true';
const identity=()=>auth?.getCurrentUser()?.emailVerified===true?auth.getCurrentUser().uid+':'+auth.getSessionVersion():null;
export default function SharedCompanyChat({onClose,go,initialRoom}){
 const [who,W]=useState(identity);
 useEffect(()=>{const unsubscribe=auth?.subscribe(()=>W(identity()));W(identity());return unsubscribe;},[]);
 return <><Action mode="outline" label="Revenir au chat local" onPress={onClose}/>
 {!who?<><Intro title="Chat partagé" caption="Connexion à un compte Firebase vérifié nécessaire."/><Action label="Connexion" onPress={()=>go({name:'cloud-account'})}/></>:<RoomBrowser key={who} who={who} initialRoom={initialRoom}/>}</>;
}
function RoomBrowser({who,initialRoom}){
 const [rooms,R]=useState([]),[room,Q]=useState(null),[messages,M]=useState([]),[draft,D]=useState(''),[busy,B]=useState(false),[error,E]=useState('');
 const mounted=useRef(true),ticket=useRef(0),locked=useRef(false),attempt=useRef(null),foreground=useRef(true),pendingRoom=useRef(initialRoom);
 useEffect(()=>{
  mounted.current=true;
  const sub=AppState.addEventListener('change',s=>{
   foreground.current=s==='active';
   if(s!=='active'){ticket.current++;R([]);Q(null);M([]);D('');attempt.current=null;E('');}
   else load(false);
  });
  return ()=>{mounted.current=false;ticket.current++;sub.remove();};
 },[]);
 async function run(task,quiet=false){
  if(locked.current||identity()!==who||!foreground.current)return;
  const n=ticket.current;locked.current=true;if(!quiet){B(true);E('');}
  const valid=()=>mounted.current&&ticket.current===n&&identity()===who&&foreground.current;
  try{await task(valid);if(valid())E('');}
  catch(e){if(valid()){M([]);R([]);E(e.message||'Service partagé indisponible.');}}
  finally{locked.current=false;if(mounted.current)B(false);}
 }
 function load(quiet){return run(async valid=>{
  const result=await (room?api.messages(room.id):api.rooms());
  if(valid()){if(room)M(result);else{R(result);if(pendingRoom.current){const match=result.find(r=>r.id===pendingRoom.current);pendingRoom.current=null;if(match)Q(match);}}}
 },quiet);}
 useEffect(()=>{load(false);if(!room)return;const t=setInterval(()=>load(true),30000);return ()=>clearInterval(t);},[room]);
 const changeRoom=value=>{if(locked.current)return;ticket.current++;Q(value);M([]);D('');E('');attempt.current=null;};
 const send=()=>run(async valid=>{
  if(!attempt.current)attempt.current=newId();
  await api.send(room.id,attempt.current,draft);
  if(valid()){D('');attempt.current=null;}
  const m=await api.messages(room.id);
  if(valid())M(m);
 });
 if(identity()!==who)return <Intro title="Session fermée"/>;
 return <><Intro title={room?.label??'Chats partagés'} caption={sharedPdfReady?'Messages privés et PDF autorisés dans les entreprises Firebase. Aucun transfert automatique des fichiers locaux.':'Texte uniquement · entreprises autorisées sur Firebase. Aucune reprise du chat local ni partage PDF.'}/>
 <Action mode="outline" label="Actualiser" disabled={busy} onPress={()=>load(false)}/>
 {room?<><Action mode="outline" label="Toutes les conversations" disabled={busy} onPress={()=>changeRoom(null)}/>
 {messages.map(m=><View key={m.id} style={ui.box}><Text style={ui.tileTitle}>{m.label}</Text><Text style={ui.note}>{new Date(m.at).toLocaleString('fr-FR')}</Text>{m.kind==='pdf'?<><Text>PDF · {m.name}</Text>{sharedPdfReady&&room.pdfEnabled?<Action mode="outline" compact disabled={busy} label="Ouvrir ou partager le PDF" onPress={()=>run(async valid=>{
  const file=await api.readPdf(room.id,m.id);
  if(valid())await shareRemotePdf(file,m.id,valid);
 })}/>:<Text style={ui.muted}>Partage PDF indisponible dans cette conversation.</Text>}</>:<Text>{m.text}</Text>}</View>)}
 <Field label="Message partagé" value={draft} onChangeText={v=>{if(!locked.current){D(v);attempt.current=null;}}} multiline maxLength={2000}/>
 <Action label="Envoyer le texte" disabled={busy||!draft.trim()} onPress={send}/>
 <Text style={ui.muted}>Actualisation silencieuse toutes les 30 secondes au premier plan, sans notification push. Les 40 derniers messages sont affichés.</Text></>:
 <>{rooms.map(r=><Tile key={r.id} title={r.label} onPress={()=>changeRoom(r)}/>)}{!rooms.length&&!busy&&<Text>Aucune entreprise distante autorisée.</Text>}</>}
 {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </>;
}
