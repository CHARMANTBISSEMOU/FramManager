import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,ui} from '../access/chrome';
import {Choice} from '../PeriodFields';
const m=require('./model.cjs');
const now=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const key=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const format=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const blank=(ingredientId='')=>({key:key(),ingredientId,formulaId:'',quantity:'',amount:'',mode:'total'});
const currency=(n)=>format.format(n)+' FCFA';
export default function StoreOps({state,route,go,back,commit}){
 const store=m.ownStore(state,route.storeId);
 const [date,setDate]=useState(now),[rows,setRows]=useState(()=>[blank(route.itemId)]),[recipe,setRecipe]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),saving=useRef(false),operationId=useRef(key());
 if(!store)return <Intro title="Magasin indisponible"/>;
 const buy=route.name==='store-ops-buy', counting=route.name==='store-ops-count';
 const articles=[...m.ingredientCatalog(store).map(i=>({ingredientId:i.id,formulaId:'',title:'Ingrédient · '+i.name+(i.unit==='sac'&&i.packKg?' · sac de '+format.format(i.packKg)+' kg':' · '+i.unit),unit:i.unit})),
  ...store.formulas.map(i=>({ingredientId:'',formulaId:i.id,title:'Aliment · '+i.name,unit:'sac'}))];
 const articleOf=x=>articles.find(a=>m.articleKey(a)===m.articleKey(x))??articles.find(a=>!a.formulaId&&m.ingredientCatalog(store).find(i=>i.id===a.ingredientId)?.aliases.includes(x.ingredientId));
 const nav=name=>go({name,storeId:store.id});
 if(!buy&&!counting)return <>
  <Intro title="Stock et historique" kicker={store.name} caption="Vos stocks et leur valeur restent indépendants des tarifs des bandes."/>
  <Action label="Saisir des achats" onPress={()=>nav('store-ops-buy')}/>
  <Action mode="outline" label="Faire un inventaire" onPress={()=>nav('store-ops-count')}/>
  <Section>Stock enregistré</Section>
  {articles.map(i=>{const v=m.stockAt(store,i,now());return <Tile key={m.articleKey(i)} title={i.title} detail={v===null?'Non renseigné':format.format(v)+' '+i.unit}/>;})}
  <Section>Historique des achats et inventaires</Section>
  {!m.history(store).length&&<Text style={ui.muted}>Aucun achat ni inventaire pour l’instant.</Text>}
  {m.history(store).map(x=><Tile key={x.id} title={(x.kind==='purchase'?'Achat : ':'Inventaire : ')+(articleOf(x)?.title??'Article') }
   detail={x.date+' · '+format.format(x.quantity)+' '+x.unit+(x.total==null?' · Valeur non renseignée':' · '+currency(x.total))+(x.unitPrice==null?'':' · '+currency(x.unitPrice)+' / '+x.unit)}/>)}
 </>;
 if(!articles.length)return <>
  <Intro title={buy?'Saisir des achats':'Inventaire du stock existant'} kicker={store.name}
   caption="Ajoutez d’abord une formule ou un aliment acheté. Vous reviendrez ici pour saisir sa quantité."/>
  <Action label="Créer une formule alimentaire" onPress={()=>go({name:'feed-recipe-edit',subject:store.id})}/>
  <Action mode="outline" label="Ajouter un aliment acheté" onPress={()=>go({name:'feed-formula-price',subject:store.id})}/>
 </>;
 const patch=(id,fields)=>setRows(old=>old.map(r=>r.key===id?{...r,...fields}:r));
 const recipes=store.formulas.filter(f=>m.recipeIngredients(store,f.id).length);
 function preset(name){
  setRecipe(name);
  const chosen=recipes.find(f=>f.name===name);
  const ids=m.recipeIngredients(store,chosen?.id).map(i=>i.id);
  setRows(old=>{
   const kept=old.filter(x=>x.ingredientId||x.formulaId||x.quantity||x.amount);
   const next=[...kept,...ids.filter(i=>!kept.some(x=>x.ingredientId===i)).map(i=>blank(i))].slice(0,100);
   return next.length?next:[blank()];
  });
 }
 async function save(){
  if(saving.current)return;
  saving.current=true;setBusy(true);setError('');
  try{await commit(s=>m.recordBatch(s,store.id,buy?'purchase':'count',{id:operationId.current,date,rows}));back();}
  catch(e){setError(e.message);}finally{saving.current=false;setBusy(false);}
 }
 return <>
  <Intro title={buy?'Saisir des achats':'Inventaire du stock existant'} kicker={store.name}
   caption={buy?'Ajoutez plusieurs articles sans changer les prix des bandes.':'Saisissez la quantité réellement présente. La valeur est facultative et ne crée ni achat ni dépense.'}/>
  <Field label="Date (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
  {!!recipes.length&&<Choice label="Présélectionner les ingrédients d’une formule" value={recipe} items={recipes.map(f=>f.name)} onChange={preset}/>}
  {rows.map((row,index)=>{
   const article=articleOf(row), unit=article?.unit;
   let preview;try{if(row.amount.trim())preview=m.amounts(row.quantity,row.mode,row.amount,{allowZero:counting});}catch{}
   function switchMode(mode){
    if(mode===row.mode)return;
    const converted=mode==='total'?preview?.total:preview?.unitPrice;
    patch(row.key,{mode,amount:converted==null?'':String(Number(converted.toFixed(3)))});
   }
   return <View key={row.key} style={ui.box}>
    <Section>Ligne {index+1}</Section>
    <Choice label="Article" value={article?.title} items={articles.map(x=>x.title)}
     onChange={title=>{const item=articles.find(x=>x.title===title);if(item)patch(row.key,{ingredientId:item.ingredientId,formulaId:item.formulaId});}}
     emptyLabel="Créez d’abord un ingrédient ou un aliment dans ce magasin."/>
    <Field label={(buy?'Quantité achetée':'Quantité comptée')+(unit?' ('+unit+')':'')} value={row.quantity} onChangeText={quantity=>patch(row.key,{quantity})} keyboardType="decimal-pad"/>
    <View style={ui.row}><Action compact mode={row.mode==='total'?'primary':'outline'} label="Saisir le total" onPress={()=>switchMode('total')}/>
     <Action compact mode={row.mode==='unit'?'primary':'outline'} label="Saisir le prix unitaire" onPress={()=>switchMode('unit')}/></View>
    <Field label={row.mode==='total'?(buy?'Montant total':'Valeur totale')+' (FCFA)':'Prix par '+(unit??'unité')+' (FCFA)'} value={row.amount} placeholder={counting?'Laisser vide si inconnu':undefined}
     onChangeText={amount=>patch(row.key,{amount})} keyboardType={row.mode==='total'?'number-pad':'decimal-pad'}/>
    {!!preview&&(row.mode==='unit'||preview.unitPrice!=null)&&<Tile title={row.mode==='total'?'Prix unitaire calculé':'Montant total calculé'}
     detail={currency(row.mode==='total'?preview.unitPrice:preview.total)+(row.mode==='total'&&unit?' / '+unit:'')}/>}
    {rows.length>1&&<Action compact mode="quiet" label="Retirer la ligne" onPress={()=>setRows(old=>old.filter(x=>x.key!==row.key))}/>}
   </View>;
  })}
  <Action mode="outline" label="Ajouter une ligne" disabled={rows.length>=100||busy} onPress={()=>setRows(old=>[...old,blank()])}/>
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
  <Action label={buy?'Enregistrer les achats':'Enregistrer l’inventaire'} onPress={save} disabled={busy||!articles.length}/>
 </>;
}
