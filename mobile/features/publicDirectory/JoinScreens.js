import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Tile,Section,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const access=require('../access/model.cjs');
const label=status=>({pending:'En attente de réponse',accepted:'Demande acceptée',refused:'Demande refusée'}[status]??'Demande');
const auth=()=>cloudServices?.auth;
const api=()=>cloudServices?.joinRequests;
function useOnlineUser(){
 const [user,U]=useState(()=>auth()?.getCurrentUser());
 useEffect(()=>auth()?.subscribe(()=>U(auth()?.getCurrentUser())),[]);return user;
}
function connection(user,go){
 if(user?.emailVerified)return null;
 return <><Text style={ui.note}>Un compte Firebase avec une adresse vérifiée est nécessaire pour envoyer ou consulter vos demandes privées.</Text><Action mode="outline" label="Connexion Firebase" onPress={()=>go({name:'cloud-account'})}/></>;
}
function RequestSummary({row,owner=false}){
 return <><Tile title={label(row.status)} detail={row.companyName}/><Section>{owner?'Message du demandeur':'Votre demande'}</Section><Text style={ui.note}>{row.message}</Text>
 {row.status!=='pending'?<><Section>Réponse du PDG</Section><Text style={ui.note}>{row.answer||'Aucun commentaire supplémentaire.'}</Text>{row.status==='accepted'?<Text style={ui.muted}>La décision est enregistrée. L’accès aux fermes et données métier doit être configuré séparément ; il n’est pas accordé automatiquement par cette réponse.</Text>:null}</>:null}</>;
}
export function JoinForm({state,orgId,go}){
 const user=useOnlineUser(),uid=user?.uid;
 const [card,C]=useState(null),[row,R]=useState(null),[name,N]=useState(state.localProfile?.name??''),[message,M]=useState(''),[busy,B]=useState(false),[error,E]=useState('');
 const mounted=useRef(true),lock=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{let active=true;C(null);R(null);E('');B(true);(async()=>{try{
   if(user?.emailVerified){const existing=await api().mine(orgId);if(active&&existing){R(existing);B(false);return;}}
   const value=await cloudServices.publicDirectory.get(orgId);if(active){C(value);if(!value)E('Cette entreprise n’est plus publiée.');}
  }catch(e){if(active)E(e.message);}finally{if(active)B(false);}})();return()=>{active=false;};},[orgId,uid,user?.emailVerified]);
 async function submit(expectedUid){
  if(lock.current||!card)return;lock.current=true;B(true);E('');
  try{const result=await api().send({orgId,companyName:card.name,name,message},expectedUid);
   if(mounted.current&&auth()?.getCurrentUser()?.uid===expectedUid)R(result);
  }catch(e){if(mounted.current)E(e.message);}finally{lock.current=false;if(mounted.current)B(false);}
 }
 return <><Intro title="Demande d’intégration" kicker={row?.companyName??card?.name} caption="Envoyez votre demande directement au responsable de cette entreprise."/>
  {busy&&!row?<Text style={ui.muted}>Chargement…</Text>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {!user?.emailVerified?connection(user,go):row?<RequestSummary row={row}/>:card?<><Field label="Votre nom complet" value={name} onChangeText={N} maxLength={70}/><Field label="Votre message au PDG" value={message} onChangeText={M} multiline maxLength={500}/>
   <Text style={ui.muted}>Votre nom et ce message seront transmis uniquement au PDG. Votre adresse de connexion n’est pas publiée.</Text>
   <Action label="Envoyer la demande" disabled={busy||name.trim().length<2||message.trim().length<2} onPress={()=>submit(uid)}/></>:null}
  <Action mode="quiet" label="Mes demandes envoyées" onPress={()=>go({name:'directory-join-mine'})}/>
 </>;
}
export function JoinInboxTile({org,go}){
 const user=useOnlineUser(),[detail,D]=useState('Consulter les demandes reçues');
 useEffect(()=>{let active=true;
  const load=async()=>{if(!user?.emailVerified){D('Connectez Firebase pour consulter les demandes');return;}
   try{const result=await api().listReceived(org.id);if(active){const n=result.items.filter(r=>r.status==='pending').length;D(n?(result.next?'Au moins ':'')+n+' demande(s) en attente':result.next?'Consulter toutes les demandes':'Aucune demande en attente');}}
   catch{if(active)D('Consulter et actualiser les demandes');}};
  void load();const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});
  return()=>{active=false;sub.remove();};
 },[org.id,user?.uid,user?.emailVerified]);
 return <Tile title="Demandes d’intégration" detail={detail} onPress={()=>go({name:'directory-join-received',orgId:org.id})}/>;
}
export function JoinHub({state,go}){
 const user=useOnlineUser(),owned=access.companies(state).filter(o=>o.owner===state.session&&(o.published||o.directoryOnlineUid));
 return <><Intro title="Demandes d’intégration" caption="Retrouvez vos échanges avec les responsables d’entreprise."/>
  {connection(user,go)}
  <Tile title="Mes demandes envoyées" detail="Suivre les réponses des PDG" onPress={()=>go({name:'directory-join-mine'})}/>
  {owned.length>0?<><Section>Demandes reçues</Section>{owned.map(o=><Tile key={o.id} title={o.name} detail="Consulter et répondre" onPress={()=>go({name:'directory-join-received',orgId:o.id})}/>)}</>:null}
 </>;
}
export function JoinList({state,orgId,received,go}){
 const user=useOnlineUser(),uid=user?.uid,org=access.orgOf(state,orgId),allowed=!received||org?.owner===state.session&&!!access.memberOf(org,state.session);
 const [rows,R]=useState([]),[next,X]=useState(null),[busy,B]=useState(false),[error,E]=useState(''),[loaded,L]=useState(false);
 const live=useRef(true),seq=useRef(0),lock=useRef(false);
 async function refresh(more=false){
  if(!allowed||!user?.emailVerified||lock.current)return;
  lock.current=true;const n=++seq.current;B(true);E('');
  try{const result=received?await api().listReceived(orgId,more?next:null):await api().listMine(more?next:null);
   if(live.current&&seq.current===n&&auth()?.getCurrentUser()?.uid===uid){R(old=>more?[...new Map([...old,...result.items].map(x=>[x.id,x])).values()]:result.items);X(result.next);L(true);}
  }catch(e){if(live.current&&seq.current===n){E(e.message);if(!more){R([]);L(false);}}}
  finally{lock.current=false;if(live.current&&seq.current===n)B(false);}
 }
 useEffect(()=>{live.current=true;seq.current++;lock.current=false;R([]);X(null);L(false);E('');B(false);void refresh();const sub=AppState.addEventListener('change',v=>{if(v==='active')void refresh();});return()=>{live.current=false;seq.current++;sub.remove();};},[orgId,received,uid,user?.emailVerified]);
 if(!allowed)return <Intro title="Demandes non autorisées"/>;
 return <><Intro title={received?'Demandes d’intégration reçues':'Mes demandes envoyées'} kicker={received?org.name:undefined}/>
  {connection(user,go)}
  {busy&&!loaded?<Text style={ui.muted}>Chargement…</Text>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {loaded&&!rows.length?<Text style={ui.muted}>Aucune demande pour l’instant.</Text>:null}
  {rows.slice().sort((a,b)=>(a.status==='pending'?0:1)-(b.status==='pending'?0:1)||String(b.createdAt).localeCompare(String(a.createdAt))).map(row=><Tile key={row.id} title={received?row.name:row.companyName} detail={label(row.status)} onPress={()=>go({name:'directory-join-detail',requestId:row.id,orgId:row.orgId,received})}/>)}
  {user?.emailVerified?<><Action mode="quiet" label="Actualiser" disabled={busy} onPress={()=>refresh()}/>{next?<Action mode="outline" label="Afficher la suite" disabled={busy} onPress={()=>refresh(true)}/>:null}</>:null}
 </>;
}
export function JoinDetail({state,route,go}){
 const user=useOnlineUser(),uid=user?.uid,org=access.orgOf(state,route.orgId);
 const owner=route.received&&org?.owner===state.session&&!!access.memberOf(org,state.session);
 const [row,R]=useState(null),[answer,A]=useState(''),[busy,B]=useState(false),[error,E]=useState('');
 const lock=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;R(null);E('');B(false);
  if(user?.emailVerified&&(!route.received||owner)){B(true);api().get(route.requestId).then(r=>{if(active){R(r);if(!r)E('Demande introuvable.');}}).catch(e=>{if(active)E(e.message);}).finally(()=>{if(active)B(false);});}
  return()=>{active=false;};},[route.requestId,uid,user?.emailVerified,owner,route.received]);
 async function respond(decision,expectedUid){
  if(lock.current||!owner)return;lock.current=true;B(true);E('');
  try{const result=await api().respond(row.id,decision,answer,expectedUid);if(live.current&&auth()?.getCurrentUser()?.uid===expectedUid)R(result);}
  catch(e){if(live.current)E(e.message);}finally{lock.current=false;if(live.current)B(false);}
 }
 if(route.received&&!owner)return <Intro title="Demande non autorisée"/>;
 return <><Intro title={route.received?(row?.name??'Demande reçue'):'Ma demande'} kicker={row?.companyName}/>
  {connection(user,go)}{busy&&!row?<Text style={ui.muted}>Chargement…</Text>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {row?<><RequestSummary row={row} owner={owner}/>
   {owner&&row.status==='pending'?<><Field label="Réponse facultative au demandeur" value={answer} onChangeText={A} multiline maxLength={500}/>
    <Action label="Accepter la demande" disabled={busy} onPress={()=>Alert.alert('Accepter la demande ?', 'Cette décision sera transmise au demandeur. Elle n’ouvre pas automatiquement l’accès aux données privées.',[{text:'Annuler',style:'cancel'},{text:'Accepter',onPress:()=>respond('accepted',uid)}])}/>
    <Action mode="outline" label="Refuser la demande" disabled={busy} onPress={()=>Alert.alert('Refuser la demande ?', 'Votre réponse sera transmise au demandeur.',[{text:'Annuler',style:'cancel'},{text:'Refuser',style:'destructive',onPress:()=>respond('refused',uid)}])}/></>:null}</>:null}
 </>;
}
