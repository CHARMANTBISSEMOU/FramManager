import React,{useState} from 'react';
import {Text} from '../layout/AppText';
import {Alert} from 'react-native';
import {cloudServices} from '../cloudBackup/services';
import {Intro,Tile,Section,Action,ui} from '../access/chrome';
import {Calendar} from '../PeriodFields';
const audit=require('../sharedWorkspace/audit.cjs');
const {getBand}=require('../sharedWorkspace/reconcile.cjs');
const kindText={report:'Rapports',sale:'Ventes',expense:'Dépenses'};
function dateLabel(value){return new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));}
export default function OwnerAudit({state,route,go,commit}){
 const groups=audit.groups(state);
 const group=groups.find(g=>g.id===route.groupId&&Object.entries(g.scope).every(([k,v])=>route[k]===v));
 const [month,M]=useState(()=>route.date?.slice(0,7)??group?.days.at(-1)?.slice(0,7)??new Date().toISOString().slice(0,7));
 const [day,D]=useState(route.date??null),[error,E]=useState(''),[busy,B]=useState(false),[notice,N]=useState('');
 async function open(g){try{await commit(s=>audit.markSeen(s,g.scope,g.rows.map(r=>r.id)));go({name:'owner-audit-days',...g.scope,groupId:g.id});}catch(e){E(e.message);}}
 if(route.name==='owner-audit')return <><Intro title="Modifications des collaborateurs" caption="Historique des nouvelles saisies et des corrections reçues."/>
  {groups.map(g=><Tile key={Object.values(g.scope).join('/')+g.id} tint={g.unreadDays.length>0} title={g.author+' · '+kindText[g.kind]} detail={g.company+' / '+g.band+' · '+(g.unreadDays.length?g.unreadDays.length+' jour(s) à consulter':g.days.length+' jour(s) modifié(s)')} onPress={()=>open(g)}/>)}
  {groups.length===0?<Text style={ui.muted}>Aucune modification distante reçue.</Text>:null}{error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}</>;
 if(!group)return <Intro title="Historique indisponible"/>;
 const b=getBand(state,group.scope);
 if(!b)return <Intro title="Bande indisponible"/>;
 const rows=group.rows.filter(r=>r.day===day);
 const selected=group.rows.find(r=>r.id===route.rowId);
 function openRecord(r){go(r.kind==='report'?{name:'report-day',...group.scope,date:r.date}:r.kind==='sale'?{name:'sales-edit',...group.scope,saleDate:r.date}:{name:'expense-edit',...group.scope,rowId:r.date});}
 function details(value){
  if(!value||value.deleted)return <Text style={ui.muted}>Aucune saisie active.</Text>;
  if(group.kind==='report')return <>{[['Mortalités',value.deaths],['Aliment (sacs)',value.sacks],['Poulets consommés',value.consumed],['Chauffage',value.heating],['Observations',value.observations]].map(([k,v])=><Tile key={k} title={k} detail={v==null?'Non renseigné':String(v)}/>)}{(value.products??[]).map(p=><Tile key={p.id} title={p.name} detail={p.quantity+' '+(p.unit??'')}/>)}</>;
  if(group.kind==='sale')return <>{(value.lines??[]).map(p=><Tile key={p.id} title={p.label||'Vente'} detail={p.quantity+' × '+p.unitPrice+' FCFA'}/>)}</>;
  return <Tile title={value.label} detail={value.date+' · '+value.amount+' FCFA'+(value.deleted?' · Supprimée':'')}/>;
 }
 async function restore(){
  if(busy||!selected)return;B(true);E('');N('');
  try{
   const uid=cloudServices?.auth.getCurrentUser()?.uid;
   await audit.restoreChange({api:cloudServices.sharedRecords,state,scope:group.scope,row:selected,uid,commit,mutationId:audit.restoreMutation(selected)});
   N('Annulation enregistrée. L’ancienne et la nouvelle version restent consultables.');
  }catch(e){E(e.message);}finally{B(false);}
 }
 if(route.name==='owner-audit-detail'&&selected)return <><Intro title={selected.author} caption={dateLabel(selected.day)+' · Révision '+selected.revision}/>
  <Section>Avant</Section>{details(selected.previous)}
  <Section>Après</Section>{details(selected.payload)}
  <Action mode="outline" label="Ouvrir la saisie actuelle" onPress={()=>openRecord(selected)}/>
  {!selected.restoredBy&&!notice?<Action disabled={busy||b.archived} label="Annuler cette modification" onPress={()=>Alert.alert('Restaurer la version précédente ?', 'Une nouvelle révision sera créée. Une modification plus récente ne sera pas écrasée.',[{text:'Garder',style:'cancel'},{text:'Restaurer',onPress:restore}])}/>:null}
  {selected.restoredBy||notice?<Text style={ui.note}>{notice||'Annulation déjà enregistrée.'}</Text>:null}{error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
 </>;
 return <><Intro title={group.author} kicker={group.company+' / '+group.band} caption={kindText[group.kind]+' · '+group.days.length+' jour(s) concerné(s)'}/>
  <Calendar month={month} increment={i=>M(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-1+i,1)).toISOString().slice(0,7))} onPick={d=>go({...route,date:d},{replace:true})} selected={day} existing={Object.fromEntries(group.days.map(x=>[x,true]))} onlyMarked markLabel="modification reçue" b={b}/>
  {day?<><Section>{dateLabel(day)}</Section>
  {rows.map(r=><Tile key={r.id} title={r.previous?'Modification de saisie':'Nouvelle saisie'} detail={'Révision '+r.revision+(r.updatedAt?' · '+new Date(r.updatedAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'')} onPress={()=>go({name:'owner-audit-detail',...group.scope,groupId:group.id,date:day,rowId:r.id})}/>)}
  {rows[0]?<Action label={'Ouvrir '+(group.kind==='report'?'le rapport':group.kind==='sale'?'les ventes':'la dépense')} onPress={()=>openRecord(rows[0])}/>:null}</>:<Text style={ui.muted}>Choisissez un jour signalé pour voir ses modifications.</Text>}
 </>;
}
