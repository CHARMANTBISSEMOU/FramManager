import React,{useState} from 'react';
import {Text} from '../layout/AppText';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {Action,Field,Intro,Section,Tile,ui} from '../access/chrome';
const m=require('./model.cjs'), feed=require('../feed/model.cjs'), ops=require('../storeOps/model.cjs');
const now=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const fmt=m.fmt,cash=n=>n==null?'Coût incomplet':fmt(n)+' FCFA';
export default function FeedForecast({state,route,go,back}){
 const id=route.storeId??route.subject,store=feed.mine(state).find(s=>s.id===id);
 const isBatch=route.name==='feed-forecast-batch', isBand=route.name==='feed-forecast-band';
 const [formulaId,setFormula]=useState(''),[selected,setSelected]=useState([]),[when,setWhen]=useState(now),
  [age,setAge]=useState(''),[bags,setBags]=useState(''),[head,setHead]=useState(''),
  [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 if(!store)return <Intro title="Magasin indisponible"/>;
 const jump=name=>go({...route,name,storeId:id});
 if(!isBatch&&!isBand)return <><Intro title="Prévision alimentaire" kicker={store.name} caption="Calculez les besoins et le coût estimé, sans modifier le stock ni les charges."/>
  <Action label="Prévoir une fabrication" onPress={()=>jump('feed-forecast-batch')}/>
  <Action mode="outline" label="Prévoir pour une bande" onPress={()=>jump('feed-forecast-band')}/>
  <Action mode="quiet" label="Retour" onPress={back}/></>;
 const formulas=store.formulas.filter(f=>f.recipe), formula=formulas.find(f=>f.id===formulaId);
 const historical=isBand?m.histories(state,route.orgId,route.farmId):[];
 const change=fn=>value=>{fn(value);setData(null);setError('');};
 function calculate(){
  setError('');setData(null);
  try{
   const reference=selected.map(id=>historical.find(b=>b.id===id)).filter(Boolean);
   const profile=isBand?m.profile(reference,head):null;
   const estimate=isBand?m.estimate(store,formula,profile.rows,when,ops.stockAt):m.batch(store,formula,age,bags,when,ops.stockAt);
   setData({...estimate,profile,reference});
  }catch(e){setError(e.message);}
 }
 async function exportPDF(){
  if(!data||busy)return;
  setBusy(true);setError('');
  try{
   const {uri}=await Print.printToFileAsync({html:m.pdf(data,{store:store.name,formula:formula.name,when,mode:isBand?'Prévision par bande':'Prévision de fabrication',head:isBand?head:null,selected:data.reference.map(b=>b.label)})});
   if(!await Sharing.isAvailableAsync())throw new Error('Le partage de PDF n’est pas disponible sur cet appareil.');
   await Sharing.shareAsync(uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Prévision alimentaire · PDF'});
  }catch(e){setError(e.message??'Export PDF indisponible.');}finally{setBusy(false);}
 }
 return <><Intro title={isBand?'Prévoir pour une bande':'Prévoir une fabrication'} kicker={store.name} caption="Estimation sans mouvement de stock ni écriture de charges."/>
  <Section>Formule alimentaire</Section>
  {!formulas.length&&<Text style={ui.muted}>Enregistrez d’abord une formule avec des ingrédients.</Text>}
  {formulas.map(f=><Tile title={(f.id===formulaId?'● ':'○ ')+f.name} key={f.id} onPress={()=>change(setFormula)(f.id)}/>)}
  <Field label="Date du stock et des prix (AAAA-MM-JJ)" value={when} onChangeText={change(setWhen)} maxLength={10}/>
  {isBand?<><Field label="Effectif de la nouvelle bande" value={head} onChangeText={change(setHead)} keyboardType="number-pad"/>
    <Section>3 ou 4 bandes terminées comparables</Section>
    <Text style={ui.muted}>Choisissez des bandes élevées dans des conditions comparables ({selected.length}/4). Seuls les jours renseignés en continu depuis l’arrivée dans toutes les bandes sont retenus.</Text>
    {!historical.length&&<Text style={ui.muted}>Aucune bande terminée accessible avec droit de lecture des rapports.</Text>}
    {historical.map(b=><Tile title={(selected.includes(b.id)?'✓ ':'')+b.label} key={b.id} detail={fmt(b.band.received)+' sujets à l’arrivée'} onPress={()=>change(setSelected)(selected.includes(b.id)?selected.filter(x=>x!==b.id):selected.length<4?[...selected,b.id]:selected)}/>)}
   </>:<><Field label="Âge de la bande (jour)" value={age} onChangeText={change(setAge)} keyboardType="number-pad"/>
    <Field label="Nombre de sacs de 50 kg à fabriquer" value={bags} onChangeText={change(setBags)} keyboardType="number-pad"/></>}
  <Action label="Calculer la prévision" disabled={!formula} onPress={calculate}/>
  {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}
  {data&&<><Section>Prévision calculée</Section>
   <Tile title={fmt(data.totalBags)+' sacs de 50 kg'} detail={cash(data.cost)+(data.cost===null?' · Sous-total connu : '+cash(data.partialCost):'')}/>
   {isBatch&&<Tile title="Sacs complets réalisables" detail={data.complete===null?'Stock non renseigné pour au moins un ingrédient':fmt(data.complete)}/>}
   {isBand&&<Tile title="Période commune" detail={data.profile.days+' jour(s) · Moyenne de consommation par sujet, multipliée par '+fmt(data.profile.head)+' sujets.'}/>}
   <Section>Besoin par ingrédient</Section>
   {data.ingredients.map(i=><Tile key={i.id} title={i.name+' · '+fmt(i.needKg)+' kg'} detail={'Stock : '+(i.stockKg===null?'non renseigné':fmt(i.stockKg)+' kg')+' · Manque : '+(i.shortKg===null?'indéterminé':fmt(i.shortKg)+' kg')+'\n'+cash(i.cost==null?null:Math.round(i.cost))}/>)}
   <Section>Détail par âge</Section>{data.rows.map(r=><Tile key={r.age} title={'Jour '+r.age+' · '+r.stage} detail={fmt(r.bags)+' sacs de 50 kg'}/>)}
   <Action label={busy?'Préparation du PDF…':'Exporter le détail en PDF'} disabled={busy} onPress={exportPDF}/>
  </>}
  <Action mode="quiet" label="Retour" onPress={back}/>
 </>;
}
