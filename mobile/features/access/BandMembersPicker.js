import React from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Tile,Toggle,ui} from './chrome';
const {localCandidates,eligibleRemote,MAX_REMOTE}=require('./band-members.cjs');

export default function BandMembersPicker({org,farm,band,session,user,directoryAlerts,open,setOpen,localIds,setLocalIds,remoteIds,setRemoteIds,busy}){
 const local=localCandidates(org,session,farm,band?.id);
 const online=!!(user?.emailVerified&&org.directoryOnlineUid===user.uid&&directoryAlerts.uid===user.uid&&!directoryAlerts.error);
 const remote=online?directoryAlerts.received.filter(r=>eligibleRemote(r,org.id,farm.id)&&(!band||!r.grant.farms[farm.id].bands[band.id]||remoteIds.includes(r.id))):[];
 const unavailable=remoteIds.filter(id=>!remote.some(r=>r.id===id));
 const selected=localIds.length+remoteIds.length;
 const toggle=(set,id,v)=>set(old=>v?[...new Set([...old,id])]:old.filter(x=>x!==id));
 return <>
  <Tile title="Membres autorisés à cette bande" detail={selected?selected+' membre(s) sélectionné(s)':'Facultatif • aucun nouvel accès sélectionné'} onPress={()=>!busy&&setOpen(v=>!v)}/>
  {open?<View style={ui.box} pointerEvents={busy?'none':'auto'}>
   <Text style={ui.note}>Les droits individuels restent inchangés. Seuls les membres ayant déjà accès à cette ferme et aux activités de bande peuvent être ajoutés à distance. Les autres accès sont à définir dans les droits du membre.</Text>
   {local.map(m=><Toggle key={'local-'+m.id} title={m.name} detail={(org.roles.find(r=>r.id===m.role)?.label??'Collaborateur')+' · membre local'} value={localIds.includes(m.id)} onChange={v=>toggle(setLocalIds,m.id,v)}/>)}
   {remote.map(r=><Toggle key={r.id} title={r.name} detail={r.grant.role+' · accès à distance'+(band&&r.grant.farms[farm.id].bands[band.id]?' déjà confirmé':'')} value={remoteIds.includes(r.id)} onChange={v=>{if(!v||remoteIds.length<MAX_REMOTE)toggle(setRemoteIds,r.id,v);}}/>)}
   {unavailable.length>0?<Text accessibilityRole="alert" style={ui.error}>{unavailable.length} sélection(s) distante(s) à vérifier. Réactualisez vos droits ou retirez explicitement la sélection ci-dessous.</Text>:null}
   {unavailable.map(id=><Toggle key={id} title="Sélection distante à vérifier" detail="Désactivez uniquement si vous ne souhaitez plus attribuer cet accès." value={true} onChange={v=>{if(!v)toggle(setRemoteIds,id,false);}}/>)}
   {!local.length&&!remote.length&&!unavailable.length?<Text style={ui.muted}>Aucun membre éligible à ajouter pour cette ferme.</Text>:null}
   {org.directoryOnlineUid&&!online?<Text style={ui.note}>La liste des membres distants n’est pas encore disponible. Vous pouvez créer la bande puis revenir à « Membres autorisés » une fois la connexion rétablie.</Text>:null}
   {remoteIds.length>=MAX_REMOTE?<Text style={ui.muted}>20 accès distants maximum par opération. Ajoutez les autres après la création.</Text>:null}
  </View>:null}
 </>;
}
