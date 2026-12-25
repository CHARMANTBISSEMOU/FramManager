import React,{useState} from 'react';
import { View } from 'react-native';
import { Text } from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,ui} from '../access/chrome';
import {Choice} from '../PeriodFields';
import RecipeScreens,{TariffAmounts,TariffIngredients} from './RecipeScreens';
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
 const [when,setWhen]=useState(()=>{
  if(route.name!=='feed-context-linked')return route.date??now();
  const source=linked.source(state,route,route.subject),tariff=source?.tariffs?.find(t=>t.id===route.itemId);
  const org=a.orgOf(state,route.orgId),band=org?.farms.find(f=>f.id===route.farmId)?.bands.find(b=>b.id===route.bandId);
  return r.applicationDate(band,source?.storeId,tariff,route.date,now());
 }),[until,setUntil]=useState(now);
 const [bags,setBags]=useState(version?.bags==null?'':String(version.bags));
 const [rows,setRows]=useState(()=>version?.rows.map((x,i)=>({...x,line:String(i),quantity:String(x.quantity)}))??[]);
 const [storeName,setStoreName]=useState(''),[formulaName,setFormulaName]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const nav=(name,subject,itemId)=>go({name,subject,itemId,orgId:route.orgId,farmId:route.farmId,bandId:route.bandId,date:route.date});
 async function save(fn,after){
  if(busy)return;setBusy(true);setError('');
  try{await commit(fn);after?.();}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 if(!state.session)return <Intro title="Ouvrez d’abord votre espace local"/>;
 if(['feed-store-link','feed-context-existing','feed-context-new','feed-context-linked','feed-context-linked-ingredients'].includes(route.name)){
  const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),band=farm?.bands.find(x=>x.id===route.bandId);
  if(!a.canBand(org,state.session,farm,band)||!a.can(org,state.session,'band.manage')||band.archived)return <Intro title="Modification non autorisée"/>;
  const approved=linked.available(state,route).filter(x=>x.kind==='feed'&&!collection.some(y=>y.id===x.storeId));
  const sources=[...collection.map(s=>({id:s.id,title:s.name,tariffs:s.tariffs??[],owned:true})),...approved];
  const context=[org.name,farm.name,band.name].join(' / ');
  if(route.name==='feed-store-link')return <><Intro title="Tarif de l’aliment" kicker={context} caption="Associez un tarif à cette bande ou calculez-en un nouveau."/>
   <Tile tint title="Associer un tarif existant" detail="Voir les prix par âge, puis appliquer le tarif à cette bande." onPress={()=>nav('feed-context-existing')}/>
   <Tile title="Créer un nouveau tarif" detail="Choisir une formule et actualiser les prix des ingrédients." onPress={()=>nav('feed-context-new')}/>
  </>;
  if(route.name==='feed-context-existing')return <><Intro title="Associer un tarif existant" kicker={context} caption="Prix par sac de 50 kg, par âge. Sélectionnez le tarif à appliquer."/>
   {sources.filter(x=>x.tariffs.length).map(s=><View key={s.id} style={ui.box}>
    <Section>{s.title}</Section>
    {s.tariffs.slice().reverse().map(t=><Tile key={t.id} title={'Tarif '+t.code+' · '+t.formulaName} detail={t.effectiveDate+' · '+t.totals.map(x=>x.name+' (J'+x.from+(x.to==null?'+':'–'+x.to)+') : '+cash(x.amount)).join(' • ')} onPress={()=>nav(s.owned?'feed-price-history':'feed-context-linked',s.id,t.id)}/>)}
   </View>)}
   {!sources.some(x=>x.tariffs.length)&&<Text style={ui.muted}>Aucun tarif accessible. Créez un nouveau tarif dans un magasin que vous gérez.</Text>}
  </>;
  if(route.name==='feed-context-new')return <><Intro title="Créer un nouveau tarif" kicker={context} caption="Choisissez une formule d’un magasin que vous gérez. Les anciens prix seront proposés."/>
   {collection.map(s=><View key={s.id} style={ui.box}><Section>{s.name}</Section>
    {s.formulas.filter(f=>r.sourceRecipe(s,f)||r.pricingStages(f)).map(f=><Tile key={f.id} title={f.name} detail="Calculer les prix par âge" onPress={()=>nav('feed-price-edit',s.id,f.id)}/>)}
    {r.localPriceFormulas(state,s.id).filter(x=>x.bandId===route.bandId&&x.orgId===route.orgId&&x.farmId===route.farmId&&!s.formulas.some(y=>y.origin&&r.targetKey(y.origin)===r.targetKey(x)&&y.origin.ruleId===x.ruleId)).map(x=><Tile key={r.targetKey(x)+x.ruleId} title={x.name} detail="Ancienne formule de cette bande : prix au sac" onPress={()=>{const id=key();save(z=>r.importLocalFormula(z,s.id,x,id),()=>nav('feed-price-edit',s.id,id));}}/>)}
    <Action mode="outline" label="Créer une formule" onPress={()=>nav('feed-recipe-edit',s.id)}/>
   </View>)}
   {!collection.length&&<Text style={ui.muted}>Créez d’abord un magasin pour ajouter une formule.</Text>}
   <Action mode="outline" label="Créer un magasin" onPress={()=>nav('feed-store-add')}/>{err}
  </>;
  const source=approved.find(x=>x.id===route.subject),tariff=source?.tariffs?.find(t=>t.id===route.itemId);
  if(!tariff)return <Intro title="Tarif indisponible"/>;
  if(route.name==='feed-context-linked-ingredients')return <><Intro title="Prix des ingrédients" kicker={source.title+' / Tarif '+tariff.code}/><TariffIngredients tariff={tariff}/></>;
  return <><Intro title={'Tarif '+tariff.code+' · '+tariff.formulaName} kicker={context} caption={source.title+' · Date de référence du tarif : '+tariff.effectiveDate}/>
   <TariffAmounts tariff={tariff}/>
   <Action mode="outline" label="Voir les prix des ingrédients" onPress={()=>nav('feed-context-linked-ingredients',source.id,tariff.id)}/>
   <Field label="Date d’effet pour cette bande" value={when} onChangeText={setWhen} maxLength={10}/>
   <Text style={ui.muted}>Date libre, même antérieure au tarif. Seule cette bande est concernée, à partir de la date choisie jusqu’au tarif suivant.</Text>
    {route.date&&when>route.date&&<Text style={ui.note}>Le rapport du {route.date} est antérieur à cette date : il ne sera pas valorisé par cette application.</Text>}
   {err}<Action label="Appliquer ce tarif à cette bande" disabled={busy} onPress={()=>save(s=>linked.attachTariff(s,route,source.id,tariff.id,when),()=>go({name:'expense-feed',orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},{replace:true}))}/>
  </>;
 }
 if(route.name==='feed-stores')
  return <><Intro title="Mes magasins" caption="Créez les recettes et les tarifs ici, même si vous ne suivez aucun stock."/>
    <Action label="Créer un magasin" onPress={()=>nav('feed-store-add')}/>
    {collection.map(x=><Tile key={x.id} title={x.name} detail={x.formulas.length+' formule(s) ou tarif(s)'} onPress={()=>nav('feed-store',x.id)}/>)}
  </>;
 if(route.name==='feed-store-add')
  return <><Intro title="Nouveau magasin"/><Field label="Nom du magasin" value={name} onChangeText={setName} maxLength={90}/>
   {err}<Action label="Créer le magasin" disabled={busy} onPress={()=>{const id=key();save(s=>m.create(s,{id,name}),()=>go({...route,name:route.bandId?'feed-context-new':'feed-store',subject:id},{replace:true}));}}/></>;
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
     {(b.datedFeedTariffs??[]).filter(t=>t.storeId===store.id).slice().reverse().map((t,i)=><Tile key={t.id+'/'+t.from+'/'+i} title={'Tarif '+t.code+' · '+t.formulaName} detail={t.from+' · '+t.totals.map(x=>x.name+' : '+cash(x.amount)).join(' ; ')} onPress={()=>b.archived?nav('feed-price-history',store.id,t.id):go({name:'feed-price-history',subject:store.id,itemId:t.id,orgId:f.orgId,farmId:f.farmId,bandId:b.id,associationDate:t.from})}/>)}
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
