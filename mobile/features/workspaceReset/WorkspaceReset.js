import React,{useState,useRef,useEffect} from 'react';
import {Alert,Modal,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const {CONFIRM}=require('./model.cjs');
const {mutationOf}=require('../cloudBackup/model.cjs');
const token=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,11);
export default function WorkspaceReset({state,commit,go,reset}){
 const [typed,setTyped]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const latest=useRef(state),live=useRef(true),running=useRef(false);
 latest.current=state;
 const [,refresh]=useState(0);
 useEffect(()=>{live.current=true;const off=cloudServices?.auth.subscribe(()=>refresh(v=>v+1));return ()=>{live.current=false;off?.();};},[]);
 const user=cloudServices?.auth.getCurrentUser(),uid=user?.uid;
 const bound=state.cloudResetPending?.uid??state.cloudBackupMeta?.uid;
 const allowed=!!user?.emailVerified&&(!bound||bound===uid);
 async function execute(expectedUid,expectedMutation,expectedEpoch){
  if(!live.current||running.current)return;
  if(mutationOf(latest.current)!==expectedMutation||cloudServices.auth.getSessionVersion?.()!==expectedEpoch){setError('Les données ou le compte ont changé. Confirmez à nouveau.');return;}
  running.current=true;setBusy(true);setError('');
  try{
   const id=token();
   await cloudServices.sync.resetWorkspace({getState:()=>latest.current,commit,expectedUid,confirmation:typed,operationId:id,newProfileId:'local-'+id,expectedMutation});
   if(live.current){setTyped('');Alert.alert('Réinitialisation terminée','Données métier effacées ici et remplacées sur Firebase par un espace vide vérifié. Votre compte est conservé.');reset();}
  }catch(e){if(live.current)setError(e?.message??'Réinitialisation non confirmée. Réessayez.');}
  finally{running.current=false;if(live.current)setBusy(false);}
 }
 return <>
  <Intro title="Réinitialiser mes données" caption="Cette action efface définitivement les données métier locales et la copie Firebase de votre compte."/>
  <Text style={ui.note}>Entreprises, fermes, bandes, corbeille, rapports, ventes, produits, formules, stocks et historique seront retirés. Les fiches publiques déjà publiées avec ce compte seront également retirées. Les demandes d’intégration échangées restent dans l’historique privé de leurs deux participants. Le compte et le nom du profil sont conservés. Les PDF et exports déjà enregistrés hors de FramManager ne sont pas supprimés.</Text>
  {!!state.cloudResetPending&&<Text style={ui.error}>Réinitialisation précédente non terminée. La sauvegarde automatique est désactivée ; relancez pour repartir sur un espace vide vérifié.</Text>}
  <Text style={ui.muted}>Compte Firebase : {user?.email??'Non connecté'}</Text>
  {!allowed?<><Text style={ui.note}>{bound&&uid&&bound!==uid?'Reconnectez-vous au compte associé à cet espace.':'Une adresse Firebase vérifiée et Internet sont nécessaires pour effacer également la sauvegarde en ligne.'}</Text>
    <Action mode="outline" label="Connexion Firebase" onPress={()=>go({name:'cloud-account'})}/></>:<>
   <Action mode="outline" label="Exporter une copie avant effacement" disabled={busy} onPress={()=>go({name:'portable-backup'})}/>
   <Field label="Recopiez EFFACER" value={typed} onChangeText={v=>{setTyped(v);setError('');}} maxLength={7}/>
   <Action mode="danger" label="Effacer ici et sur Firebase" disabled={busy||typed!==CONFIRM} onPress={()=>{
    const revision=mutationOf(latest.current),epoch=cloudServices.auth.getSessionVersion?.();
    Alert.alert('Effacement définitif ?', 'L’espace de '+user.email+' sera vidé sur ce téléphone et Firebase. Utilisez uniquement si vous voulez vraiment supprimer ces données.',[
     {text:'Annuler',style:'cancel'},{text:'Effacer définitivement',style:'destructive',onPress:()=>execute(uid,revision,epoch)}
    ]);
   }}/>
  </>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
  <Modal visible={busy} transparent onRequestClose={()=>{}}>
    <View style={{flex:1,backgroundColor:'#0008',alignItems:'center',justifyContent:'center',padding:24}}>
     <View style={ui.box}><Text accessibilityLiveRegion="polite" style={ui.tileTitle}>Effacement et vérification Firebase…</Text><Text style={ui.note}>Ne fermez pas l’application. Les données locales ne sont vidées qu’après la confirmation distante.</Text></View>
    </View>
  </Modal>
 </>;
}
