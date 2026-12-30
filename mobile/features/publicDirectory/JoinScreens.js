import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState,Pressable,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Tile,Section,Toggle,ui,colors} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
import {markDirectoryResponseRead} from './useDirectoryAlerts';
const access=require('../access/model.cjs');
const {buildPersonalGrant,sharedRights,toggleRight,modelRights}=require('../sharedWorkspace/grant.cjs');
const rightsLabel={'band.reports':'Consulter les rapports','band.reports.write':'Enregistrer et corriger les rapports','band.sales':'Consulter les ventes','band.sales.write':'Enregistrer et corriger les ventes','band.expenses':'Consulter les dépenses','band.expenses.write':'Enregistrer, corriger et supprimer les dépenses manuelles','band.result':'Consulter le résultat','farm.inventory.view':'Consulter le magasin et la pharmacie','farm.inventory.manage':'Déclarer les mouvements de stock'};
const actionGroups=[
 {id:'reports',title:'Rapports',rights:['band.reports','band.reports.write']},
 {id:'sales',title:'Ventes',rights:['band.sales','band.sales.write']},
 {id:'expenses',title:'Dépenses',rights:['band.expenses','band.expenses.write']},
 {id:'inventory',title:'Magasin et pharmacie',rights:['farm.inventory.view','farm.inventory.manage']},
 {id:'result',title:'Résultat',rights:['band.result']},
];
const futureActions=['Créer une ferme','Gérer l’accès à la ferme','Modifier les paramètres de la ferme','Créer une bande','Paramétrer et archiver une bande','Mettre une bande à la corbeille ou la restaurer','Consulter l’évolution de l’entreprise','Gérer les codes d’invitation','Gérer les membres et leurs droits','Créer ou rectifier les articles, tarifs et produits','Consulter les comptes partenaires','Gérer les comptes partenaires','Modifier le capital ou les retraits','Exporter les résultats en PDF'];
function CheckRight({right,checked,onChange}){
 const title=rightsLabel[right];
 return <Pressable accessibilityRole="checkbox" accessibilityLabel={title} accessibilityState={{checked}} onPress={()=>onChange(!checked)} style={({pressed})=>[ui.tile,{flexDirection:'row',gap:12,alignItems:'center',opacity:pressed?0.7:1}]}>
  <View style={{width:24,height:24,borderWidth:1.5,borderColor:colors.navy,borderRadius:5,backgroundColor:checked?colors.navy:colors.white,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:16,color:colors.white,fontWeight:'800'}}>{checked?'✓':''}</Text></View>
  <Text style={[ui.tileTitle,{flex:1}]}>{title}</Text>
 </Pressable>;
}
const label=status=>({pending:'En attente de réponse',accepted:'Demande acceptée',refused:'Demande refusée',revoked:'Accès retiré'}[status]??'Demande');
const auth=()=>cloudServices?.auth;
const api=()=>cloudServices?.joinRequests;
function useOnlineUser(){
 const [user,U]=useState(()=>auth()?.getCurrentUser());
 useEffect(()=>auth()?.subscribe(()=>U(auth()?.getCurrentUser())),[]);return user;
}
function connection(user,go){
 if(user?.emailVerified)return null;
 const recovery=auth()?.sessionRecoveryState?.();
 if(['pending','offline','storage-error'].includes(recovery))return <Text style={ui.note}>Récupération automatique de la connexion enregistrée. Vos données locales restent accessibles.</Text>;
 return <><Text style={ui.note}>Un compte Firebase avec une adresse vérifiée est nécessaire pour envoyer ou consulter vos demandes privées.</Text><Action mode="outline" label="Connexion Firebase" onPress={()=>go({name:'cloud-account'})}/></>;
}
function RequestSummary({row,owner=false}){
 return <><Tile title={label(row.status)} detail={row.companyName}/><Section>{owner?'Message du demandeur':'Votre demande'}</Section><Text style={ui.note}>{row.message}</Text>
 {row.status!=='pending'?<><Section>Réponse du PDG</Section><Text style={ui.note}>{row.answer||'Aucun commentaire supplémentaire.'}</Text>{row.status==='accepted'?<Text style={ui.muted}>{row.grant?'Rôle : '+row.grant.role+' · '+Object.keys(row.grant.farms).length+' ferme(s) autorisée(s).':'Ancienne demande acceptée. Le PDG doit définir les droits avant l’accès.'}</Text>:null}</>:null}</>;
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
 useEffect(()=>{if(!uid||!user?.emailVerified||row?.status!=='pending')return;let active=true;const timer=setInterval(async()=>{if(!active||AppState.currentState!=='active')return;try{const updated=await api().mine(orgId);if(active&&updated&&auth()?.getCurrentUser()?.uid===uid){R(updated);if(updated.status!=='pending')void markDirectoryResponseRead(uid,updated).catch(()=>{});}}catch{}},6000);return()=>{active=false;clearInterval(timer);};},[uid,user?.emailVerified,orgId,row?.status]);
 async function submit(expectedUid){
  if(lock.current||!card)return;lock.current=true;B(true);E('');
  try{const result=await api().send({orgId,companyName:card.name,name,message},expectedUid);
   if(mounted.current&&auth()?.getCurrentUser()?.uid===expectedUid)R(result);
  }catch(e){if(mounted.current)E(e.message);}finally{lock.current=false;if(mounted.current)B(false);}
 }
 return <><Intro title="Demande d’intégration" kicker={row?.companyName??card?.name} caption="Envoyez votre demande directement au responsable de cette entreprise."/>
  {busy&&!row?<Text style={ui.muted}>Chargement…</Text>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {!user?.emailVerified?connection(user,go):row?<><RequestSummary row={row}/>{row.status==='accepted'&&row.grant?<Action label="Ouvrir l’entreprise" onPress={()=>go({name:'shared-company',orgId})}/>:null}</>:card?<><Field label="Votre nom complet" value={name} onChangeText={N} maxLength={70}/><Field label="Votre message au PDG" value={message} onChangeText={M} multiline maxLength={500}/>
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
  void load();const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},6000);
  return()=>{active=false;sub.remove();clearInterval(timer);};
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
 useEffect(()=>{live.current=true;seq.current++;lock.current=false;R([]);X(null);L(false);E('');B(false);void refresh();const sub=AppState.addEventListener('change',v=>{if(v==='active')void refresh();});const timer=setInterval(()=>{if(AppState.currentState==='active'&&!next)void refresh();},6000);return()=>{live.current=false;seq.current++;sub.remove();clearInterval(timer);};},[orgId,received,uid,user?.emailVerified]);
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
 const [row,R]=useState(null),[answer,A]=useState(''),[position,Position]=useState(''),[rights,Rights]=useState([]),[section,SectionOpen]=useState(null),[scopeOpen,ScopeOpen]=useState(false),[modelsOpen,ModelsOpen]=useState(false),[futureOpen,FutureOpen]=useState(false),[farms,Farms]=useState([]),[bands,Bands]=useState([]),[busy,B]=useState(false),[error,E]=useState('');
 const lock=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;R(null);E('');B(false);
  Position('');A('');Rights([]);Farms([]);Bands([]);SectionOpen(null);ScopeOpen(false);ModelsOpen(false);FutureOpen(false);
  if(user?.emailVerified&&(!route.received||owner)){B(true);api().get(route.requestId).then(r=>{if(active){R(r);if(!r)E('Demande introuvable.');else if(!route.received)void markDirectoryResponseRead(uid,r).catch(()=>{});else if(r.grant){A(r.answer??'');Position(r.grant.role);Rights([...r.grant.rights]);Farms(Object.keys(r.grant.farms));Bands(Object.entries(r.grant.farms).flatMap(([f,v])=>Object.keys(v.bands).map(b=>f+'/'+b)));}}}).catch(e=>{if(active)E(e.message);}).finally(()=>{if(active)B(false);});}
  return()=>{active=false;};},[route.requestId,uid,user?.emailVerified,owner,route.received]);
 useEffect(()=>{if(route.received||!uid||!row||!user?.emailVerified)return;let active=true;const timer=setInterval(async()=>{if(!active||AppState.currentState!=='active')return;try{const updated=await api().get(route.requestId);if(active&&updated&&auth()?.getCurrentUser()?.uid===uid){R(updated);void markDirectoryResponseRead(uid,updated).catch(()=>{});}}catch{}},6000);return()=>{active=false;clearInterval(timer);};},[route.requestId,route.received,uid,user?.emailVerified,!!row]);
 async function respond(decision,expectedUid){
  if(lock.current||!owner)return;lock.current=true;B(true);E('');
  try{const grant=decision==='accepted'?buildPersonalGrant(org,state.session,position,rights,farms,bands):undefined;
   if(grant){for(const [farmId,farm] of Object.entries(grant.farms))for(const bandId of Object.keys(farm.bands))await cloudServices.sharedRecords.publishBandStatus({orgId:org.id,farmId,bandId},org.farms.find(f=>f.id===farmId)?.bands.find(b=>b.id===bandId)?.archived?'archived':'active',expectedUid);}
   const result=await api().respond(row.id,decision,answer,expectedUid,grant,row.updatedAt);if(live.current&&auth()?.getCurrentUser()?.uid===expectedUid)R(result);}
  catch(e){if(live.current)E(e.message);}finally{lock.current=false;if(live.current)B(false);}
 }
 if(route.received&&!owner)return <Intro title="Demande non autorisée"/>;
 const scopeMissing=(rights.some(x=>x.startsWith('farm.'))&&!farms.length)||(rights.some(x=>x.startsWith('band.'))&&!bands.length);
 return <><Intro title={route.received?(row?.name??'Demande reçue'):'Ma demande'} kicker={row?.companyName}/>
  {connection(user,go)}{busy&&!row?<Text style={ui.muted}>Chargement…</Text>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {row?<><RequestSummary row={row} owner={owner}/>
   {!owner&&row.status==='accepted'&&row.grant?<Action label="Ouvrir l’entreprise" onPress={()=>go({name:'shared-company',orgId:row.orgId})}/>:null}
   {owner&&['pending','accepted'].includes(row.status)?<>
    <Section>Poste et droits personnels</Section>
    <Field label="Poste / fonction (facultatif)" value={position} onChangeText={Position} maxLength={70} placeholder="Collaborateur"/>
    <Text style={ui.muted}>Le poste est un intitulé. Cochez vous-même les actions autorisées ; chaque saisie active aussi la consultation nécessaire.</Text>
    <Tile title="Modèles de droits (facultatif)" detail={modelsOpen?'Fermer':'Copier les droits d’un poste existant'} onPress={()=>ModelsOpen(v=>!v)}/>
    {modelsOpen?(org.roles??[]).map(r=><Tile key={r.id} title={r.label} detail="Utiliser comme point de départ, puis personnaliser" onPress={()=>{Position(r.label);Rights(modelRights(r));ModelsOpen(false);}}/>):null}
    <Section>Actions autorisées ({rights.length}/{sharedRights.length})</Section>
    {actionGroups.map(g=><View key={g.id} style={{gap:5}}><Tile title={g.title} detail={g.rights.filter(x=>rights.includes(x)).length+'/'+g.rights.length+' cochées'} onPress={()=>SectionOpen(old=>old===g.id?null:g.id)}/>
      {section===g.id?<View style={{backgroundColor:'#eff6ff',borderRadius:12,padding:8,gap:6}}>{g.rights.map(right=><CheckRight key={right} right={right} checked={rights.includes(right)} onChange={v=>Rights(old=>toggleRight(old,right,v))}/>)}</View>:null}</View>)}
    <Tile title="Autres actions de l’application" detail="Pas encore disponibles à distance" onPress={()=>FutureOpen(v=>!v)}/>
    {futureOpen?<View style={ui.box}><Text style={ui.note}>Ces fonctions restent dans l’espace local. Elles ne sont pas encore activables pour un membre distant.</Text>{futureActions.map(x=><Text key={x} style={ui.muted}>• {x}</Text>)}</View>:null}
    <Section>Accès aux espaces</Section>
    <Tile title="Fermes et bandes accessibles" detail={farms.length+' ferme(s) · '+bands.length+' bande(s)'} onPress={()=>ScopeOpen(v=>!v)}/>
    {scopeOpen?org.farms.map(f=><React.Fragment key={f.id}><Toggle title={f.name} value={farms.includes(f.id)} onChange={v=>{Farms(old=>v?[...new Set([...old,f.id])]:old.filter(x=>x!==f.id));if(!v)Bands(old=>old.filter(x=>!x.startsWith(f.id+'/')));}}/>
     {farms.includes(f.id)?f.bands.map(b=><Toggle key={b.id} title={b.name+(b.archived?' · Archivée':'')} value={bands.includes(f.id+'/'+b.id)} onChange={v=>Bands(old=>v?[...new Set([...old,f.id+'/'+b.id])]:old.filter(x=>x!==f.id+'/'+b.id))}/>):null}</React.Fragment>):null}
    {scopeMissing?<Text style={ui.note}>Choisissez les fermes et bandes nécessaires pour ces actions.</Text>:null}
    <Field label="Réponse facultative au demandeur" value={answer} onChangeText={A} multiline maxLength={500}/>
    <Action label={row.status==='accepted'?'Mettre à jour les droits':'Accepter et attribuer les droits'} disabled={busy||scopeMissing} onPress={()=>Alert.alert('Confirmer les droits ?', 'Seuls les droits et bandes choisis seront accessibles sur l’autre appareil.',[{text:'Annuler',style:'cancel'},{text:'Confirmer',onPress:()=>respond('accepted',uid)}])}/>
    <Action mode="outline" label={row.status==='accepted'?'Retirer l’accès':'Refuser la demande'} disabled={busy} onPress={()=>Alert.alert(row.status==='accepted'?'Retirer l’accès ?':'Refuser la demande ?', 'La réponse sera transmise au demandeur.',[{text:'Annuler',style:'cancel'},{text:'Confirmer',style:'destructive',onPress:()=>respond(row.status==='accepted'?'revoked':'refused',uid)}])}/></>:null}</>:null}

 </>;
}
