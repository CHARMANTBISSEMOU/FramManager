import React,{useEffect,useRef,useState} from 'react';
import {AppState,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Intro,Section,Tile,ui} from '../access/chrome';
import {remoteLinks as api} from './remote-services';
import {cloudServices} from '../cloudBackup/services';
const {newId}=require('../support/support.cjs');
const feed=require('../feed/model.cjs'),inv=require('../inventory/model.cjs');
const fmt={pending:'En attente',accepted:'Approuvée',refused:'Refusée',cancelled:'Annulée'};
const who=()=>{const x=api?.identity();return x?x.uid+':'+x.version:null;};
export default function RemoteLinks({state,route,go,back}){
 const [identity,changeIdentity]=useState(who);
 useEffect(()=>{const change=()=>changeIdentity(who());const off=cloudServices?.auth.subscribe(change);change();return off;},[]);
 if(!api)return <><Intro title="Liaisons en ligne indisponibles" caption="Le service distant n’est pas configuré. Aucune demande distante n’a été envoyée."/><Action mode="outline" label="Retour" onPress={back}/></>;
 if(route.name==='module-link-create'){
  const valid=route.kind==='feed'?feed.mine(state).some(x=>x.id===route.storeId):route.kind==='vet'&&inv.canEdit(state,route.orgId,route.farmId,'vet');
  if(!state.session||!valid)return <Intro title="Source de liaison indisponible"/>;
 }
 if(!identity)return <><Intro title="Liaisons en ligne" caption="Connectez-vous à Firebase et confirmez votre adresse."/><Action label="Connexion" onPress={()=>go({name:'cloud-account'})}/></>;
 return <Flow key={identity+':'+route.name+':'+(route.kind??'')+':'+(route.storeId??'')+':'+(route.farmId??'')} identity={identity} state={state} route={route} go={go}/>;
}
function Flow({identity,state,route,go}){
 const creating=route.name==='module-link-create',kind=route.kind;
 const [requests,R]=useState([]),[destinations,D]=useState([]),[selected,S]=useState(null),[farms,F]=useState([]);
 const [busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState('');
 const live=useRef(true),lock=useRef(false),retries=useRef(new Map()),foreground=useRef(true),generation=useRef(0),reloadOnReturn=useRef(false);
 useEffect(()=>{
  live.current=true;load();
  const timer=creating?null:setInterval(()=>{if(AppState?.currentState==='active')load(true);},30000);
  const sub=AppState?.addEventListener?.('change',v=>{
   foreground.current=v==='active';
   if(!foreground.current){generation.current++;if(live.current){R([]);D([]);S(null);F([]);}}
   else if(lock.current)reloadOnReturn.current=true;else load(true);
  });
  return()=>{live.current=false;generation.current++;if(timer!==null)clearInterval(timer);sub?.remove();};
 },[]);
 const active=()=>live.current&&who()===identity;
 function keyFor(op){if(!retries.current.has(op))retries.current.set(op,newId());return retries.current.get(op);}
 async function run(fn,quiet=false){
  if(lock.current||!active()||!foreground.current)return;lock.current=true;B(true);E('');if(!quiet)N('');
  const n=++generation.current,valid=()=>active()&&foreground.current&&generation.current===n;
  try{await fn(valid);}catch(e){if(valid())E(e.message);}
  finally{
   lock.current=false;if(active())B(false);
   if(active()&&foreground.current&&reloadOnReturn.current){reloadOnReturn.current=false;void load(true);}
  }
 }
 function load(quiet=false){return run(async valid=>{
  try{
   if(creating){const result=await api.destinations();if(valid()){D(result.filter(o=>kind!=='vet'||o.vetEnabled));S(null);F([]);}}
   else{const result=await api.list();if(valid())R(result);}
  }catch(e){if(valid()){R([]);D([]);S(null);F([]);}throw e;}
 },quiet);}
 function select(o){return run(async valid=>{const result=o.member?await api.farms(o.id):[];if(valid()){S(o);F(result);}});}
 function create(o,f){
  return run(async valid=>{
   const source=kind==='feed'?{storeId:route.storeId}:{orgId:route.orgId,farmId:route.farmId};
   const target={orgId:o.id,...(f?{farmId:f.id}:{})};
   const op=JSON.stringify(['create',kind,source,target]);
   const receipt=await api.create({kind,source,target},keyFor(op));
   if(valid()){
    N('Demande confirmée par le serveur, en attente de la décision du PDG.');
    if(receipt.status==='pending')retries.current.delete(op);
   }
  });
 }
 function decide(row,status){return run(async valid=>{
  const op=JSON.stringify(['decision',row.id,status]);
  await api.decide(row.target.orgId,row.id,status,keyFor(op));
  if(valid()){
   retries.current.delete(op);
   R(previous=>previous.map(x=>x.id===row.id?{...x,status}:x));
   N('Décision confirmée par le serveur.');
  }
 });}
 const orgName=id=>state.organisations.find(o=>o.id===id)?.name??id;
 const farmName=(o,f)=>state.organisations.find(x=>x.id===o)?.farms.find(x=>x.id===f)?.name??f;
 const sourceName=row=>row.sourceLabel||(row.kind==='feed'?(state.feedStores?.find(x=>x.id===row.source.storeId)?.name??'Magasin · '+row.source.storeId):'Pharmacie · '+farmName(row.source.orgId,row.source.farmId));
 const targetName=row=>row.targetLabel||[orgName(row.target.orgId),row.target.farmId&&farmName(row.target.orgId,row.target.farmId)].filter(Boolean).join(' / ');
 const tile=row=><Tile key={row.id} title={sourceName(row)} detail={targetName(row)+' · '+fmt[row.status]}>
  {row.status==='pending'&&<View style={ui.row}>
   {['incoming','both'].includes(row.direction)&&<><Action compact label="Accepter" disabled={busy} onPress={()=>decide(row,'accepted')}/><Action compact mode="outline" label="Refuser" disabled={busy} onPress={()=>decide(row,'refused')}/></>}
   {['outgoing','both'].includes(row.direction)&&<Action compact mode="outline" label="Annuler la demande" disabled={busy} onPress={()=>decide(row,'cancelled')}/>}
  </View>}
 </Tile>;
 if(!active())return <Intro title="Session modifiée"/>;
 return <><Intro title={creating?(kind==='feed'?'Lier le magasin en ligne':'Lier la pharmacie en ligne'):'Demandes de liaison en ligne'}
  caption={creating?'Sélectionnez une destination autorisée par le serveur. La décision reste au PDG.':'Les 40 dernières demandes confirmées par le serveur. Une liaison ne fusionne pas les stocks ni ne remplace les prix automatiquement.'}/>
  <Action mode="outline" label="Actualiser" disabled={busy} onPress={()=>load()}/>
  {creating?<>{selected?<><Action mode="outline" label="Toutes les entreprises" disabled={busy} onPress={()=>{S(null);F([]);}}/><Section>{selected.name}</Section>
    <Action label="Demander pour cette entreprise" disabled={busy} onPress={()=>create(selected,null)}/>
    {farms.map(f=><Tile key={f.id} title={f.name}><Action compact label="Demander pour cette ferme" disabled={busy} onPress={()=>create(selected,f)}/></Tile>)}
    {selected.member&&!farms.length&&!busy&&<Text style={ui.muted}>Aucune ferme accessible sur le serveur.</Text>}
   </>:<>{destinations.map(o=><Tile key={o.id} title={o.name} detail={o.member?'Entreprise membre':'Entreprise publique'} onPress={()=>select(o)}/>)}{!destinations.length&&!busy&&!error&&<Text style={ui.muted}>Aucune destination autorisée disponible.</Text>}</>}
   <Action mode="quiet" label="Voir les demandes en ligne" onPress={()=>go({name:'module-links'})}/>
  </>:<><Section>À traiter en tant que PDG</Section>{requests.filter(r=>['incoming','both'].includes(r.direction)).map(tile)}
  {!requests.some(r=>['incoming','both'].includes(r.direction))&&!busy&&!error&&<Text style={ui.muted}>Aucune demande reçue.</Text>}
  <Section>Mes demandes envoyées</Section>{requests.filter(r=>r.direction==='outgoing').map(tile)}
  {!requests.some(r=>r.direction==='outgoing')&&!busy&&!error&&<Text style={ui.muted}>Aucune demande envoyée.</Text>}</>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
  {!!notice&&<Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>}
 </>;
}
