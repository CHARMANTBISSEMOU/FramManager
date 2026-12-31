import React,{useEffect,useState} from 'react';
import {Text} from '../layout/AppText';
import {Alert} from 'react-native';
import {cloudServices} from '../cloudBackup/services';
import {Intro,Tile,Section,Action,ui} from '../access/chrome';
import {Calendar} from '../PeriodFields';
import {VetPhoto} from '../reports/VetPhoto';
const vetPhoto=require('../reports/vet-photo.cjs');
const audit=require('../sharedWorkspace/audit.cjs');
const {getBand,localCanonical,keyOf}=require('../sharedWorkspace/reconcile.cjs');
const {differences,entrySummary,saleText}=require('../sharedWorkspace/review-diff.cjs');
const id=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
function Changes({kind,before,after}){
 const rows=differences(kind,before,after);
 return rows.length?rows.map((x,i)=><Tile key={i} title={x.label} detail={!before||before.deleted?x.after:'Avant : '+x.before+' → Après : '+x.after}/>):<Text style={ui.muted}>Aucune valeur modifiée.</Text>;
}
function ReviewPhotos({scope,date,before,after,uid}){
 const older=before?.products??[],newer=after?.products??[];
 const oldById=new Map(older.map(x=>[x.id,x])),newById=new Map(newer.map(x=>[x.id,x]));
 const ids=[...new Set([...older,...newer].map(x=>x.id))];
 const attachments=ids.flatMap(id=>{
  const prior=oldById.get(id),next=newById.get(id);
  if(prior?.photoId===next?.photoId){
   // Keep the same photograph visible if its product identity/usage changed.
   return next?.photoId&&JSON.stringify(prior)!==JSON.stringify(next)?[{row:next,title:'Photo conservée · '+vetPhoto.label(next),id:id+'-same'}]:[];
  }
  return [...(prior?.photoId?[{row:prior,title:'Avant · '+vetPhoto.label(prior),id:id+'-before'}]:[]),...(next?.photoId?[{row:next,title:'Proposition · '+vetPhoto.label(next),id:id+'-after'}]:[])];
 });
 if(!attachments.length)return null;
 return <><Section>Photos vétérinaires</Section>{attachments.map(p=><React.Fragment key={p.id}><Tile title={p.title} detail={vetPhoto.quantityLabel(p.row)}/><VetPhoto scope={scope} date={date} row={p.row} uid={uid}/></React.Fragment>)}</>;
}
function photoAdded(row){
 return row.kind==='report'&&row.payload?.products?.some(p=>p.photoId&&!(row.decisionPrevious??row.previous)?.products?.some(x=>x.id===p.id&&x.photoId===p.photoId));
}
function ReviewDetail({state,group,row,b,commit,go,openRecord}){
 const [remote,R]=useState(null),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState('');
 const uid=cloudServices?.auth.getCurrentUser()?.uid,proposal=row.reviewStatus==='pending';
 async function load(){B(true);E('');try{R(await cloudServices.sharedRecords.get(group.scope,row.kind,row.date,uid));}catch(e){E(e.message);}finally{B(false);}}
 useEffect(()=>{if(proposal)void load();},[row.id,proposal,uid]);
 const comparisonBefore=proposal?remote?.payload??row.previous:row.decisionPrevious??row.previous;
 const canonical=localCanonical(b,row.kind,row.date),meta=b.sharedRevisions?.[keyOf(row.kind,row.date)];
 const draft=row.kind==='report'?b.reportDrafts?.[row.date]:row.kind==='sale'?b.saleDrafts?.[row.date]:null;
 const diverged=!!remote&&(canonical!==meta?.localValue||meta?.revision!==remote.revision||meta?.mutationId!==remote.mutationId||!!draft);
 async function decide(accept){
  if(busy||!remote)return;B(true);E('');N('');
  try{await audit.reviewChange({api:cloudServices.sharedRecords,state,scope:group.scope,row,remote,accept,uid,commit,mutationId:id()});
   N(accept?'Modification acceptée en ligne. La synchronisation locale vérifiera les éventuels écarts.':'Modification refusée. La version Firebase est conservée.');}
  catch(e){E(e.message);}finally{B(false);}
 }
 return <><Intro title={group.author} kicker={group.company+' / '+group.farm+' / '+group.band} caption={dateLabel(row.day)+' · '+kindText[row.kind]+' · Modification '+(proposal?'à valider':row.reviewStatus==='accepted'?'acceptée':'refusée')}/>
  {row.baseRevision!==row.revision?<Text style={ui.note}>La saisie de départ diffère de la version actuelle. Vérifiez les valeurs proposées.</Text>:null}
  <Section>Avant / Après</Section>
  <Changes kind={row.kind} before={comparisonBefore} after={row.payload}/>
  {row.kind==='report'?<ReviewPhotos scope={group.scope} date={row.date} before={comparisonBefore} after={row.payload} uid={uid}/>:null}
  {row.kind==='report'&&row.payload?.products?.some(p=>p.photoId&&!p.catalogId)&&row.reviewStatus!=='rejected'?<Text style={ui.note}>{proposal?'La photo est jointe à la proposition. Après validation, ouvrez le rapport pour identifier le produit.':'Ouvrez le rapport accepté pour identifier le produit, le choisir dans la pharmacie ou créer sa fiche.'}</Text>:null}
  {proposal?<>{remote?<Text style={ui.muted}>La proposition n’a pas remplacé la version en ligne.</Text>:<Text style={ui.muted}>Chargement de la version en ligne…</Text>}
   {remote&&remote.revision!==row.revision?<Text style={ui.note}>La version en ligne a évolué depuis la demande. La comparaison ci-dessus est actualisée.</Text>:null}
   {diverged?<><Text style={ui.note}>Les versions locale et Firebase diffèrent, ou un brouillon local existe. Résolvez l’écart avant d’accepter.</Text><Action mode="outline" label="Comparer la version locale et Firebase" onPress={()=>go({name:'shared-conflict',...group.scope,kind:row.kind,date:row.date})}/></>:null}
   <Action disabled={busy||!remote||diverged||b.archived} label="Accepter la modification" onPress={()=>Alert.alert('Appliquer la modification proposée ?', 'Une nouvelle révision sera créée. Les versions précédentes seront conservées.',[{text:'Annuler',style:'cancel'},{text:'Accepter',onPress:()=>decide(true)}])}/>
   <Action mode="outline" disabled={busy||!remote} label="Conserver la version Firebase" onPress={()=>Alert.alert('Refuser cette modification ?', 'La déclaration officielle restera inchangée. La proposition sera conservée dans l’historique.',[{text:'Annuler',style:'cancel'},{text:'Conserver',onPress:()=>decide(false)}])}/>
   <Action mode="quiet" disabled={busy} label="Actualiser les versions" onPress={load}/>
  </>:audit.currentEntryStatus(b,row)==='deleted'?<Text style={ui.note}>Cette saisie n’est plus active.</Text>:<Action mode="outline" label={audit.currentEntryStatus(b,row)==='ready'?'Ouvrir la saisie actuelle':'Comparer les versions'} onPress={()=>openRecord(row)}/>}
  {notice?<Text style={ui.note}>{notice}</Text>:null}{error?<Text style={ui.error} accessibilityRole="alert">{error}</Text>:null}
 </>;
}
const kindText={report:'Rapports',sale:'Ventes',expense:'Dépenses'};
function dateLabel(value){return new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));}
export default function OwnerAudit({state,route,go,commit}){
 const groups=audit.groups(state);
 const group=groups.find(g=>g.id===route.groupId&&Object.entries(g.scope).every(([k,v])=>route[k]===v));
 const [month,M]=useState(()=>route.date?.slice(0,7)??group?.days.at(-1)?.slice(0,7)??new Date().toISOString().slice(0,7));
 const day=route.date??null,[error,E]=useState(''),[busy,B]=useState(false),[notice,N]=useState('');
 async function openDetail(g,r){try{if(!r.seen)await commit(s=>audit.markSeen(s,g.scope,[r.id]));go({name:'owner-audit-detail',...g.scope,groupId:g.id,date:r.day,rowId:r.id});}catch(e){E(e.message);}}
 function open(g){
  if(g.rows.length===1){void openDetail(g,g.rows[0]);return;}
  const latest=g.rows.find(r=>!r.seen)??g.rows.find(r=>r.reviewStatus==='pending')??g.rows[0];
  go({name:'owner-audit-days',...g.scope,groupId:g.id,date:latest.day});
 }
 function rowTitle(r){return (r.reviewStatus==='pending'?'Modification à valider':r.reviewStatus==='accepted'?'Modification acceptée':r.reviewStatus==='rejected'?'Modification refusée':!r.previous||r.previous.deleted?'Nouvelle saisie':'Modification de saisie')+(photoAdded(r)?' · Photo vétérinaire':'');}
 if(route.name==='owner-audit')return <><Intro title="Modifications des collaborateurs" caption="Historique des nouvelles saisies et des corrections reçues."/>
  {groups.map(g=>{const recent=g.rows.find(r=>!r.seen)??g.rows.find(r=>r.reviewStatus==='pending')??g.rows[0];return <Tile key={Object.values(g.scope).join('/')+g.id} tint={g.unreadDays.length>0} title={g.author+' · '+kindText[g.kind]} detail={g.company+' / '+g.farm+' / '+g.band+' · '+dateLabel(recent.day)} onPress={()=>open(g)}>
   <Text style={ui.muted}>{rowTitle(recent)} · {entrySummary(g.kind,recent.payload)}</Text>
   {(g.rows.length>1||g.pendingCount>0)?<Text style={ui.badge}>{g.unreadDays.length?g.unreadDays.length+' jour(s) à lire':g.days.length+' jour(s) dans l’historique'}{g.pendingCount?' · '+g.pendingCount+' modification(s) à valider':''}</Text>:null}
  </Tile>;})}
  {groups.length===0?<Text style={ui.muted}>Aucune modification distante reçue.</Text>:null}{error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}</>;
 if(!group)return <Intro title="Historique indisponible"/>;
 const b=getBand(state,group.scope);
 if(!b)return <Intro title="Bande indisponible"/>;
 const rows=group.rows.filter(r=>r.day===day);
 const selected=group.rows.find(r=>r.id===route.rowId);
 function openRecord(r){
  const status=audit.currentEntryStatus(b,r);
  if(status==='missing'){go({name:'shared-conflict',...group.scope,kind:r.kind,date:r.date});return;}
  if(status==='deleted')return;
  go(r.kind==='report'?{name:'report-day',...group.scope,date:r.date}:r.kind==='sale'?{name:b.archived?'sales-read':'sales-edit',...group.scope,saleDate:r.date}:{name:'expense-edit',...group.scope,rowId:r.date});
 }
 function currentAvailable(r){return audit.currentEntryStatus(b,r)==='ready';}
 function details(value){
  if(!value||value.deleted)return <Text style={ui.muted}>Aucune saisie active.</Text>;
  if(group.kind==='report')return <>{[['Mortalités',value.deaths],['Aliment (sacs)',value.sacks],['Poulets consommés',value.consumed],['Chauffage',value.heating],['Observations',value.observations]].map(([k,v])=><Tile key={k} title={k} detail={v==null?'Non renseigné':String(v)}/>)}{(value.products??[]).map(p=><React.Fragment key={p.id}><Tile title={vetPhoto.label(p)} detail={vetPhoto.quantityLabel(p)}/><VetPhoto scope={group.scope} date={selected?.date??day} row={p} uid={cloudServices?.auth.getCurrentUser()?.uid}/></React.Fragment>)}</>;
  if(group.kind==='sale')return <>{(value.lines??[]).map(p=><Tile key={p.id} title={p.label||'Vente'} detail={saleText(p)}/>)}</>;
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
 if(route.name==='owner-audit-detail'&&selected?.reviewStatus)return <>
  <ReviewDetail state={state} group={group} row={selected} b={b} commit={commit} go={go} openRecord={openRecord}/>
  {selected.reviewStatus==='accepted'&&!selected.restoredBy&&!notice?<Action disabled={busy||b.archived} label="Annuler cette modification" onPress={()=>Alert.alert('Restaurer la version précédente ?', 'Une nouvelle révision sera créée. Une modification plus récente ne sera pas écrasée.',[{text:'Garder',style:'cancel'},{text:'Restaurer',onPress:restore}])}/>:null}
  {selected.restoredBy||notice?<Text style={ui.note}>{notice||'Annulation déjà enregistrée.'}</Text>:null}{error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
 </>;
 if(route.name==='owner-audit-detail'&&selected)return <><Intro title={group.author} kicker={group.company+' / '+group.farm+' / '+group.band} caption={dateLabel(selected.day)+' · '+kindText[group.kind]+' · '+rowTitle(selected)}/>
  {selected.previous&&!selected.previous.deleted?<><Section>Valeurs modifiées</Section><Changes kind={group.kind} before={selected.previous} after={selected.payload}/></>:<Tile tint title={rowTitle(selected)} detail={entrySummary(group.kind,selected.payload)}/>}
  {selected.kind==='sale'&&selected.payload?.lines?.length>1?<><Section>Détail des ventes</Section>{details(selected.payload)}</>:null}
  {selected.kind==='report'?<ReviewPhotos scope={group.scope} date={selected.date} before={selected.previous} after={selected.payload} uid={cloudServices?.auth.getCurrentUser()?.uid}/>:null}
  {audit.currentEntryStatus(b,selected)==='missing'?<Text style={ui.note}>Cette saisie n’est pas encore intégrée à la bande. Comparez les données avant de l’ouvrir.</Text>:null}
  {audit.currentEntryStatus(b,selected)==='deleted'?<Text style={ui.note}>Cette saisie n’est plus active : elle a été supprimée ou annulée depuis.</Text>:<Action mode="outline" label={currentAvailable(selected)?'Ouvrir la saisie actuelle':'Comparer les versions'} onPress={()=>openRecord(selected)}/>}
  {selected.kind==='report'&&selected.payload?.products?.some(p=>p.photoId&&!p.catalogId)?<Text style={ui.note}>Ouvrez le rapport pour identifier le produit, le choisir dans la pharmacie ou créer sa fiche. La photo reste jointe.</Text>:null}
  {!selected.restoredBy&&!notice?<Action disabled={busy||b.archived} label="Annuler cette modification" onPress={()=>Alert.alert('Restaurer la version précédente ?', 'Une nouvelle révision sera créée. Une modification plus récente ne sera pas écrasée.',[{text:'Garder',style:'cancel'},{text:'Restaurer',onPress:restore}])}/>:null}
  {selected.restoredBy||notice?<Text style={ui.note}>{notice||'Annulation déjà enregistrée.'}</Text>:null}{error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
 </>;
 return <><Intro title={group.author} kicker={group.company+' / '+group.band} caption={kindText[group.kind]+' · '+group.days.length+' jour(s) concerné(s)'}/>
  <Calendar month={month} increment={i=>M(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-1+i,1)).toISOString().slice(0,7))} onPick={d=>go({...route,date:d},{replace:true})} selected={day} existing={Object.fromEntries(group.days.map(x=>[x,true]))} onlyMarked markLabel="modification reçue" b={b}/>
  {day?<><Section>{dateLabel(day)}</Section>
  {rows.map(r=><Tile key={r.id} tint={!r.seen} title={rowTitle(r)} detail={entrySummary(r.kind,r.payload)+(r.updatedAt?' · '+new Date(r.updatedAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'')} onPress={()=>openDetail(group,r)}/>)}
</>:<Text style={ui.muted}>Choisissez un jour signalé pour voir ses modifications.</Text>}
 </>;
}
