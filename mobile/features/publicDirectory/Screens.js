import React,{useEffect,useRef,useState} from 'react';
import {AppState,Alert,View,Image} from 'react-native';
import {File} from 'expo-file-system';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Tile,Toggle,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const access=require('../access/model.cjs');
const {project,mergeDirectory}=require('./model.cjs');
const {makePublicThumbnail,MAX_INPUT_BYTES}=require('./photo.cjs');
const imageUri=b64=>b64?'data:image/jpeg;base64,'+b64:null;
const publicImage=uri=><Image accessibilityLabel="Photo publique de l’entreprise" source={{uri}} style={{width:112,height:112,borderRadius:18,marginBottom:12}}/>;

export function DirectoryList({state,go,home,avatar,memberIds=[]}){
 const [cards,setCards]=useState([]),[next,setNext]=useState(null),[busy,B]=useState(false),[error,E]=useState(''),[loaded,L]=useState(false);
 const seq=useRef(0),mounted=useRef(true),lock=useRef(false);
 async function load(more=false){
  if(lock.current)return;
  const request=++seq.current;lock.current=true;B(true);E('');
  try{
   if(!cloudServices?.publicDirectory)throw Error('Annuaire en ligne non configuré.');
   const result=await cloudServices.publicDirectory.list(more?next:null,home?7:undefined);
   if(mounted.current&&seq.current===request){setCards(old=>more?[...new Map([...old,...result.cards].map(x=>[x.id,x])).values()]:result.cards);setNext(result.next);L(true);}
  }catch(e){if(mounted.current&&seq.current===request){E(e.message);if(!more){setCards([]);setNext(null);L(false);}}}
  finally{lock.current=false;if(mounted.current&&seq.current===request)B(false);}
 }
 useEffect(()=>{mounted.current=true;void load();const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});const timer=home?setInterval(()=>{if(AppState.currentState==='active')void load();},30000):null;return()=>{mounted.current=false;seq.current++;sub.remove();if(timer)clearInterval(timer);};},[home]);
 const merged=mergeDirectory(access.directory(state),cards);
 const visible=home?merged.slice(0,6):merged;
 return <>
  {busy&&!loaded?<Text style={ui.muted}>Chargement de l’annuaire en ligne…</Text>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {loaded&&!merged.length?<Text style={ui.muted}>Aucune entreprise n’a encore publié sa fiche en ligne.</Text>:null}
  {visible.map(x=>{
   const local=access.orgOf(state,x.id);
   const canOpen=!!access.memberOf(local,state.session)||memberIds.includes(x.id);
   return <Tile key={x.id} title={x.name} icon={x.photo?undefined:'♙'} onPress={()=>go(x.online?{name:'public-remote',orgId:x.id}:{name:'public',orgId:x.id})}>
    {x.photo&&avatar(x.photo)}<View style={ui.row}><Text style={ui.badge}>{canOpen?'Membre':'Non membre'}</Text><Text style={ui.muted}>{x.online?'Fiche publique en ligne':'Fiche locale uniquement'}</Text></View>
   </Tile>;
  })}
  {home&&(merged.length>6||next)?<Action compact mode="outline" label="Voir tout l’annuaire" onPress={()=>go({name:'directory'})}/>:null}
  {!home&&next?<Action compact mode="outline" label="Afficher les entreprises suivantes" disabled={busy} onPress={()=>load(true)}/>:null}
  <Action compact mode="quiet" label="Actualiser l’annuaire" disabled={busy} onPress={()=>load()}/>
 </>;
}
export function RemotePublicCard({id,state,go,remoteMember=false}){
 const [card,C]=useState(null),[error,E]=useState(''),[busy,B]=useState(true);
 useEffect(()=>{let active=true;const load=async()=>{B(true);E('');try{const row=await cloudServices.publicDirectory.get(id);if(active){C(row);if(!row)E('Cette fiche n’est plus publiée.');}}catch(e){if(active){C(null);E(e.message);}}finally{if(active)B(false);}};void load();const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});return()=>{active=false;sub.remove();};},[id]);
 if(!card)return <Intro title={busy?'Chargement…':'Fiche indisponible'} caption={error}/>;
 return <><Intro kicker="Fiche publique en ligne" title={card.name} caption={card.description}/>{card.photoB64?publicImage(imageUri(card.photoB64)):null}<Text style={ui.muted}>Sur FramManager depuis {card.registered}</Text><Text style={ui.note}>Cette fiche est déclarée par son propriétaire. Les données des fermes et les finances restent privées.</Text>{access.memberOf(access.orgOf(state,id),state.session)?<Action label="Ouvrir mon entreprise" onPress={()=>go({name:'company',orgId:id})}/> :remoteMember?<Action label="Ouvrir mon entreprise" onPress={()=>go({name:'shared-company',orgId:id})}/>:<Action label="Envoyer une demande d’intégration" onPress={()=>go({name:'directory-join-request',orgId:id})}/>}<Action mode="quiet" label="Mes demandes envoyées" onPress={()=>go({name:'directory-join-mine'})}/></>;
}
export function DirectoryPublish({state,orgId,commit,go}){
 const org=access.orgOf(state,orgId),[desc,D]=useState(org?.description??''),[busy,B]=useState(false),[error,E]=useState(''),[info,I]=useState(''),[remote,R]=useState(null),[checked,K]=useState(false),[includePhoto,P]=useState(org?.directoryPhotoVisibility??!!org?.photo),[,rerender]=useState(0);
 const mounted=useRef(true),latest=useRef(state),lock=useRef(false);latest.current=state;
 const user=cloudServices?.auth.getCurrentUser(),uid=user?.uid;
 const owner=org?.owner===state.session&&!!access.memberOf(org,state.session);
 async function refresh(expected=uid){if(!expected||!cloudServices?.publicDirectory||!owner)return;K(false);R(null);try{const r=await cloudServices.publicDirectory.ownerStatus(orgId,expected);if(mounted.current&&cloudServices.auth.getCurrentUser()?.uid===expected){R(r.card);if(r.card?.photoB64&&typeof org?.directoryPhotoVisibility!=='boolean')P(true);K(true);}}catch(e){if(mounted.current)E(e.message);}}
 useEffect(()=>{mounted.current=true;const stop=cloudServices?.auth.subscribe(()=>rerender(n=>n+1));return()=>{mounted.current=false;stop?.();};},[]);
 useEffect(()=>{if(user?.emailVerified){E('');void refresh(uid);}else{R(null);K(false);}},[uid,user?.emailVerified]);
 async function save(publish,expectedUid){
  if(lock.current)return;lock.current=true;B(true);E('');I('');
  try{
   const s=latest.current,account=cloudServices.auth.getCurrentUser(),card=project(s,orgId,account,desc);
   if(account.uid!==expectedUid)throw Error('Le compte a changé.');
   if(publish){
    if(includePhoto){
     const photo=access.orgOf(s,orgId)?.photo;
     if(photo&&/^file:\/\//i.test(photo)){
      const file=new File(photo);
      if(!file.exists||!file.size||file.size>MAX_INPUT_BYTES)throw Error('Photo introuvable ou trop volumineuse. Choisissez une image JPEG ou PNG plus légère, ou désactivez la photo.');
      card.photoB64=makePublicThumbnail(new Uint8Array(await file.arrayBuffer()));
     }else if(remote?.photoB64){card.photoB64=remote.photoB64;}
     else throw Error('Ajoutez une photo de profil à l’entreprise.');
    }
    const result=await cloudServices.publicDirectory.publish(card,expectedUid);await commit(current=>{if(cloudServices.auth.getCurrentUser()?.uid!==expectedUid)throw Error('Le compte a changé.');project(current,orgId,account,desc);return access.updatePublicProfile(current,orgId,{published:true,description:desc,onlineUid:expectedUid,includePhoto});});if(mounted.current){R(result);K(true);I('Fiche publiée et vérifiée en ligne.');}}
   else{await cloudServices.publicDirectory.remove(orgId,expectedUid);await commit(current=>access.updatePublicProfile(current,orgId,{published:false,description:desc,includePhoto:false}));if(mounted.current){R(null);K(true);I('Fiche retirée de l’annuaire.');}}
  }catch(e){if(mounted.current){E(e.message);K(false);}}
  finally{lock.current=false;if(mounted.current)B(false);}
 }
 if(!owner)return <Intro title="Publication non autorisée"/>;
 return <><Intro title="Fiche publique" kicker={org.name} caption="Rendez votre entreprise visible sur les autres téléphones."/>
  <Text style={ui.note}>Le nom, la description et la date d’inscription sont publics. Vous pouvez aussi publier une miniature de votre photo. Aucune identité du compte, donnée de ferme, vente ou finance n’est publiée.</Text>
  <Field label="Description publique (facultative)" value={desc} onChangeText={D} multiline maxLength={240}/>
  {(org.photo||remote?.photoB64)?<>{publicImage(org.photo||imageUri(remote?.photoB64))}<Toggle title="Inclure la photo de profil" detail="Une miniature allégée, sans métadonnées, sera visible dans l’annuaire." value={includePhoto} onChange={P}/></>:<Text style={ui.muted}>Ajoutez une photo dans les paramètres de l’entreprise pour la publier.</Text>}
  {checked?<Text style={ui.muted}>{remote?'Publiée en ligne : '+remote.name:'Non publiée en ligne.'}</Text>:<Text style={ui.muted}>Statut en ligne non confirmé.</Text>}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {info?<Text accessibilityLiveRegion="polite" style={ui.note}>{info}</Text>:null}
  {!user?.emailVerified?<Action mode="outline" label="Connecter et vérifier Firebase" onPress={()=>go({name:'cloud-account'})}/>:<>
   <Text style={ui.muted}>Compte de publication : {user.email}</Text>
   <Action disabled={busy} label={remote?'Mettre à jour la fiche en ligne':'Publier dans l’annuaire'} onPress={()=>Alert.alert('Publication publique',includePhoto?'Le nom, la description et la miniature de votre photo seront visibles sur tout téléphone, même sans compte.':'Le nom et la description seront visibles sur tout téléphone, même sans compte.',[{text:'Annuler',style:'cancel'},{text:'Publier',onPress:()=>save(true,uid)}])}/>
   <Action disabled={busy} mode="outline" label="Retirer de l’annuaire" onPress={()=>Alert.alert('Retirer la fiche ?','Vos données métier restent intactes.',[{text:'Annuler',style:'cancel'},{text:'Retirer',style:'destructive',onPress:()=>save(false,uid)}])}/>
   <Action disabled={busy} mode="quiet" label="Vérifier le statut en ligne" onPress={()=>refresh()}/>
  </>}
 </>;
}
