import React,{useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import Constants from 'expo-constants';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,Toggle,ui} from '../access/chrome';
import {supportApi,supportAuth} from './services';
const {technicalContext,newId,descending}=require('./support.cjs');
const merge=(old,add)=>Array.from(new Map([...old,...add].map(x=>[x.id,x])).values()).sort(descending);
const formatDate=value=>new Date(value).toLocaleString('fr-FR');
const statusLabel=s=>s==='open'?'En cours':s==='resolved'?'Résolu':'État indisponible';

export default function SupportScreen({route,go}){
 const [user,setUser]=useState(()=>supportAuth?.getCurrentUser()??null);
 useEffect(()=>{
  if(!supportAuth)return;
  const refresh=()=>setUser(supportAuth.getCurrentUser());
  const unsubscribe=supportAuth.subscribe(refresh);
  refresh();
  return unsubscribe;
 },[]);
 if(!supportApi)return <Intro title="Assistance indisponible" caption="Le service de signalement n’est pas encore disponible dans cette version."/>;
 if(!user?.emailVerified)return <>
  <Intro title="Assistance FramManager" caption="Pour que vos échanges restent privés, connectez-vous avec une adresse confirmée."/>
  <Action label={user?'Vérifier mon compte':'Me connecter'} onPress={()=>go({name:'cloud-account'})}/>
 </>;
 return <SupportSpace key={user.uid+'/'+route.name+'/'+(route.ticketId??'')} uid={user.uid} route={route} go={go}/>;
}
function SupportSpace({uid,route,go}){
 const [data,setData]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState(''), [note,setNote]=useState('');
 const [subject,setSubject]=useState(''), [text,setText]=useState(''), [include,setInclude]=useState(false);
 const lock=useRef(false),alive=useRef(false),draftAttempt=useRef(null);
 const inbox=route.name==='support-home', create=route.name==='support-new', tid=route.ticketId;
 const context=technicalContext(route.from,Constants?.nativeAppVersion??Constants?.expoConfig?.version);
 useEffect(()=>{
  alive.current=true;
  if(!create)load(false);
  return ()=>{alive.current=false;};
 },[]);
 async function run(task){
  if(lock.current||supportAuth?.getCurrentUser()?.uid!==uid||supportAuth?.getCurrentUser()?.emailVerified!==true)return;
  lock.current=true;setBusy(true);setError('');setNote('');
  try{await task();}
  catch(e){if(alive.current)setError(e.message);}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 function load(more){
  return run(async()=>{
   const cursor=more?data?.cursor:null;
   const result=await (inbox?supportApi.listTickets(uid,cursor):supportApi.readTicket(uid,tid,cursor));
   if(!alive.current||supportAuth.getCurrentUser()?.uid!==uid)return;
   setData(more&&data?(inbox?{...result,tickets:merge(data.tickets,result.tickets)}:
     {...result,messages:merge(data.messages,result.messages)}):result);
  });
 }
 function idFor(snapshot){
  if(draftAttempt.current?.snapshot===snapshot)return draftAttempt.current.id;
  const attempt={snapshot,id:newId()}; draftAttempt.current=attempt;
  return attempt.id;
 }
 const changed=setter=>value=>{if(lock.current)return;draftAttempt.current=null;setter(value);};
 function submit(){
  const info=context&&include?context:null, id=idFor(JSON.stringify([subject,text,info]));
  return run(async()=>{
   const ticketId=await supportApi.openTicket(uid,id,{subject,text,context:info});
   if(!alive.current||supportAuth.getCurrentUser()?.uid!==uid)return;
   go({name:'support-thread',ticketId},{replace:true});
  });
 }
 function reply(){
  const id=idFor(text);
  return run(async()=>{
   await supportApi.sendMessage(uid,tid,id,text);
   if(!alive.current||supportAuth.getCurrentUser()?.uid!==uid)return;
   draftAttempt.current=null;setText('');setNote('Message envoyé. Vous pouvez actualiser les réponses.');
   try{
    const next=await supportApi.readTicket(uid,tid);
    if(alive.current&&supportAuth.getCurrentUser()?.uid===uid)setData(next);
   }catch{}
  });
 }
 const notices=<>{busy&&<Text accessibilityLiveRegion="polite" style={ui.muted}>Opération en cours…</Text>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
  {!!note&&<Text accessibilityLiveRegion="polite" style={ui.note}>{note}</Text>}</>;
 if(create)return <>
  <Intro title="Signaler un problème" caption="Votre message est visible par vous et le support autorisé. Ne saisissez pas de mot de passe, de jeton ni de données privées de clients."/>
  <Field label="Sujet" value={subject} onChangeText={changed(setSubject)} maxLength={120}/>
  <Field label="Décrire le problème" value={text} onChangeText={changed(setText)} maxLength={2000} multiline/>
  {context&&<Toggle title="Joindre le contexte technique" detail={'Facultatif : écran '+context.route+', version '+context.version+
   ', opération signalement, code non classé. Aucun journal, identifiant d’entreprise ou fichier n’est ajouté.'} value={include} onChange={changed(setInclude)}/>}
  <Action label="Envoyer le signalement" disabled={busy||subject.trim().length<3||!text.trim()} onPress={submit}/>
  {notices}
  <Action mode="quiet" label="Mes signalements" disabled={busy} onPress={()=>go({name:'support-home'},{replace:true})}/>
 </>;
 if(inbox)return <>
  <Intro title="Mes signalements" caption="Retrouvez uniquement les conversations de votre compte connecté."/>
  <Action label="Nouveau signalement" disabled={busy} onPress={()=>go({name:'support-new',from:route.from??'parametres'})}/>
  <Action mode="outline" label="Actualiser les signalements" disabled={busy} onPress={()=>load(false)}/>
  {notices}
  {data?.tickets.length===0&&<Text style={ui.muted}>Aucun signalement pour l’instant.</Text>}
  {data?.tickets.map(item=><Tile key={item.id} title={item.subject} detail={statusLabel(item.status)+' · '+formatDate(item.createdAt)}
   onPress={()=>go({name:'support-thread',ticketId:item.id})}/>)}
  {data?.cursor&&<Action mode="quiet" label="Afficher plus de signalements" disabled={busy} onPress={()=>load(true)}/>}
 </>;
 return <>
  <Intro title={data?.ticket.subject??'Conversation privée'} caption={data?.ticket?statusLabel(data.ticket.status):undefined}/>
  <Action mode="outline" label="Actualiser la conversation" disabled={busy} onPress={()=>load(false)}/>
  {notices}
  {data?.ticket.status==='open'&&<>
   <Field label="Écrire au support" value={text} onChangeText={changed(setText)} maxLength={2000} multiline/>
   <Action label="Envoyer le message" disabled={busy||!text.trim()} onPress={reply}/>
  </>}
  {data?.ticket.status==='resolved'&&<Text style={ui.note}>Ce signalement est résolu. La conversation reste consultable.</Text>}
  {data&&<Section>Messages · les plus récents d’abord</Section>}
  {data?.messages.map(item=><View style={ui.box} key={item.id}>
   <Text style={ui.tileTitle}>{item.author==='support'?'Support FramManager':'Vous'}</Text>
   <Text style={ui.muted}>{formatDate(item.createdAt)}</Text>
   <Text>{item.text}</Text>
  </View>)}
  {data?.cursor&&<Action mode="quiet" label="Afficher les messages précédents" disabled={busy} onPress={()=>load(true)}/>}
  <Action mode="quiet" label="Mes signalements" disabled={busy} onPress={()=>go({name:'support-home'},{replace:true})}/>
 </>;
}
