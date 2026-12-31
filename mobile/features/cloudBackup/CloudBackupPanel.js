import React,{useEffect,useRef,useState} from 'react';
import {Alert,Platform,View} from 'react-native';
import {StorageAccessFramework as saf,getInfoAsync} from 'expo-file-system/legacy';
import {Text} from '../layout/AppText';
import {cloudServices} from './services';
import {Action,Section,Tile,Toggle,colors,ui} from '../access/chrome';
const {backupMeta,mutationOf,pristine,restoreOnEmpty}=require('./model.cjs');
const {savePortable,listPortable}=require('../portableBackup/files.cjs');
const archiveModel=require('./conflict.cjs');
const {groups}=require('../sharedWorkspace/audit.cjs');

export default function CloudBackupPanel({auth,backup,sync,state,commit,onSignOut,go}){
 const user=auth.getCurrentUser();
 const [remote,setRemote]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useState(''),[available,setAvailable]=useState(false);
 const [comparison,setComparison]=useState(null),[showMore,setShowMore]=useState(false);
 const [archiveRows,setArchiveRows]=useState([]);
 const delivery=cloudServices?.diagnosticDelivery;
 const activity=cloudServices?.activityReporting;
 const [usage,U]=useState(()=>activity?.snapshot());
 useEffect(()=>activity?.subscribe(()=>U(activity.snapshot())),[activity]);
 const [diagnosticState,setDiagnosticState]=useState(()=>delivery?.snapshot());
 useEffect(()=>delivery?.subscribe(()=>setDiagnosticState(delivery.snapshot())),[delivery]);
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
 const inspect=async()=>{
  const result=await sync.inspect({getState:()=>latest.current,expectedUid:user.uid});
  setStatus(result?.copy.meta??null);update(()=>{setComparison(result);setShowMore(false);});
  return result;
 };
 const status=()=>run(async()=>{
  update(()=>setComparison(null));setStatus(null);
  if(pristine(latest.current)||!latest.current.localProfile){setStatus(await backup.status());return;}
  const checked=await sync.verify({getState:()=>latest.current,commit,expectedUid:user.uid,reconcile:true});
  if(checked.matched){
   setStatus(checked.meta);update(()=>setNotice('Copie Firebase complète et identique aux données métier de cet appareil.'));
  }else{
   if(checked.reason==='local-changed'){update(()=>setNotice('De nouvelles saisies ont été faites pendant la vérification. Sauvegardez-les.'));return;}
   const result=await inspect();
   if(!result){update(()=>setNotice('Aucune copie en ligne. Vous pouvez lancer une sauvegarde.'));return;}
   if(result.knownRevision)update(()=>setNotice('Des écarts sont présents. Vous pouvez sauvegarder vos changements depuis ce téléphone.'));
   else update(()=>setNotice('La copie en ligne a une autre révision. Comparez les écarts avant de choisir.'));
  }
 });
 const save=()=>{
  if(!live.current)return;
  return run(async()=>{
   setRemote(null);setAvailable(false);
   const started=mutationOf(latest.current);
   try{
    const written=await sync.flush({getState:()=>latest.current,commit,expectedUid:user.uid});
    setStatus(written);update(()=>{setComparison(null);setNotice(mutationOf(latest.current)===started?'Sauvegarde complète, relue et vérifiée sur Firebase.':'Copie précédente vérifiée sur Firebase ; des modifications plus récentes peuvent rester à sauvegarder.');});
   }catch(e){
    if(e?.code!=='conflict')throw e;
    const result=await inspect();
    if(!result)throw e;
    update(()=>setNotice('La copie en ligne a une autre révision. Les différences sont affichées ci-dessous.'));
   }
  });
 };
 const replace=()=>Alert.alert('Conserver les données de ce téléphone ?', 'La copie Firebase actuelle sera d’abord enregistrée dans un fichier JSON privé que vous choisirez. Dans ce compte, seule la copie de ce téléphone deviendra la sauvegarde active. Aucune fusion automatique.',[
  {text:'Annuler',style:'cancel'},
  {text:'Conserver ce téléphone',onPress:()=>run(async()=>{
   const receipt=await sync.replaceAfterArchive({getState:()=>latest.current,commit,expectedUid:user.uid,inspection:comparison,saveArchive:file=>savePortable(saf,file)});
   if(!receipt){update(()=>setNotice('Annulé : la sauvegarde Firebase n’a pas été remplacée.'));return;}
   setStatus(receipt);update(()=>{setComparison(null);setNotice('Sauvegarde vérifiée sur Firebase. La copie précédente est conservée dans le fichier JSON choisi.');});
  })}
 ]);
 const chooseArchive=()=>run(async()=>{
  const rows=(await listPortable(saf)).filter(row=>row.name.startsWith('FramManager-copie-Firebase-'));
  update(()=>{setArchiveRows(rows);if(!rows.length)setNotice('Aucune archive de secours Firebase trouvée dans ce dossier.');});
 });
 const readArchive=uri=>run(async()=>{
  const info=await getInfoAsync(uri);
  if(!info?.exists||info.isDirectory||!Number.isSafeInteger(info.size)||info.size<1||info.size>12*1024*1024)throw Error('Archive inaccessible.');
  const raw=await saf.readAsStringAsync(uri),preview=archiveModel.readArchive(raw,user.uid);
  if(!live.current)return;
  Alert.alert('Récupérer la copie précédente ?', 'Archive n° '+preview.revision+' du '+new Date(preview.savedAt).toLocaleString('fr-FR')+'. Utilisez uniquement une archive que vous avez créée. Uniquement sur cet appareil vide. La sauvegarde en ligne ne sera pas modifiée.',[
   {text:'Annuler',style:'cancel'},
   {text:'Récupérer',onPress:()=>run(async()=>{
    if(!live.current||auth.getCurrentUser()?.uid!==user.uid)throw Error('Le compte ou l’écran a changé.');
    await commit(current=>{if(!live.current||auth.getCurrentUser()?.uid!==user.uid)throw Error('Le compte ou l’écran a changé.');return archiveModel.recoverArchive(current,raw,user.uid);});
    update(()=>{setArchiveRows([]);setNotice('Archive récupérée localement. Elle n’est pas encore synchronisée avec Firebase.');});
   })}
  ]);
 });
 const restore=()=>run(async()=>{
  const copy=await backup.read(user.uid);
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
 const pendingReviews=groups(state).reduce((n,g)=>n+g.pendingCount,0);
 return <View style={{gap:10}}>
  <Section>Sauvegarde et récupération</Section>
  <Text style={ui.muted}>Compte : {user.email}</Text>
  {state.cloudResetPending?<Text style={ui.note}>Une réinitialisation a été interrompue. Terminez-la dans Paramètres avant de sauvegarder ou récupérer des données.</Text>:null}
   {!user.emailVerified?<Text style={ui.note}>Confirmez votre adresse e-mail, puis utilisez « Vérifier mon adresse » pour accéder à la sauvegarde.</Text>:<>
   <Text style={ui.muted}>Les données métier sont sauvegardées dans ce compte. Les photos et les PDF locaux ne sont pas inclus.</Text>
   {pendingReviews>0&&go?<Tile tint title={pendingReviews+' modification(s) à valider'} detail="Les modifications proposées n’ont pas remplacé les saisies officielles. Consultez les écarts avant décision." onPress={()=>go({name:'owner-audit'})}/>:null}
   {remote?<Tile title={'Sauvegarde n° '+remote.revision} detail={new Date(remote.savedAt).toLocaleString('fr-FR')}/>:available?<Text style={ui.muted}>Aucune sauvegarde disponible.</Text>:null}
   <Action label="Vérifier ma sauvegarde" mode="outline" disabled={busy||!!state.cloudResetPending} onPress={status}/>
   {!pristine(state)&&state.localProfile&&!comparison&&<Action label="Sauvegarder maintenant" disabled={busy||!!state.cloudResetPending} onPress={()=>Alert.alert('Sauvegarder dans ce compte ?',user.email+' recevra une copie des données métier de cet appareil.',[
    {text:'Annuler',style:'cancel'},{text:'Sauvegarder',onPress:save},
   ])}/>}
   {!state.cloudResetPending&&backupMeta(state,user.uid)!==null&&<Toggle title="Sauvegarder mes changements automatiquement"
    detail="Quand ce compte est connecté et qu’Internet est disponible."
    value={state.cloudBackupPreference?.uid===user.uid&&state.cloudBackupPreference?.enabled===true}
    onChange={enabled=>run(()=>commit(current=>({...current,cloudBackupPreference:{uid:user.uid,enabled}})))}/>}
   {delivery&&diagnosticState&&<>
    <Section>Assistance technique</Section>
    <Toggle title="Envoyer les échecs de sauvegarde au support"
     detail="Facultatif et révocable. Un code technique et son heure sont transmis au support autorisé, sans contenu de sauvegarde. Votre accord est conservé pour ce compte. Les échecs d’envoi sont retentés durant la session."
     value={diagnosticState.enabled} onChange={enabled=>run(()=>delivery.setEnabled(enabled))}/>
    {diagnosticState.pending>0&&<Text style={ui.muted}>{diagnosticState.pending} diagnostic(s) en attente. Vos données restent locales.</Text>}
   </>}
   {activity&&usage&&<>
    <Toggle title="Partager mon profil et mes indicateurs d’utilisation"
     detail="Facultatif. Le super-administrateur voit votre nom et adresse vérifiée, date d’activité et compteurs des entreprises que vous possédez, fermes et bandes. Aucun chiffre de vente, rapport ou contenu de sauvegarde."
     value={usage.enabled} onChange={enabled=>run(()=>activity.setEnabled(enabled,latest.current))}/>
   </>}
   {backupMeta(state,user.uid)!==null&&state.cloudBackupMeta.localMutation!==mutationOf(state)&&
    <Text accessibilityLiveRegion="polite" style={ui.muted}>Des modifications locales ne sont pas encore sauvegardées. Utilisez Sauvegarder maintenant si le retard persiste.</Text>}
   {comparison&&<View style={ui.box}>
    <Text style={ui.tileTitle}>Écarts avec la sauvegarde n° {comparison.copy.meta.revision}</Text>
    <Text style={ui.muted}>{new Date(comparison.copy.meta.savedAt).toLocaleString('fr-FR')} · {comparison.summary.local} seulement ici · {comparison.summary.online} seulement en ligne · {comparison.summary.changed} différent(s)</Text>
    {comparison.same&&<Text style={ui.muted}>Données identiques, seul le repère de synchronisation diffère.</Text>}
    {comparison.rows.slice(0,showMore?comparison.rows.length:8).map((row,index)=><Text key={index} style={ui.muted}>{row.kind==='local'?'+' : row.kind==='online'?'En ligne uniquement :':'Modifié :'} {row.label}{row.details?' · '+row.details:''}</Text>)}
    {comparison.rows.length>8&&<Action compact mode="quiet" label={showMore?'Réduire les détails':'Afficher tous les écarts ('+comparison.rows.length+')'} onPress={()=>setShowMore(old=>!old)}/>}
    {comparison.knownRevision?<Action label="Sauvegarder les changements" disabled={busy} onPress={save}/>:
     <><Text style={ui.muted}>Une copie différente existe. Conservez d’abord son fichier JSON complet dans un dossier privé si vous souhaitez la remplacer. Ce fichier est une archive de secours Firebase, pas un export métier ordinaire.</Text>
      {Platform.OS==='android'&&<Action label="Sauvegarder cet appareil" disabled={busy||mutationOf(state)!==comparison.localMutation} onPress={replace}/>}</>}
    <Action mode="outline" label="Conserver la sauvegarde Firebase" disabled={busy} onPress={()=>{setComparison(null);setNotice('La sauvegarde en ligne et les données de ce téléphone restent inchangées.');}}/>
    {mutationOf(state)!==comparison.localMutation&&<Text style={ui.muted}>Les données ont changé. Vérifiez à nouveau la sauvegarde.</Text>}
   </View>}
   <Action label="Récupérer sur ce téléphone" mode="outline" disabled={busy||!pristine(state)} onPress={restore}/>
   {pristine(state)&&Platform.OS==='android'&&<>
    <Action mode="outline" label="Récupérer une archive Firebase" disabled={busy} onPress={chooseArchive}/>
    {archiveRows.map(row=><Tile key={row.uri} title={row.name} detail="Archive précédente" onPress={()=>readArchive(row.uri)}/>)}
   </>}
   {!pristine(state)&&<Text style={ui.muted}>La récupération est possible sur un appareil sans espace local, pour ne jamais écraser les données présentes.</Text>}
  </>}
  {!!busy&&<Text style={ui.muted} accessibilityLiveRegion="polite">Opération en cours…</Text>}
  {!!notice&&<Text style={[ui.note,{color:colors.green}]} accessibilityLiveRegion="polite">{notice}</Text>}
  {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
  <Action label="Déconnecter le compte Firebase" mode="quiet" disabled={busy} onPress={onSignOut}/>
  <Text style={ui.muted}>Cette déconnexion ne supprime pas votre espace local.</Text>
 </View>;
}
