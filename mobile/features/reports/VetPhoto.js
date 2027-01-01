import React,{useEffect,useRef,useState} from 'react';
import {Alert,Image,View} from 'react-native';
import * as Picker from 'expo-image-picker';
import {stageVetPhoto,vetPhotoStage} from './vet-photo-files';
import {Text} from '../layout/AppText';
import {Action,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const photos=require('./vet-photo.cjs');
const nextPhotoId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)+'-vet';

// Photo bytes are loaded on demand only from this private report scope. The
// same component serves the collaborator, report editor, audit and comparison.
export function VetPhoto({scope,date,row,uid,member=false}){
 const [opened,O]=useState(false),[remote,R]=useState(null),[busy,B]=useState(false),[error,E]=useState('');
 const life=useRef(true),op=useRef(0);
 const identity=[scope?.orgId,scope?.farmId,scope?.bandId,date,row?.photoId,row?.photoPending,uid].join('/');
 useEffect(()=>{life.current=true;O(false);R(null);E('');B(false);op.current++;return()=>{life.current=false;op.current++;};},[identity]);
 if(!row?.photoId)return null;
 const local=photos.validPhotoB64(row.photoB64)?'data:image/jpeg;base64,'+row.photoB64:null;
 const value=local??(remote?.identity===identity?remote.uri:null);
 async function open(){
  if(opened){O(false);return;}
  O(true);E('');if(value)return;
  const token=++op.current;B(true);
  try{
   let uri;
   if(row.photoPending)try{uri=await vetPhotoStage.preview(scope,date,row);}catch{/* A confirmed cloud copy can still be available. */}
   if(!uri){
    const api=member?cloudServices?.memberOffline?.records:cloudServices?.sharedRecords;
    const data=await api?.getPhoto(scope,date,row.photoId,uid);
    if(!data)throw Error('Photo non disponible. Vérifiez la synchronisation.');
    uri='data:image/jpeg;base64,'+data;
   }
   if(life.current&&token===op.current)R({uri,identity});
  }catch(e){if(life.current&&token===op.current){E(e.message||'Chargement impossible.');O(false);}}
  finally{if(life.current&&token===op.current)B(false);}
 }
 return <View style={{gap:4}}>
  <Action compact mode="outline" disabled={busy} label={busy?'Chargement de la photo…':opened?'Masquer la photo':'Voir la photo du produit'} onPress={open}/>
  {opened&&value?<Image accessibilityLabel="Photo privée du produit vétérinaire" source={{uri:value}} style={{width:'100%',height:310,borderRadius:8,backgroundColor:'white'}} resizeMode="contain"/>:null}
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
 </View>;
}
export function VetPhotoPicker({scope,date,row,uid,ownerSession,member=false,onChange,onBusy,disabled=false}){
 const [busy,B]=useState(false),[error,E]=useState('');
 const lock=useRef(false),life=useRef(true);
 useEffect(()=>{life.current=true;return()=>{life.current=false;if(lock.current)onBusy?.(false);};},[]);
 async function choose(camera,crop=false){
  if(disabled||lock.current||onBusy?.(true)===false)return;lock.current=true;B(true);E('');
  try{
   if(camera){const permission=await Picker.requestCameraPermissionsAsync();if(!permission.granted)throw Error('Caméra non autorisée. Activez-la dans les réglages ou choisissez une photo existante.');}
   const options={mediaTypes:['images'],quality:1,allowsEditing:crop,exif:false};
   const result=camera?await Picker.launchCameraAsync(options):await Picker.launchImageLibraryAsync(options);
   if(result.canceled)return;
   const actor=member?'member-'+uid:'owner-'+ownerSession;
   const ref=await stageVetPhoto({scope,date,photoId:nextPhotoId(),actor,asset:result.assets?.[0]});
   // No decoding/compression/network here. The file is already durable.
   if(life.current)await onChange({...ref,photoB64:undefined});
  }catch(e){if(life.current)E(e.message||'Impossible d’ajouter la photo. Le brouillon reste intact.');}
  finally{lock.current=false;if(life.current){B(false);onBusy?.(false);}}
 }
 return <View style={{gap:4}}>
  <VetPhoto scope={scope} date={date} row={row} uid={uid} member={member}/>
  <Action compact mode="outline" label={row.photoId?'Reprendre la photo du produit':'Prendre une photo du produit'} disabled={busy||disabled} onPress={()=>choose(true)}/>
  <Action compact mode="quiet" label="Choisir une image existante" disabled={busy||disabled} onPress={()=>choose(false)}/>
  {busy?<Text accessibilityLiveRegion="polite" style={ui.muted}>Copie locale de la photo…</Text>:row.photoPending?<Text accessibilityLiveRegion="polite" style={ui.note}>Photo enregistrée sur cet appareil · préparation pour la synchronisation.</Text>:null}
  {row.photoId?<><Text style={ui.muted}>{!row.name?.trim()||!row.catalogId?'Photo jointe · À identifier par le responsable de la pharmacie.':'Photo jointe à cette consommation.'}</Text><Action compact mode="quiet" disabled={busy||disabled} label="Retirer la photo" onPress={()=>Alert.alert('Retirer la photo de ce rapport ?','Cette action concerne la saisie actuelle. Les anciennes versions enregistrées restent conservées.',[{text:'Annuler',style:'cancel'},{text:'Retirer',style:'destructive',onPress:()=>Promise.resolve(onChange({photoId:undefined,photoB64:undefined,photoPending:undefined})).catch(e=>E(e.message||'Modification non enregistrée.'))}])}/></>:null}
  {error?<><Text accessibilityRole="alert" style={ui.error}>{error}</Text><Action compact mode="quiet" label="Recadrer une image" disabled={busy||disabled} onPress={()=>choose(false,true)}/><Action compact mode="quiet" label="Reprendre et recadrer une photo" disabled={busy||disabled} onPress={()=>choose(true,true)}/></>:null}
 </View>;
}
