import React from 'react';
import {Text} from '../layout/AppText';
import {Action,Field,ui} from '../access/chrome';
import {Choice} from '../PeriodFields';
const vet=require('./conditionnement.cjs');
const stock=require('./model.cjs'),categories=require('./categories.cjs');
export const measureName=unit=>({g:'gramme',ml:'millilitre'}[unit]??unit);
export const qtyFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
export const priceFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:9});
const bulkLabel='En vrac / quantité directe',packLabel='Par contenants';

export default function VetProductFields({value,onChange,editing,legacy,toggleLegacy,profileOnly=false,categoryItems=[],inlineFormStyle}){
 const [expanded,expand]=React.useState(false),{fields}=require('./profile.cjs');
 const field=(key,value)=>onChange(current=>({...current,[key]:value}));
 const packed=editing||value.purchaseMode==='package';
 let preview=null,conflict=null;
 if(!editing&&!profileOnly)try{preview=stock.initialVetDetails(value);}catch(e){if(e.message.includes('ne correspond'))conflict=e.message;}
 const receipt=preview?.receipt;
 return <>
  <Field label="Nom du produit" value={value.name} onChangeText={v=>field('name',v)} maxLength={90}/>
  <Choice label="Catégorie (facultative)" value={value.category||'Sans catégorie'} items={['Sans catégorie',...categories.choices([...categoryItems,{category:value.category}])]} onChange={v=>field('category',v==='Sans catégorie'?'':v)} createLabel="Créer une catégorie" inlineFormStyle={inlineFormStyle} onCreate={async v=>categories.category(v)}/>
  <Action mode="quiet" label={(expanded?"Masquer":"Afficher")+" les informations vétérinaires (facultatif)"} onPress={()=>expand(!expanded)}/>
  {expanded&&<><Text style={ui.muted}>Déclaration non vérifiée. Une notice ne remplace pas une prescription.</Text>{Object.entries(fields).map(([k,label])=><Field key={k} label={label} value={value[k]??""} maxLength={600} onChangeText={v=>field(k,v)}/>)}</>}
  {toggleLegacy&&<Action mode="quiet" label={legacy?'Définir un conditionnement':'Garder l’ancienne unité'} onPress={toggleLegacy}/>}
  {!legacy&&<>
   {!editing&&<Choice label="Mode d’achat" value={packed?packLabel:bulkLabel} items={[bulkLabel,packLabel]} onChange={v=>field('purchaseMode',v===packLabel?'package':'bulk')}/>}
   <Choice label="Unité de mesure" value={value.measure} items={editing?vet.measures:vet.purchaseMeasures} onChange={v=>field('measure',v)}/>
   {packed&&<>
    <Choice label="Conditionnement d’achat" value={value.type} items={vet.packages} onChange={v=>field('type',v)}/>
    <Field label={'Contenance par '+value.type+' ('+value.measure+')'} value={value.capacity} onChangeText={v=>field('capacity',v)} keyboardType="decimal-pad" maxLength={14}/>
   </>}
   {!editing&&!profileOnly&&<>
    {packed&&<Field label="Nombre de contenants achetés (facultatif)" value={value.count} onChangeText={v=>field('count',v)} keyboardType="number-pad" maxLength={10}/>}
    <Field label={'Quantité directe ('+value.measure+', facultatif)'} value={value.quantity} onChangeText={v=>field('quantity',v)} keyboardType="decimal-pad" maxLength={14}/>
    <Field label="Prix total (FCFA, facultatif)" value={value.total} onChangeText={v=>field('total',v)} keyboardType="number-pad" maxLength={16}/>
    <Field label={'Prix unitaire (FCFA / '+(packed&&(value.count||!value.quantity)?'contenant':value.measure)+', facultatif)'} value={value.unitPrice} onChangeText={v=>field('unitPrice',v)} keyboardType="decimal-pad" maxLength={16}/>
    {conflict&&<Text accessibilityRole="alert" style={ui.error}>{conflict}</Text>}
    {receipt&&<Text accessibilityLiveRegion="polite" style={ui.note}>Quantité totale : {qtyFormat.format(receipt.milli/1000)} {preview.unit}{receipt.amountTotal!==null?' · Achat total : '+qtyFormat.format(receipt.amountTotal)+' FCFA':''}</Text>}
    {receipt?.rate!=null&&<Text accessibilityLiveRegion="polite" style={ui.muted}>Prix calculé : {priceFormat.format(receipt.rate)} FCFA / {receipt.rateUnit}</Text>}
   </>}
  </>}
 </>;
}
