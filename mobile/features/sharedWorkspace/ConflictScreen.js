import React,{useEffect,useState,useRef} from 'react';
import {Alert,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Intro,Tile,Section,Action,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const access=require('../access/model.cjs');
const {getBand,localRecord,localCanonical,noteSynced,receiveRecord}=require('./reconcile.cjs');
const {rightFor}=require('./records.cjs');
const {differences}=require('./review-diff.cjs');
const id=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
function Description({kind,record}){
 if(!record)return <Text style={ui.muted}>Aucune déclaration enregistrée.</Text>;
 const p=record.payload??record;
 if(kind==='expense')return <Tile title={p.deleted?'Dépense supprimée':p.label} detail={p.date+' · '+p.amount+' FCFA'}/>;
 if(kind==='report')return <>{[['Mortalité',p.deaths],['Poulets consommés',p.consumed],['Aliment (sacs)',p.sacks],['Chauffage',p.heating],['Observations',p.observations]].map(([k,v])=><Tile key={k} title={k} detail={v==null?'Non renseigné':String(v)}/>)}{(p.products??[]).map(x=><Tile key={x.id} title={x.name} detail={String(x.quantity)+' '+(x.unit??'')}/>)}</>;
 return <>{(p.lines??[]).map(x=><Tile key={x.id} title={x.label} detail={x.quantity+' × '+x.unitPrice+' FCFA'}/>)}</>;
}
export default function ConflictScreen({state,route,commit,back}){
 const {orgId,farmId,bandId,kind,date}=route,scope={orgId,farmId,bandId},band=getBand(state,scope),org=access.orgOf(state,orgId),uid=cloudServices?.auth.getCurrentUser()?.uid;
 const [remote,R]=useState(null),[busy,B]=useState(true),[error,E]=useState(''),[notice,N]=useState('');const lock=useRef(false);
 const owner=org?.owner===state.session&&org?.directoryOnlineUid===uid&&!!band;
 const local=band?localRecord(band,kind,date):null,draft=kind==='report'?band?.reportDrafts?.[date]:kind==='sale'?band?.saleDrafts?.[date]:null;
 async function load(){B(true);E('');try{R(await cloudServices.sharedRecords.get(scope,kind,date,uid));}catch(e){E(e.message);}finally{B(false);}}
 useEffect(()=>{if(owner)void load();},[owner,uid,orgId,farmId,bandId,kind,date]);
 if(!owner)return <Intro title="Accès non autorisé"/>;
 async function resolve(useRemote){
  if(lock.current||!remote)return;lock.current=true;B(true);E('');N('');
  try{
   const actual=await cloudServices.sharedRecords.get(scope,kind,date,uid);
   if(actual?.revision!==remote.revision)throw Error('La version distante a changé. Actualisez les deux versions.');
   const expected=localCanonical(band,kind,date);
   if(useRemote){
    await commit(s=>{
     const b=getBand(s,scope);if(!b||localCanonical(b,kind,date)!==expected)throw Error('La version locale a changé.');
     const archived=access.updateBand(s,orgId,farmId,bandId,x=>({...x,sharedConflictArchive:[...(x.sharedConflictArchive??[]),{kind,date,local:localRecord(x,kind,date)??null,draft:kind==='report'?x.reportDrafts?.[date]??null:x.saleDrafts?.[date]??null,remote,at:new Date().toISOString()}]}),rightFor(kind)+'.write');
     return receiveRecord(archived,scope,remote,{force:true});
    });
   }else{
    if(!local)throw Error('Aucune version locale enregistrée.');
    const confirmed=await cloudServices.sharedRecords.save(scope,kind,date,local,id(),remote.revision,uid);
    await commit(s=>{
     const b=getBand(s,scope);if(!b||localCanonical(b,kind,date)!==expected)throw Error('La version locale a changé ; comparez à nouveau.');
     const archived=access.updateBand(s,orgId,farmId,bandId,x=>({...x,sharedConflictArchive:[...(x.sharedConflictArchive??[]),{kind,date,local,remote,at:new Date().toISOString()}]}),rightFor(kind)+'.write');
     return noteSynced(archived,scope,confirmed);
    });
   }
   N('Écart résolu. Les deux versions sont conservées dans l’historique de résolution.');
  }catch(e){E(e.message);}finally{lock.current=false;B(false);}
 }
 return <><Intro title="Comparer les saisies" kicker={band.name} caption={kind==='expense'?(local?.date??remote?.payload?.date??'Dépense'):date}/><Section>Version sur ce téléphone</Section><Description kind={kind} record={local}/>
 {draft?<Text style={ui.note}>Un brouillon local existe. Il sera conservé dans l’historique si vous appliquez la version distante.</Text>:null}
 <Section>Version reçue</Section>{remote?<Description kind={kind} record={remote}/>:<Text style={ui.muted}>Version distante non chargée.</Text>}
 {remote?<><Section>Champs modifiés</Section>{differences(kind,local,remote.payload).map((x,i)=><Tile key={i} title={x.label} detail={'Ici : '+x.before+' → Firebase : '+x.after}/>)}</>:null}
 {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}{notice?<Text style={ui.note}>{notice}</Text>:null}
 {notice?<Action label="Retour" onPress={back}/>:remote?<><Action disabled={busy} label="Appliquer la version distante" onPress={()=>Alert.alert('Appliquer la déclaration reçue ?', 'La version locale sera conservée dans l’historique.',[{text:'Annuler',style:'cancel'},{text:'Appliquer',onPress:()=>resolve(true)}])}/><Action mode="outline" disabled={busy||!local||!!draft} label="Conserver et transmettre ma version" onPress={()=>Alert.alert('Transmettre la version locale ?', 'La version distante sera conservée dans l’historique.',[{text:'Annuler',style:'cancel'},{text:'Confirmer',onPress:()=>resolve(false)}])}/></>:null}
 <Action mode="quiet" disabled={busy} label="Actualiser les versions" onPress={load}/>
 </>;
}
