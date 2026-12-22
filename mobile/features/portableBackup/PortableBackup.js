import React,{useState,useRef,useEffect} from 'react';
import {Alert,Platform,View} from 'react-native';
import {StorageAccessFramework as saf,getInfoAsync} from 'expo-file-system/legacy';
import {Text} from '../layout/AppText';
import {Action,Intro,Tile,ui} from '../access/chrome';
const model=require('./model.cjs'),files=require('./files.cjs');
const {pristine}=require('../cloudBackup/model.cjs');
export default function PortableBackup({state,commit}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [rows,setRows]=useState([]),[preview,setPreview]=useState(null);
 const lock=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const update=fn=>{if(live.current)fn();};
 const run=async fn=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){update(()=>setError(e.message));}
  finally{lock.current=false;update(()=>setBusy(false));}
 };
 const doExport=()=>run(async()=>{
  // Serialize against SQLite's commit queue, never export a stale UI snapshot.
  const current=await commit(x=>x),backup=model.exportFile(current);
  if(await files.savePortable(saf,backup))update(()=>setNotice('Fichier JSON enregistré et relu. Conservez-le dans un endroit privé.'));
 });
 const exportConfirm=()=>Alert.alert('Exporter vos données métier ?', 'Le fichier JSON est lisible sans mot de passe : sauvegardez-le dans un dossier privé. Les comptes Firebase, membres invités, codes d’invitation, demandes, chats, pièces jointes et photos sont exclus. Les données métier de vos entreprises restent incluses. Aucun envoi automatique.',[{text:'Annuler',style:'cancel'},{text:'Choisir un dossier',onPress:doExport}]);
 const pick=()=>run(async()=>{setPreview(null);const found=await files.listPortable(saf);update(()=>{setRows(found);if(!found.length)setNotice('Aucun fichier JSON trouvé dans le dossier choisi.');});});
 const inspect=uri=>run(async()=>{setPreview(null);const found=await files.readPortable(saf,getInfoAsync,uri);update(()=>setPreview(found));});
 const confirmImport=()=>{
  const selected=preview;if(!selected)return;
  Alert.alert('Récupérer cette sauvegarde ?', 'Les données sélectionnées seront récupérées uniquement si cet appareil est toujours vide. Utilisez exclusivement un fichier que vous avez vous-même exporté. Aucun compte Firebase ou accès à une entreprise en ligne n’est restauré.',[
   {text:'Annuler',style:'cancel'}, {text:'Récupérer',onPress:()=>run(async()=>{
    await commit(current=>{if(!live.current)throw Error('Écran fermé. Import annulé.');return model.restore(current,selected.raw);});
    update(()=>{setPreview(null);setRows([]);setNotice('Données récupérées. Retrouvez vos entreprises dans Accueil. Elles ne sont pas encore sauvegardées dans Firebase.');});
   })}
  ]);
 };
 const android=Platform.OS==='android';
 return <>
  <Intro title="Export et import des données" caption="Sauvegarde métier portable (JSON FramManager v1), utilisable hors ligne."/>
  {!android?<Text style={ui.muted}>L’export dans un dossier et la récupération sont disponibles sur Android.</Text>:<>
   <Action label="Exporter mes données" disabled={busy||!state.localProfile||!state.session} onPress={exportConfirm}/>
   <Text style={ui.muted}>Conservez votre fichier hors de l’appareil. Photos, PDF, messagerie, comptes et autorisations ne sont pas inclus. Le fichier ne doit être partagé qu’avec des personnes de confiance.</Text>
   <Action mode="outline" label="Importer sur un appareil vide" disabled={busy||!pristine(state)} onPress={pick}/>
   {!pristine(state)&&<Text style={ui.muted}>L’import ne remplace jamais un espace existant. Utilisez un appareil sans espace local.</Text>}
   {pristine(state)&&rows.map(row=><Tile key={row.uri} title={row.name} detail="Vérifier et prévisualiser" onPress={busy?undefined:()=>inspect(row.uri)}/>)}
   {pristine(state)&&preview&&<View style={ui.box}>
    <Text style={ui.tileTitle}>{preview.state.localProfile.name}</Text>
    <Text style={ui.muted}>{new Date(preview.createdAt).toLocaleString('fr-FR')}</Text>
    <Text>{preview.summary.organisations} entreprise(s) · {preview.summary.fermes} ferme(s) · {preview.summary.bandes} bande(s) · {preview.summary.magasins} magasin(s)</Text>
    <Text style={ui.muted}>Non inclus : {preview.omission.membres} autres membre(s), {preview.omission.messages} message(s), {preview.omission.invitations} invitation(s), {preview.omission.demandes} demande(s), {preview.omission.liaisons} liaison(s) externe(s), {preview.omission.fichiers} référence(s) de fichier.</Text>
    <Action label="Confirmer la récupération" disabled={busy} onPress={confirmImport}/>
    <Action mode="quiet" label="Annuler" onPress={()=>setPreview(null)}/>
   </View>}
  </>}
  {!!notice&&<Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </>;
}
