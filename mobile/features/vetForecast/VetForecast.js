import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {Action,Field,Intro,Section} from '../access/chrome';
const {forecast}=require('./model.cjs'),p=require('./pdf.cjs');
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export default function VetForecast({state,route}){
 const [type,setType]=useState(''),[value,setValue]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const active=useRef(false);
 const result=forecast(state,{...route,type,subjects:/^\d+$/.test(value.trim())?Number(value):0,today:today()});
 const share=async()=>{
  if(active.current)return; active.current=true;setBusy(true);setError('');
  try{if(!await Sharing.isAvailableAsync())throw new Error('Le partage de PDF est indisponible sur cet appareil.');const {uri}=await Print.printToFileAsync({html:p.html(result)});await Sharing.shareAsync(uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Prévision de stock · Pharmacie'});}
  catch(e){setError(e.message||'Export indisponible.');}finally{active.current=false;setBusy(false);}
 };
 return <><Intro title="Prévision de stock" caption="Pharmacie · Estimation à partir des dernières bandes terminées de cette ferme."/>
 {result.types&&<View><Section>Nouvelle bande</Section>
 <Field label="Nombre de sujets" value={value} onChangeText={setValue} keyboardType="number-pad" maxLength={7}/>
 {result.types.map(t=><Action key={t} label={t===type?t+' (sélectionné)':t} onPress={()=>setType(t)}/>)}
 </View>}
 {result.error?<Text accessibilityRole="alert">{result.error}</Text>:<>
 <View><Section>Historique utilisé</Section><Text>{result.bands.map(b=>b.name+' ('+p.n(b.subjects)+' sujets)').join(' · ')}</Text><Text>{result.horizon} jours observés. Projection de stock, pas une recommandation de traitement.</Text>{result.omitted>0&&<Text>{result.omitted} lignes historiques exclues faute d’article et d’unité comparables.</Text>}</View>
 <View><Section>Articles et coût estimé</Section>{result.rows.length===0&&<Text>Aucune consommation comparable dans les rapports retenus.</Text>}{result.rows.map(x=><View key={x.id} style={{paddingVertical:8}}><Text style={{fontWeight:'700'}}>{x.name}</Text>
 <Text>Disponible : {p.units(x.available,x.unit)} · Prévu : {p.units(x.expected,x.unit)}</Text><Text>Manque : {p.units(x.missing,x.unit)}{x.packs===null?'':' · '+p.n(x.packs)+' colis'}</Text><Text>Coût estimé : {p.estimate(x.cost)} · Épuisement : {p.exhaustion(x.depletion)}</Text></View>)}</View>
 {result.rows.length>0&&<Action label={busy?'Préparation…':'Exporter le PDF'} onPress={share} disabled={busy}/>}
 </>}
 {error?<Text accessibilityRole="alert">{error}</Text>:null}</>;
}
