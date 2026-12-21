import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {Action,Field,Intro,Section} from '../access/chrome';
const {history,forecast}=require('./model.cjs'),p=require('./pdf.cjs');
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export default function VetForecast({state,route}){
 const [type,setType]=useState(''),[value,setValue]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [request,setRequest]=useState(null);
 const active=useRef(false);
 const source=history(state,route),types=source.types??[];
 const selected=types.length===1?types[0]:type;
 const result=request?forecast(state,{...route,...request,today:today()}):null;
 const clear=()=>{setRequest(null);setError('');};
 const estimate=()=>{
  setError('');setRequest(null);
  const subjects=/^\d+$/.test(value.trim())?Number(value):0;
  if(!Number.isSafeInteger(subjects)||subjects<1||subjects>1000000){setError('Indiquez un nombre entier de 1 à 1 000 000 sujets.');return;}
  if(types.length>1&&!selected){setError('Choisissez le type de bande.');return;}
  setRequest({type:selected,subjects});
 };
 if(source.error)return <Intro title="Prévisions de stock" caption={source.error}/>;
 const share=async()=>{
  if(active.current||!result||result.error||!result.rows.length)return; active.current=true;setBusy(true);setError('');
  try{if(!await Sharing.isAvailableAsync())throw new Error('Le partage de PDF est indisponible sur cet appareil.');const {uri}=await Print.printToFileAsync({html:p.html(result)});await Sharing.shareAsync(uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Prévision de stock · Pharmacie'});}
  catch(e){setError(e.message||'Export indisponible.');}finally{active.current=false;setBusy(false);}
 };
 return <><Intro title="Prévisions de stock" caption="Pharmacie · Estimation à partir des dernières bandes terminées de cette ferme."/>
 <View><Section>Nouvelle bande</Section>
 <Field label="Nombre de sujets" value={value} onChangeText={v=>{setValue(v);clear();}} keyboardType="number-pad" maxLength={7}/>
 {types.length===1&&<Text>Type de bande : {selected}</Text>}
 {types.length>1&&<><Section>Type de bande</Section>{types.map(t=><Action key={t} label={t===selected?t+' (sélectionné)':t} mode={t===selected?'primary':'outline'} onPress={()=>{setType(t);clear();}}/>)}</>}
 <Action label="Calculer la prévision" onPress={estimate}/>
 </View>
 {result?.error?<Text accessibilityRole="alert">{result.error}</Text>:result&&<>
 <View><Section>Historique utilisé</Section><Text>{result.bands.map(b=>b.name+' ('+p.n(b.subjects)+' sujets)').join(' · ')}</Text><Text>{result.horizon} jours observés. Projection de stock, pas une recommandation de traitement.</Text>{result.omitted>0&&<Text>{result.omitted} lignes historiques exclues faute d’article et d’unité comparables.</Text>}</View>
 <View><Section>Articles et coût estimé</Section>{result.rows.length===0&&<Text>Aucune consommation comparable dans les rapports retenus.</Text>}{result.rows.map(x=><View key={x.id} style={{paddingVertical:8}}><Text style={{fontWeight:'700'}}>{x.name}</Text>
 <Text>Disponible : {p.units(x.available,x.unit)} · Prévu : {p.units(x.expected,x.unit)}</Text><Text>Manque : {p.units(x.missing,x.unit)}{x.packs===null?'':' · '+p.n(x.packs)+' colis'}</Text><Text>Coût estimé : {p.estimate(x.cost)} · Épuisement : {p.exhaustion(x.depletion)}</Text></View>)}</View>
 {result.rows.length>0&&<Action label={busy?'Préparation…':'Exporter le PDF'} onPress={share} disabled={busy}/>}
 </>}
 {error?<Text accessibilityRole="alert">{error}</Text>:null}</>;
}
