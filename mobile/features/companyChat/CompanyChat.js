import ChatInbox from './ChatInbox';
import SharedCompanyChat,{sharedChatReady,sharedChatApi,sharedPdfReady} from './SharedCompanyChat';
import React,{useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Tile,ui} from '../access/chrome';
import {copyPdf,dropPdf,hasPdf,sharePdfCopy,loadRemotePdf} from './attachments';
import {cloudServices} from '../cloudBackup/services';
const {newId}=require('../support/support.cjs');
const m=require('./model.cjs');
const makeId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
export default function CompanyChat({state,route,go,back,commit,chatInbox}){
 const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const sending=useRef(false),remoteAttempt=useRef(null),latestState=useRef(state);latestState.current=state;
 const [shared,setShared]=useState(route.openShared===true);
 const isPdf=route.name==='company-chat-pdf', orgId=route.orgId,canSend=m.canRead(state,orgId)&&(!isPdf||m.canSendReport(state,route));
 const list=m.rooms(state);
 const generalMessages=orgId&&m.canRead(state,orgId)?m.history(state,orgId):[];
 const generalIds=generalMessages.map(x=>x.id).join('|');
 useEffect(()=>{if(chatInbox&&route.legacyLocal&&orgId&&!isPdf&&!shared)chatInbox.markGeneral(orgId,generalMessages);},[generalIds,orgId,route.legacyLocal,isPdf,shared]);
 const send=async()=>{
  if(sending.current||!canSend)return;
  setError('');setBusy(true);sending.current=true;
  const id=makeId();let copied=false,done=false;
  try{
   if(isPdf){const key=await copyPdf(route.pdfUri,id);copied=true;
    await commit(s=>{if(!m.canSendReport(s,route))throw new Error('Vous n’avez plus le droit d’exporter ce bilan.');return m.add(s,orgId,{id,pdf:{key,name:route.pdfName}});});}
   else await commit(s=>m.add(s,orgId,{id,text}));
   done=true;setText('');
  }catch(e){if(copied)try{dropPdf(id);}catch{}setError(e.message||'Le message n’a pas pu être enregistré.');}
  finally{sending.current=false;setBusy(false);}
  if(done&&isPdf)go({name:'company-chat',orgId,legacyLocal:true},{replace:true});
 };
 const sendOnline=async()=>{
  if(!sharedPdfReady||sending.current||!canSend)return;
  const auth=cloudServices?.auth,uid=auth?.getCurrentUser()?.uid,version=auth?.getSessionVersion();
  if(!uid||!auth.getCurrentUser()?.emailVerified){setError('Connectez-vous à Firebase avec une adresse confirmée.');return;}
  const still=()=>auth.getCurrentUser()?.uid===uid&&auth.getSessionVersion()===version;
  sending.current=true;setBusy(true);setError('');
  try{
   if(!remoteAttempt.current||remoteAttempt.current.uid!==uid||remoteAttempt.current.version!==version)remoteAttempt.current={uid,version,id:newId()};
   const api=sharedChatApi,rooms=await api.rooms();
   if(!still()||!rooms.some(r=>r.id===orgId&&r.pdfEnabled))throw Error('Cette entreprise n’autorise pas le partage PDF en ligne.');
   const data=await loadRemotePdf(route.pdfUri,route.pdfName);
   if(!still()||!m.canSendReport(latestState.current,route))throw Error('Le compte ou le droit d’exportation a changé.');
   await api.sendPdf(orgId,remoteAttempt.current.id,data);
   if(!still())throw Error('Le compte a changé. Consultez le chat du compte d’origine pour vérifier l’envoi.');
   remoteAttempt.current=null;
   go({name:'company-chat',openShared:true,sharedOrgId:orgId},{replace:true});
  }catch(e){setError(e.message||'L’envoi en ligne n’a pas été confirmé.');}
  finally{sending.current=false;setBusy(false);}
 };
 if(isPdf)return <><Intro title="Envoyer le PDF au chat" caption="Confirmez l’envoi dans l’entreprise d’origine. Choisissez le chat local ou, s’il est autorisé, le chat partagé."/>
 <Text>{m.safePdfName(route.pdfName)}</Text>
 {m.canRead(state,orgId)&&<Text>Tous les membres actifs de {list.find(o=>o.id===orgId)?.name} verront ce document dans le chat local de cet appareil.</Text>}
 {['part','all'].includes(route.sourceKind)&&<Text accessibilityRole="alert">Ce PDF contient des données financières privées sur les participants. Ne confirmez que si tous les membres actifs peuvent les consulter.</Text>}
 {!canSend&&<Text accessibilityRole="alert">Vous ne pouvez pas exporter ce bilan dans cette entreprise.</Text>}
 {!list.length&&<Text>Aucune entreprise accessible.</Text>}
 {error?<Text accessibilityRole="alert">{error}</Text>:null}
 <Action label="Envoyer le PDF" disabled={busy||!canSend} onPress={send}/>
 {sharedPdfReady&&<><Text style={ui.muted}>En ligne : document privé pour les membres autorisés de cette entreprise. Limite 480 Kio, cinq PDF par jour et par membre.</Text><Action mode="outline" label="Envoyer le PDF en ligne" disabled={busy||!canSend} onPress={sendOnline}/></>}
 <Action mode="outline" label="Annuler" disabled={busy} onPress={back}/></>;
 if(shared&&sharedChatReady)return <SharedCompanyChat initialRoom={route.sharedOrgId??orgId} onClose={()=>setShared(false)} go={go}/>;
 if(chatInbox&&!route.legacyLocal)return <ChatInbox {...{state,route,go,inbox:chatInbox}} openLegacy={()=>go({name:'company-chat',orgId,legacyLocal:true})}/>;
 if(!orgId)return <><Intro title="Chats d’entreprise" caption="Conversations locales enregistrées sur cet appareil uniquement."/>
 {sharedChatReady&&<Action mode="outline" label={sharedPdfReady?'Chats partagés':'Chats partagés (texte uniquement)'} onPress={()=>setShared(true)}/>}
 <Tile tint title="Discussions sur les saisies" detail="Rapports et ventes · entreprises locales et partagées" onPress={()=>go({name:'company-chat-context'})}/>
 {list.map(o=><Tile key={o.id} title={o.name} onPress={()=>go({name:'company-chat',orgId:o.id,legacyLocal:true})}/>)}
 {!list.length&&<Text>Aucune entreprise accessible.</Text>}</>;
 if(!m.canRead(state,orgId))return <Intro title="Conversation non autorisée"/>;
 const messages=generalMessages;
 return <><Intro title={list.find(o=>o.id===orgId)?.name??'Chat d’entreprise'} caption="Historique local. Les messages ne sont pas synchronisés entre appareils."/>
 {sharedChatReady&&<Action mode="outline" label="Ouvrir le chat en ligne" onPress={()=>setShared(true)}/>}
 <Tile tint title="Discussions sur les saisies" detail="Rapports et ventes · liens vers chaque journée" onPress={()=>go({name:'company-chat-context',orgId})}/>
 {!messages.length&&<Text>Aucun message.</Text>}
 {messages.map(x=><View key={x.id} style={{padding:12,borderBottomWidth:1,borderColor:'#D9E1E8'}}>
 <Text style={{fontWeight:'700'}}>{x.authorName}</Text>
 <Text style={ui.note}>{new Date(x.at).toLocaleString('fr-FR')}</Text>
 <Text>{x.type==='text'?x.text:'PDF · '+x.pdf.name+(hasPdf(x.id)?' · Conservé sur cet appareil':' · Fichier indisponible')}</Text>
 {x.type==='pdf'&&hasPdf(x.id)&&<Action compact mode="outline" label="Ouvrir ou partager une copie" disabled={busy} onPress={async()=>{
  if(busy||!m.canRead(state,orgId))return;
  setBusy(true);setError('');try{await sharePdfCopy(x.id,x.pdf.name);}catch(e){setError(e.message);}finally{setBusy(false);}
 }}/>}
 </View>)}
 <Field label="Message" value={text} onChangeText={setText} maxLength={2000} multiline/>
 {error?<Text accessibilityRole="alert">{error}</Text>:null}
 <Action label="Envoyer" disabled={busy||!text.trim()} onPress={send}/>
 </>;
}
