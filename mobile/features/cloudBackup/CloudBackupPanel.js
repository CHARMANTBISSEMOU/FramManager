import React,{useEffect,useRef,useState} from 'react';
import {Alert,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Section,Tile,Toggle,colors,ui} from '../access/chrome';
const {backupMeta,mutationOf,pristine,restoreOnEmpty}=require('./model.cjs');

export default function CloudBackupPanel({auth,backup,sync,state,commit,onSignOut}){
 const user=auth.getCurrentUser();
 const [remote,setRemote]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useState(''),[available,setAvailable]=useState(false);
 const lock=useRef(false),live=useRef(true),latest=useRef(state);
 latest.current=state;
 useEffect(()=>{
  live.current=true;
  return ()=>{live.current=false;};
 },[]);
 const update=(f)=>{if(live.current)f();};
 async function run(task){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await task();}
  catch(e){update(()=>setError(e.message));}
  finally{lock.current=false;update(()=>setBusy(false));}
 }
 if(!user)return null;
 const setStatus=value=>update(()=>{setRemote(value);setAvailable(true);});
 const status=()=>run(async()=>setStatus(await backup.status()));
 const save=()=>{
  if(!live.current)return;
  return run(async()=>{
   const written=await sync.flush({getState:()=>latest.current,commit,expectedUid:user.uid});
   setStatus(written);update(()=>setNotice('Sauvegarde en ligne vérifiée.'));
  });
 };
 const restore=()=>run(async()=>{
  const copy=await backup.read();
  if(!copy)throw Error('Ce compte n’a pas encore de sauvegarde.');
  await new Promise((resolve,reject)=>{
   if(!live.current){resolve();return;}
   Alert.alert('Récupérer les données ?', 'Les entreprises et les bandes de cette sauvegarde seront récupérées dans cet espace local vide. Les photos et les pièces jointes enregistrées sur l’ancien appareil ne sont pas incluses.',[
    {text:'Annuler',style:'cancel',onPress:resolve},
    {text:'Récupérer',onPress:()=>{
     if(auth.getCurrentUser()?.uid!==copy.meta.uid){reject(Error('Le compte a changé. Reconnectez-vous.'));return;}
     commit(current=>{
      if(!live.current||auth.getCurrentUser()?.uid!==copy.meta.uid)throw Error('Le compte ou l’écran a changé. Relancez la récupération.');
      return restoreOnEmpty(current,copy.state,copy.meta);
     }).then(()=>{
      setStatus(copy.meta);update(()=>setNotice('Données récupérées. Retrouvez vos entreprises dans Accueil.'));resolve();
     },reject);
    }},
   ],{cancelable:true,onDismiss:resolve});
  });
 });
 return <View style={{gap:10}}>
  <Section>Sauvegarde et récupération</Section>
  <Text style={ui.muted}>Compte : {user.email}</Text>
  {!user.emailVerified?<Text style={ui.note}>Confirmez votre adresse e-mail, puis reconnectez-vous avant de sauvegarder ou de récupérer vos données.</Text>:<>
   <Text style={ui.muted}>Les données métier sont sauvegardées dans ce compte. Les photos et les PDF locaux ne sont pas inclus.</Text>
   {remote?<Tile title={'Sauvegarde n° '+remote.revision} detail={new Date(remote.savedAt).toLocaleString('fr-FR')}/>:available?<Text style={ui.muted}>Aucune sauvegarde disponible.</Text>:null}
   <Action label="Vérifier ma sauvegarde" mode="outline" disabled={busy} onPress={status}/>
   {!pristine(state)&&state.localProfile&&<Action label="Sauvegarder maintenant" disabled={busy} onPress={()=>Alert.alert('Sauvegarder dans ce compte ?',user.email+' recevra une copie des données métier de cet appareil.',[
    {text:'Annuler',style:'cancel'},{text:'Sauvegarder',onPress:save},
   ])}/>}
   {backupMeta(state,user.uid)!==null&&<Toggle title="Sauvegarder mes changements automatiquement"
    detail="Quand ce compte est connecté et qu’Internet est disponible."
    value={state.cloudBackupPreference?.uid===user.uid&&state.cloudBackupPreference?.enabled===true}
    onChange={enabled=>run(()=>commit(current=>({...current,cloudBackupPreference:{uid:user.uid,enabled}})))}/>}
   {backupMeta(state,user.uid)!==null&&state.cloudBackupMeta.localMutation!==mutationOf(state)&&
    <Text accessibilityLiveRegion="polite" style={ui.muted}>Des modifications locales ne sont pas encore sauvegardées. Utilisez Sauvegarder maintenant si le retard persiste.</Text>}
   <Action label="Récupérer sur ce téléphone" mode="outline" disabled={busy||!pristine(state)} onPress={restore}/>
   {!pristine(state)&&<Text style={ui.muted}>La récupération est possible sur un appareil sans espace local, pour ne jamais écraser les données présentes.</Text>}
  </>}
  {!!busy&&<Text style={ui.muted} accessibilityLiveRegion="polite">Opération en cours…</Text>}
  {!!notice&&<Text style={[ui.note,{color:colors.green}]} accessibilityLiveRegion="polite">{notice}</Text>}
  {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
  <Action label="Déconnecter le compte Firebase" mode="quiet" disabled={busy} onPress={onSignOut}/>
  <Text style={ui.muted}>Cette déconnexion ne supprime pas votre espace local.</Text>
 </View>;
}
