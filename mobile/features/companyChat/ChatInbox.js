import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Intro,Tile,ui,colors} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const c=require('./context.cjs');
const a=require('../access/model.cjs');
const dateLabel=at=>new Date(at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
export default function ChatInbox({state,route,go,inbox,openLegacy}){
 const [busy,B]=useState(null),[error,E]=useState(''),[visible,V]=useState(24);
 const latest=useRef({state,inbox});latest.current={state,inbox};
 const lock=useRef(false),company=route.orgId?a.orgOf(state,route.orgId)?.name??inbox?.allowed.find(s=>s.orgId===route.orgId)?.companyName:null;
 const rows=(inbox?.rows??[]).filter(row=>!route.orgId||row.scope.orgId===route.orgId);
 const canCompose=(inbox?.allowed??[]).some(s=>s.mode!=='local-general'&&(!route.orgId||s.orgId===route.orgId));
 const unread=rows.filter(row=>row.unread).length;
 const openThread=row=>{
  if(lock.current||!latest.current.inbox?.isCurrent(row))return;
  inbox.markItems([row]);
  if(row.scope.mode==='local-general'){go({name:'company-chat',orgId:row.scope.orgId,legacyLocal:true});return;}
  go({name:'company-chat-context',...c.anchor(row.context),remote:row.scope.mode==='member',localOnly:row.scope.mode==='local'});
 };
 async function openDay(row){
  if(lock.current||!latest.current.inbox?.isCurrent(row))return;
  lock.current=true;B(row.key);E('');
  try{
   const x=c.anchor(row.context),s=row.scope;let dest;
   if(s.mode==='member'){
    const fresh=await cloudServices.joinRequests.mine(x.orgId);
    if(!latest.current.inbox?.isCurrent(row))throw Error('Votre session ou vos droits ont changé.');
    dest=c.remoteDestination(fresh,x);
    const status=await cloudServices.sharedRecords.getBandStatus(x,s.uid);
    if(!latest.current.inbox?.isCurrent(row)||!['active','archived'].includes(status))throw Error('Bande indisponible.');
   }else dest=c.localDestination(latest.current.state,x);
   if(!latest.current.inbox?.isCurrent(row))throw Error('Votre session ou vos droits ont changé.');
   inbox.markItems([row]);go(dest);
  }catch(e){E(e.message||'Journée indisponible.');}
  finally{lock.current=false;B(null);}
 }
 return <>
  <Intro title="Messages" kicker={company} caption={unread?unread+' message'+(unread>1?'s':'')+' non lu'+(unread>1?'s':''):undefined}/>
  {canCompose?<Action label="Nouveau message" onPress={()=>go({name:'company-chat-context',orgId:route.orgId,remote:route.remote===true,chooseScope:true})}/>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {inbox?.readError?<Text style={ui.muted}>L'état de lecture n'a pas pu être conservé.</Text>:null}
  {!rows.length?<Text style={ui.muted}>{inbox?.loading?'Chargement des messages…':'Aucun message.'}</Text>:null}
  {rows.slice(0,visible).map(row=><View key={row.key} style={[ui.box,row.unread&&{borderLeftColor:colors.navy,borderLeftWidth:4}]}>
   <Tile title={row.own?'Vous':row.writerLabel} detail={dateLabel(row.at)} tint={row.unread} onPress={()=>openThread(row)}>
    {row.unread?<Text style={[ui.badge,{color:colors.navy,fontWeight:'800'}]}>Nouveau</Text>:null}
    <Text>{row.text}</Text>
   </Tile>
   <Text style={ui.muted}>{row.scope.companyName}{row.context?' · '+row.scope.farmName+' · '+row.scope.bandName:' · Sur cet appareil'}</Text>
   {row.context?<Action compact mode="outline" label={c.kindName(row.context.kind)+' du '+row.context.date+' · Voir la journée'} disabled={!!busy} onPress={()=>openDay(row)}/>:null}
  </View>)}
  {rows.length>visible?<Action mode="outline" compact label="Voir les messages précédents" onPress={()=>V(n=>n+24)}/>:null}
  {inbox?.error?<><Text style={ui.muted}>Certaines discussions sont momentanément indisponibles.</Text><Action compact mode="quiet" label="Réessayer" onPress={inbox.refresh}/></>:null}
  {openLegacy&&(!route.orgId||a.orgOf(state,route.orgId))?<Action compact mode="quiet" label="Autres messages et documents" onPress={openLegacy}/>:null}
 </>;
}
