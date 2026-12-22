import React,{useState} from 'react';
import { View } from 'react-native';
import { Text } from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,ui} from '../access/chrome';
import {Choice} from '../PeriodFields';
import RecipeScreens from './RecipeScreens';
import TariffGrid from './TariffGrid';
const m=require('./model.cjs'),a=require('../access/model.cjs'),r=require('./recipes.cjs'),linked=require('../moduleLinks/linked-data.cjs');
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
 const nav=(name,subject,itemId)=>go({name,subject,itemId,orgId:route.orgId,farmId:route.farmId,bandId:route.bandId});
 async function save(fn,after){
  if(busy)return;setBusy(true);setError('');
  try{await commit(fn);after?.();}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 if(!state.session)return <Intro title="Ouvrez d’abord votre espace local"/>;
 if(route.name==='feed-store-link'){
  const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),band=farm?.bands.find(x=>x.id===route.bandId);
  if(!a.canBand(org,state.session,farm,band)||!a.can(org,state.session,'band.manage')||band.archived)return <Intro title="Modification non autorisée"/>;
  const approved=linked.available(state,route).filter(x=>x.kind==='feed');
  return <><Intro title="Tarifs du Magasin" kicker={band.name} caption="Choisissez le magasin, puis un tarif existant ou un nouveau prix. La bande est déjà sélectionnée."/>
    {collection.map(x=><Tile key={x.id} title={x.name} detail="Formules et tarifs" onPress={()=>nav('feed-store',x.id)}/>)}
    {approved.filter(x=>!collection.some(y=>y.id===x.storeId)).map(x=><Tile key={x.id} title={x.title} detail="Magasin lié" onPress={()=>go({...route,name:'module-link-view',subject:x.id})}/>)}
    {!collection.length&&!approved.length&&<Text style={ui.muted}>Aucun magasin disponible.</Text>}
    <Action mode="outline" label="Créer un magasin" onPress={()=>nav('feed-store-add')}/>
  </>;
 }
 if(route.name==='feed-stores')
  return <><Intro title="Mes magasins" caption="Créez les recettes et les tarifs ici, même si vous ne suivez aucun stock."/>
    <Action label="Créer un magasin" onPress={()=>nav('feed-store-add')}/>
    {collection.map(x=><Tile key={x.id} title={x.name} detail={x.formulas.length+' formule(s) ou tarif(s)'} onPress={()=>nav('feed-store',x.id)}/>)}
  </>;
 if(route.name==='feed-store-add')
  return <><Intro title="Nouveau magasin"/><Field label="Nom du magasin" value={name} onChangeText={setName} maxLength={90}/>
   {err}<Action label="Créer le magasin" disabled={busy} onPress={()=>{const id=key();save(s=>m.create(s,{id,name}),()=>go({...route,name:'feed-store',subject:id},{replace:true}));}}/></>;
 if(!store)return <Intro title="Magasin indisponible"/>;
 if(route.name==='feed-store'){
  return <><Intro title={store.name} caption="Formules alimentaires et tarifs pour les bandes sélectionnées, sans stock obligatoire."/>
   <Tile title="Lier le magasin" detail="À une ferme ou une entreprise" onPress={()=>go({name:'module-link-create',kind:'feed',storeId:store.id})}/>
   {!!route.bandId&&<Tile tint title="Bande sélectionnée" detail="Les tarifs pourront être appliqués directement à cette bande."/>}
   <Section>Prix des aliments</Section>
   <Action mode="outline" label="Mettre à jour les prix" onPress={()=>nav('feed-price-list',store.id)}/>
   <Action mode="outline" label="Historique des tarifs" onPress={()=>nav('feed-price-history',store.id)}/>
   <Action mode="quiet" label="Renseigner le prix d’un aliment acheté" onPress={()=>nav('feed-formula-price',store.id)}/>
   <Section>Achats et stocks</Section>
   <Tile title="Nouvel achat" detail="Quantités, prix total ou prix unitaire" onPress={()=>go({name:'store-ops-buy',storeId:store.id})}/>
   <Tile title="Faire un inventaire" detail="Compter le stock existant sans créer un achat" onPress={()=>go({name:'store-ops-count',storeId:store.id})}/>
   <Tile title="Historique des stocks" detail="Achats et inventaires" onPress={()=>go({name:'store-ops-history',storeId:store.id})}/>
   <Tile title="Estimer les besoins" detail="Composer des sacs ou préparer une bande" onPress={()=>go({name:'feed-forecast-home',storeId:store.id})}/>
   <Section>Formules alimentaires</Section>
   <Action label="Nouvelle formule alimentaire" onPress={()=>nav('feed-recipe-edit',store.id)}/>
   <Action mode="outline" label="Modifier une formule" onPress={()=>nav('feed-recipe-list',store.id)}/>
   {store.formulas.filter(x=>x.versions?.at(-1)?.direct!=null&&!x.recipe).map(x=><Tile key={x.id} title={x.name} detail={cash(m.quote(store,x.id,now())?.amount)} onPress={()=>nav('feed-formula-price',store.id,x.id)}/>)}
  </>;
 }
 if(route.name==='feed-farm-prices'||(route.name==='feed-price-history'&&!route.itemId)){
  const farms=r.linkedFarmRows(state,store.id),locals=r.localPriceFormulas(state,store.id);
  return <><Intro title="Historique des tarifs" kicker={store.name} caption="Tarifs du Magasin et prix réellement appliqués aux fermes liées."/>
   {!!store.tariffs?.length&&<TariffGrid tariffs={store.tariffs} onOpen={id=>nav('feed-price-history',store.id,id)}/>}
   {!store.tariffs?.length&&<Text style={ui.muted}>Aucun tarif du Magasin enregistré.</Text>}
   <Section>Prix et formules des fermes liées</Section>
   {farms.map(f=><View key={f.orgId+'/'+f.farmId} style={ui.box}>
    <Text style={ui.tileTitle}>{f.orgName} / {f.farmName}</Text>
    {f.bands.map(b=><View key={b.id} style={{gap:5}}>
     <Tile title={b.name} detail={b.archived?'Archivée':'Consulter le coût par âge'} onPress={()=>go({name:'expense-feed',orgId:f.orgId,farmId:f.farmId,bandId:b.id})}/>
     {(b.datedFeedTariffs??[]).filter(t=>t.storeId===store.id).slice().reverse().map((t,i)=><Tile key={t.id+'/'+t.from+'/'+i} title={'Tarif '+t.code+' · '+t.formulaName} detail={t.from+' · '+t.totals.map(x=>x.name+' : '+cash(x.amount)).join(' ; ')} onPress={()=>nav('feed-price-history',store.id,t.id)}/>)}
     {locals.filter(x=>x.orgId===f.orgId&&x.farmId===f.farmId&&x.bandId===b.id).map(x=>{
      const imported=store.formulas.find(y=>y.origin&&r.targetKey(y.origin)===r.targetKey(x)&&y.origin.ruleId===x.ruleId);
      return <Tile key={x.ruleId} title={x.name+' · prix de bande'} detail={'Jour '+x.day+' · '+x.stages.map(t=>t.name+' : '+cash(t.amount)).join(' ; ')}>
       <Action compact mode="outline" label={imported?'Ouvrir le tarif':'Reprendre dans le Magasin'} disabled={busy} onPress={()=>{const id=imported?.id??key();if(imported)nav('feed-price-edit',store.id,id);else save(s=>r.importLocalFormula(s,store.id,x,id),()=>nav('feed-price-edit',store.id,id));}}/>
      </Tile>;
     })}
    </View>)}
   </View>)}
   {!farms.length&&<Text style={ui.muted}>Aucune ferme liée. Liez le magasin ou appliquez un tarif à une bande.</Text>}{err}
   <Action mode="outline" label="Mettre à jour les prix" onPress={()=>nav('feed-price-list',store.id)}/>
  </>;
 }
 if(route.name.startsWith('feed-recipe-')||route.name.startsWith('feed-price-'))
  return <RecipeScreens state={state} route={route} store={store} save={save} go={go} back={back} err={err} busy={busy}/>;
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
