import React from 'react';
import {Text} from 'react-native';
import {Action,Field,ui} from '../access/chrome';
import {Choice} from '../PeriodFields';
const vet=require('./conditionnement.cjs');
export const measureName=unit=>({g:'gramme',ml:'millilitre'}[unit]??unit);
export const qtyFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
export const priceFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:9});

export default function VetProductFields({value,onChange,editing,legacy,toggleLegacy}){
 const field=(key,value)=>onChange(current=>({...current,[key]:value}));
 let preview=null;
 try{
  const {packaging,count,milli}=vet.purchase(value);
  const text=String(value.amount??'').trim().replace(/[ \u00a0\u202f]/g,'');
  const amount=/^\d+$/.test(text)&&Number(text)<=1e12?Number(text):null;
  preview={packaging,count,milli,amount};
 }catch{}
 return <>
  <Field label="Nom du produit" value={value.name} onChangeText={v=>field('name',v)} maxLength={90}/>
  {toggleLegacy&&<Action mode="quiet" label={legacy?'Définir un conditionnement':'Garder l’ancienne unité'} onPress={toggleLegacy}/>}
  {!legacy&&<>
   <Choice label="Conditionnement d’achat" value={value.type} items={vet.packages} onChange={v=>field('type',v)}/>
   <Choice label="Unité de mesure" value={value.measure} items={vet.measures} onChange={v=>field('measure',v)}/>
   <Field label={'Contenance par '+value.type+' ('+value.measure+')'} value={value.capacity} onChangeText={v=>field('capacity',v)} keyboardType="decimal-pad" maxLength={14}/>
   {!editing&&<>
    <Field label="Nombre de contenants achetés (facultatif)" value={value.count} onChangeText={v=>field('count',v)} keyboardType="number-pad" maxLength={10}/>
    <Field label={'Prix d’achat d’un contenant (FCFA, facultatif)'} value={value.amount} onChangeText={v=>field('amount',v)} keyboardType="number-pad" maxLength={16}/>
    {preview?.count>0&&<Text accessibilityLiveRegion="polite" style={ui.note}>Quantité totale : {qtyFormat.format(preview.milli/1000)} {value.measure}{preview.amount!==null?' · Achat total : '+qtyFormat.format(preview.count*preview.amount)+' FCFA':''}</Text>}
    {preview?.amount!=null&&<Text accessibilityLiveRegion="polite" style={ui.muted}>Prix calculé : {priceFormat.format(vet.unitRate(preview.amount,preview.packaging))} FCFA / {value.measure}</Text>}
   </>}
  </>}
 </>;
}
