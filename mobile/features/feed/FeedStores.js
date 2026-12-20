import React,{useState} from 'react';
import {Text,View} from 'react-native';
import {Action,Field,Intro,Section,Tile,ui} from '../access/chrome';
import {Choice} from '../PeriodFields';
const m=require('./model.cjs'),a=require('../access/model.cjs');
const key=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const now=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const cash=x=>x==null?'Prix à compléter':new Intl.NumberFormat('fr-FR').format(x)+' FCFA / sac';
export default function FeedStores({state,route,go,back,commit}){
 const collection=m.mine(state),store=collection.find(x=>x.id===route.subject);
 const existingIngredient=store?.ingredients.find(x=>x.id===route.itemId);
 const formula=store?.formulas.find(x=>x.id===route.itemId),version=m.at(formula?.versions??[],now());
 const [name,setName]=useState(existingIngredient?.name??formula?.name??''),[unit,setUnit]=useState(existingIngredient?.unit??'kg');
 const [price,setPrice]=useState(version?.direct==null?'':String(version.direct));
 const [when,setWhen]=useState(now),[until,setUntil]=useState(now);
 const [bags,setBags]=useState(version?.bags==null?'':String(version.bags));
 const [rows,setRows]=useState(()=>version?.rows.map((x,i)=>({...x,line:String(i),quantity:String(x.quantity)}))??[]);
 const [storeName,setStoreName]=useState(''),[formulaName,setFormulaName]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const nav=(name,subject,itemId)=>go({name,subject,itemId});
 async function save(fn,after){
  if(busy)return;setBusy(true);setError('');
  try{await commit(fn);after?.();}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 if(!state.session)return <Intro title="Ouvrez d’abord votre espace local"/>;
 if(route.name==='feed-store-link'){
  const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),band=farm?.bands.find(x=>x.id===route.bandId);
  if(!a.canBand(org,state.session,farm,band)||!a.can(org,state.session,'band.manage')||band.archived)return <Intro title="Modification non autorisée"/>;
  const choice=collection.find(x=>x.name===storeName),selected=choice?.formulas.find(x=>x.name===formulaName);
  return <><Intro title="Associer un Magasin" kicker={band.name} caption="Le tarif ne s’applique qu’à cette bande sur la période choisie."/>
    <Choice label="Magasin" value={storeName} items={collection.map(x=>x.name)} onChange={v=>{setStoreName(v);setFormulaName('');}} emptyLabel="Aucun magasin. Créez-le depuis la page Modules."/>
    <Choice label="Formule ou tarif au sac" value={formulaName} items={choice?.formulas.map(x=>x.name)??[]} onChange={setFormulaName}/>
    <Field label="Début (AAAA-MM-JJ)" value={when} onChangeText={setWhen} maxLength={10}/>
    <Field label="Fin (AAAA-MM-JJ)" value={until} onChangeText={setUntil} maxLength={10}/>
    <Text style={ui.muted}>Les anciens rapports gardent leurs prix. Pour les recalculer, ouvrez Modifier le prix par âge et choisissez Reprendre le prix du Magasin.</Text>
    {err}<Action label="Associer la formule" disabled={busy||!selected} onPress={()=>save(s=>m.assign(s,route.orgId,route.farmId,route.bandId,{id:key(),storeId:choice.id,formulaId:selected.id,from:when,to:until}),back)}/>
    <Section>Rattachements existants</Section>{(band.sharedFeed??[]).map(x=><Tile key={x.id} title={collection.find(z=>z.id===x.storeId)?.name??'Magasin associé'} detail={x.from+' → '+x.to}/>)}
  </>;
 }
 if(route.name==='feed-stores')
  return <><Intro title="Mes magasins" caption="Créez les recettes et les tarifs ici, même si vous ne suivez aucun stock."/>
    <Action label="Créer un magasin" onPress={()=>nav('feed-store-add')}/>
    {collection.map(x=><Tile key={x.id} title={x.name} detail={x.formulas.length+' formule(s) ou tarif(s)'} onPress={()=>nav('feed-store',x.id)}/>)}
  </>;
 if(route.name==='feed-store-add')
  return <><Intro title="Nouveau magasin"/><Field label="Nom du magasin" value={name} onChangeText={setName} maxLength={90}/>
   {err}<Action label="Créer le magasin" disabled={busy} onPress={()=>{const id=key();save(s=>m.create(s,{id,name}),()=>go({name:'feed-store',subject:id},{replace:true}));}}/></>;
 if(!store)return <Intro title="Magasin indisponible"/>;
 if(route.name==='feed-store'){
  return <><Intro title={store.name} caption="Un même magasin peut servir plusieurs entreprises. Les rattachements se font dans chaque bande."/>
   <Section>Formules et prix du sac</Section>
   <Action label="Nouvelle formule alimentaire" onPress={()=>nav('feed-formula',store.id)}/>
   <Action mode="outline" label="Renseigner un prix au sac" onPress={()=>nav('feed-formula-price',store.id)}/>
   {store.formulas.map(x=><Tile key={x.id} title={x.name} detail={cash(m.quote(store,x.id,now())?.amount)+' · '+x.versions.length+' version(s)'} onPress={()=>nav('feed-formula',store.id,x.id)}/>)}
   <Section>Ingrédients et prix</Section>
   <Action mode="outline" label="Ajouter un ingrédient" onPress={()=>nav('feed-ingredient',store.id)}/>
   {store.ingredients.map(x=><Tile key={x.id} title={x.name} detail={(m.at(x.prices,now())?.amount??'Prix à compléter')+' / '+x.unit} onPress={()=>nav('feed-ingredient',store.id,x.id)}/>)}
  </>;
 }
 if(route.name==='feed-ingredient')
  return <><Intro title={existingIngredient?'Modifier l’ingrédient':'Nouvel ingrédient'} kicker={store.name}/>
   <Field label="Nom" value={name} onChangeText={setName}/>
   {existingIngredient?<Tile title="Unité" detail={unit}/>:<Choice label="Unité d’achat" value={unit} items={['kg','litre','unité','sac']} onChange={setUnit}/>}
   <Field label={'Prix par '+unit+' (FCFA)'} value={price} onChangeText={setPrice} keyboardType="number-pad"/>
   <Field label="Date d’effet du prix" value={when} onChangeText={setWhen} maxLength={10}/>
   {err}<Action label="Enregistrer l’ingrédient" disabled={busy} onPress={()=>save(s=>m.saveIngredient(s,store.id,{id:existingIngredient?.id??key(),name,unit,price,effectiveDate:when}),back)}/>
   {!!existingIngredient?.prices.length&&<Section>Prix précédents</Section>}
   {existingIngredient?.prices.slice().reverse().map((x,i)=><Tile key={i} title={String(x.amount)+' FCFA'} detail={x.effectiveDate}/>)}
  </>;
 const directOnly=route.name==='feed-formula-price';
 return <><Intro title={formula?'Modifier la formule':directOnly?'Prix d’un aliment acheté':'Nouvelle formule alimentaire'} kicker={store.name}/>
  <Field label={directOnly?'Nom de l’aliment':'Nom de la formule'} value={name} onChangeText={setName}/>
  <Field label="Date d’effet" value={when} onChangeText={setWhen} maxLength={10}/>
  {!directOnly&&<><Field label="Nombre de sacs obtenus" value={bags} onChangeText={setBags} keyboardType="decimal-pad"/>
    {rows.map(row=>{const i=store.ingredients.find(x=>x.id===row.ingredientId);return <View key={row.line} style={ui.box}>
     <Choice label="Ingrédient" value={i?.name} items={store.ingredients.map(x=>x.name)} onChange={v=>setRows(old=>old.map(x=>x.line===row.line?{...x,ingredientId:store.ingredients.find(y=>y.name===v).id}:x))}/>
     <Field label={'Quantité'+(i?' ('+i.unit+')':'')} value={row.quantity} onChangeText={quantity=>setRows(old=>old.map(x=>x.line===row.line?{...x,quantity}:x))} keyboardType="decimal-pad"/>
     <Action compact mode="quiet" label="Retirer" onPress={()=>setRows(old=>old.filter(x=>x.line!==row.line))}/>
    </View>;})}
    {store.ingredients.length?<Action mode="outline" label="Ajouter un ingrédient à la formule" onPress={()=>setRows(old=>[...old,{line:key(),ingredientId:'',quantity:''}])}/>:<Text style={ui.muted}>Ajoutez d’abord les ingrédients dans le magasin.</Text>}
  </>}
  <Field label={directOnly?'Prix du sac (FCFA)':'Prix saisi par sac, si vous ne voulez pas le calculer (FCFA)'} value={price} onChangeText={setPrice} keyboardType="number-pad"/>
  {err}<Action label="Enregistrer" disabled={busy} onPress={()=>save(s=>m.saveFormula(s,store.id,{id:formula?.id??key(),name,effectiveDate:when,bags,direct:price,rows}),back)}/>
  {!!formula?.versions.length&&<Section>Versions précédentes</Section>}
  {formula?.versions.slice().reverse().map((x,i)=><Tile key={i} title={x.effectiveDate} detail={x.direct!=null?cash(x.direct):x.bags+' sacs · '+x.rows.map(row=>{const j=store.ingredients.find(y=>y.id===row.ingredientId);return (j?.name??'Ingrédient')+' : '+row.quantity+' '+(j?.unit??'');}).join(', ')}/>)}
 </>;
}
