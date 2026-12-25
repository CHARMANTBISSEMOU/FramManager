import React,{useState} from 'react';
import { View } from 'react-native';
import { Text } from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,Toggle,ui} from '../access/chrome';
import TariffGrid from './TariffGrid';
const r=require('./recipes.cjs'),access=require('../access/model.cjs');
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const format=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const kg=x=>format.format(x)+' kg';
const bags=x=>format.format(x)+' sac'+(x>1?'s':'')+' de 50 kg';
const unit=x=>x===1?'1 kg':'un sac de '+kg(x);
const cash=x=>x==null?'Prix à compléter':format.format(x)+' FCFA / sac';
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const stage=()=>({id:uid(),name:'',from:'',to:'',open:false,quantities:{}});
const unpack=(x)=>x?{ingredients:x.ingredients.map(i=>({...i,packKg:i.packKg==null?'':String(i.packKg)})),
 stages:x.stages.map(s=>({...s,from:String(s.from),to:s.to===null?'':String(s.to),open:s.to===null,quantities:Object.fromEntries(Object.entries(s.quantities).map(([k,v])=>[k,v>0?String(v):'']))}))}:{ingredients:[],stages:[]};
const sum=(x,ingredients)=>ingredients.reduce((n,i)=>{
 const q=String(x.quantities[i.id]??'').trim().replace(/[ \u202f\u00a0]/g,'').replace(',','.');
 return n+(/^\d+(\.\d{0,3})?$/.test(q)&&Number(q)<=1e9?Number(q):0);
},0);
const range=x=>'Jour '+x.from+(x.to===null?' jusqu’à la fin':' à '+x.to);
const patch=(rows,id,delta)=>rows.map(x=>x.id===id?{...x,...delta}:x);
export function TariffAmounts({tariff}){
 return <><Section>Prix du sac de 50 kg par âge</Section>
  {tariff.totals.map(t=><Tile key={t.id} title={t.name+' · '+cash(t.amount)} detail={range(t)}/>)}
 </>;
}
export function TariffIngredients({tariff}){
 return <>{(tariff.inputs??[]).map(i=><Tile key={i.id} title={i.name} detail={i.amount==null?'Non renseigné':format.format(i.amount)+' FCFA pour '+unit(i.packKg)}/>)}
  {!tariff.inputs?.length&&<Text style={ui.muted}>La composition en ingrédients n’est pas renseignée pour ce tarif.</Text>}
 </>;
}
export default function RecipeScreens({state,route,store,save,go,back,err,busy}){
 const nav=(name,itemId)=>go({...route,name,subject:store.id,itemId});
 const formula=store.formulas.find(f=>f.id===route.itemId);
 const [initial]=useState(()=>unpack(r.sourceRecipe(store,formula)));
 const [formulaId]=useState(()=>formula?.id??uid()),[title,setTitle]=useState(formula?.name??'');
 const [ingredients,setIngredients]=useState(initial.ingredients),[stages,setStages]=useState(initial.stages),[opened,setOpened]=useState(null);
 const [initialTariff]=useState(()=>route.name==='feed-price-edit'?r.initialTariffDraft(store,formula,route.date??localToday()):{prices:{},sources:{},previous:null});
 const [prices,setPrices]=useState(()=>r.pricingStages(formula)?r.priceStageDraft(store,formula):initialTariff.prices),[company,setCompany]=useState(()=>route.orgId?[route.orgId]:[]),[selected,setSelected]=useState(()=>route.bandId?[r.targetKey(route)]:[]),[when,setWhen]=useState(()=>route.date??localToday());
 const [review,setReview]=useState(false),[tariffId]=useState(uid),[localError,setLocalError]=useState('');
 const check=(list,key)=>list.includes(key);
 const toggle=(list,key)=>check(list,key)?list.filter(x=>x!==key):[...list,key];
 const recipe=r.sourceRecipe(store,formula);
 const [applyDate,setApplyDate]=useState(()=>{
  const org=access.orgOf(state,route.orgId),band=org?.farms.find(f=>f.id===route.farmId)?.bands.find(b=>b.id===route.bandId);
  return r.applicationDate(band,store.id,store.tariffs?.find(t=>t.id===route.itemId),route.date??route.associationDate,localToday());
 });
 function ensureDraft(fn){setLocalError('');try{return fn();}catch(e){setLocalError(e.message);}}
 if(route.name==='feed-recipe-list'||route.name==='feed-price-list'){
  const pricing=route.name==='feed-price-list',records=store.formulas.filter(x=>pricing?(r.sourceRecipe(store,x)||r.pricingStages(x)):!r.pricingStages(x));
  return <><Intro kicker={store.name} title={pricing?'Mettre à jour les prix':'Modifier une formule'} caption={pricing?'Choisissez la recette à tarifer.':'Choisissez la recette à modifier.'}/>
   {records.map(f=><Tile key={f.id} title={f.name} detail={(r.pricingStages(f)?.length??r.sourceRecipe(store,f)?.stages.length??0)+' âge(s)'+(r.pricingStages(f)?' · Prix au sac':'')} onPress={()=>nav(pricing?'feed-price-edit':'feed-recipe-edit',f.id)}/>)}
   {pricing&&r.localPriceFormulas(state,store.id).filter(x=>!store.formulas.some(y=>y.origin&&r.targetKey(y.origin)===r.targetKey(x)&&y.origin.ruleId===x.ruleId)).map(x=><Tile key={r.targetKey(x)+x.ruleId} title={x.name+' · '+x.bandName} detail="Ancienne formule de bande : prix au sac par âge" onPress={()=>{const id=uid();save(s=>r.importLocalFormula(s,store.id,x,id),()=>nav('feed-price-edit',id));}}/>)}
   {!records.length&&<Text style={ui.muted}>Aucune formule à sélectionner.</Text>}
   <Action mode="outline" label="Créer une formule" onPress={()=>nav('feed-recipe-edit')}/>
  </>;
 }
 if(route.name==='feed-price-ingredients'){
  const tariff=store.tariffs?.find(t=>t.id===route.itemId);
  return tariff?<><Intro title="Prix des ingrédients" kicker={store.name+' / Tarif '+tariff.code} caption={tariff.formulaName+' · '+tariff.effectiveDate}/><TariffIngredients tariff={tariff}/></>:<Intro title="Tarif indisponible"/>;
 }
 if(route.name==='feed-price-history'){
  const tariff=store.tariffs?.find(x=>x.id===route.itemId);
  if(!tariff)return <><Intro kicker={store.name} title="Historique des tarifs"/>
   {!!store.tariffs?.length&&<TariffGrid tariffs={store.tariffs} onOpen={id=>nav('feed-price-history',id)}/>}
   {!store.tariffs?.length&&<Text style={ui.muted}>Aucun tarif enregistré.</Text>}
  </>;
  return <><Intro kicker={store.name} title={'Tarif '+tariff.code+' · '+tariff.formulaName} caption={'Date de référence du tarif : '+tariff.effectiveDate}/>
   <TariffAmounts tariff={tariff}/>
   <Action mode="outline" label="Voir les prix des ingrédients" onPress={()=>nav('feed-price-ingredients',tariff.id)}/>
   <Text style={ui.muted}>Ce tarif reste dans l’historique. Un nouveau tarif ne modifie que les bandes que vous choisirez.</Text>
   {route.bandId&&<><Field label="Date d’effet pour cette bande" value={applyDate} onChangeText={setApplyDate} maxLength={10}/>
    <Text style={ui.muted}>Date libre, même antérieure au tarif. Seule cette bande est concernée, à partir de la date choisie jusqu’au tarif suivant.</Text>
    {route.date&&applyDate>route.date&&<Text style={ui.note}>Le rapport du {route.date} est antérieur à cette date : il ne sera pas valorisé par cette application.</Text>}
    {err}<Action label="Appliquer ce tarif à cette bande" disabled={busy} onPress={()=>save(s=>r.applySavedTariff(s,store.id,tariff.id,applyDate,[route]),()=>go({name:'expense-feed',orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},{replace:true}))}/></>}
   {!route.bandId&&<Action mode="outline" label="Appliquer ce tarif existant" onPress={()=>nav('feed-price-apply',tariff.id)}/>}
   {!route.bandId&&store.formulas.some(f=>f.id===tariff.formulaId)&&<Action label="Préparer un nouveau tarif" onPress={()=>nav('feed-price-edit',tariff.formulaId)}/>}
  </>;
 }
 if(route.name==='feed-price-apply'){
  const tariff=store.tariffs?.find(t=>t.id===route.itemId);
  if(!tariff)return <Intro title="Tarif indisponible"/>;
  const orgs=r.eligible(state);
  const all=orgs.flatMap(o=>o.farms.flatMap(f=>f.bands.map(b=>({orgId:o.id,farmId:f.id,bandId:b.id}))));
  const targets=all.filter(t=>selected.includes(r.targetKey(t)));
  return <><Intro title={'Appliquer le tarif '+tariff.code} kicker={tariff.formulaName} caption="Choisissez seulement les bandes concernées. Les rapports à partir de la date choisie seront recalculés."/>
   {orgs.map(o=><View key={o.id} style={ui.box}><Tile title={o.name} onPress={()=>setCompany(xs=>toggle(xs,o.id))}/>
    {company.includes(o.id)&&o.farms.map(f=><View key={f.id} style={{gap:4}}><Text style={ui.tileTitle}>{f.name}</Text>
     {f.bands.map(b=>{const k=r.targetKey({orgId:o.id,farmId:f.id,bandId:b.id});return <Toggle key={k} title={b.name} value={selected.includes(k)} onChange={()=>setSelected(xs=>toggle(xs,k))}/>;})}
    </View>)}</View>)}
   <Field label="Date d’effet (AAAA-MM-JJ)" value={applyDate} onChangeText={setApplyDate} maxLength={10}/>
   <Text style={ui.muted}>La date d’application peut être antérieure au {tariff.effectiveDate}. Le tarif enregistré et les autres bandes restent inchangés.</Text>
   {err}<Action label={'Appliquer à '+targets.length+' bande(s)'} disabled={busy||!targets.length} onPress={()=>save(s=>r.applySavedTariff(s,store.id,tariff.id,applyDate,targets),back)}/>
  </>;
 }
 if(route.name==='feed-recipe-edit'){
  const conflicts=r.ageConflicts(stages);
  return <><Intro kicker={store.name} title={formula?'Modifier la formule':'Nouvelle formule alimentaire'} caption="Une liste d’ingrédients, des quantités par âge. Un sac d’aliment fini pèse 50 kg."/>
   <Field label="Nom de la formule" value={title} onChangeText={setTitle} maxLength={90}/>
   <Section>Ingrédients de la formule</Section>
   {ingredients.map((i,index)=><View key={i.id} style={ui.box}>
    <Field label={'Ingrédient '+(index+1)} value={i.name} onChangeText={name=>setIngredients(old=>patch(old,i.id,{name}))} maxLength={90}/>
    <Toggle title="Acheté au sac" value={i.packKg!=='1'} detail={i.packKg==='1'?'Le prix sera saisi pour 1 kg.':undefined} onChange={yes=>setIngredients(old=>patch(old,i.id,{packKg:yes?'':'1'}))}/>
    {i.packKg!=='1'&&<Field label="Poids du sac acheté (kg)" value={i.packKg} onChangeText={packKg=>setIngredients(old=>patch(old,i.id,{packKg}))} keyboardType="decimal-pad"/>}
    <Action compact mode="quiet" label="Retirer cet ingrédient" onPress={()=>setIngredients(old=>old.filter(x=>x.id!==i.id))}/>
   </View>)}
   <Action mode="outline" label="＋ Ajouter un ingrédient" onPress={()=>setIngredients(old=>[...old,{id:uid(),name:'',packKg:'1'}])}/>
   <Section>Âges et quantités</Section>
   {stages.map((s,index)=><View key={s.id} style={ui.box}>
    <Tile title={s.name||'Âge '+(index+1)} detail={kg(sum(s,ingredients))+' · '+bags(sum(s,ingredients)/50)+(conflicts.some(c=>c.left===s.id||c.right===s.id)?' · Chevauchement':'')} onPress={()=>setOpened(opened===s.id?null:s.id)}/>
    {opened===s.id&&<>
     <Field label="Nom de l’âge" value={s.name} onChangeText={name=>setStages(xs=>patch(xs,s.id,{name}))} maxLength={90}/>
     <View style={ui.row}><View style={{flex:1}}><Field label="Premier jour" value={s.from} onChangeText={from=>setStages(xs=>patch(xs,s.id,{from}))} keyboardType="number-pad"/></View>
     {!s.open&&<View style={{flex:1}}><Field label="Dernier jour" value={s.to} onChangeText={to=>setStages(xs=>patch(xs,s.id,{to}))} keyboardType="number-pad"/></View>}</View>
     <Toggle title="Jusqu’à la fin" value={s.open} onChange={open=>setStages(xs=>patch(xs,s.id,{open}))}/>
     <Text style={ui.muted}>Laissez vide si l’ingrédient n’est pas utilisé à cet âge.</Text>
     {ingredients.map((i,j)=><View key={i.id} style={ui.row}>
      <Text style={[ui.fieldLabel,{flex:1}]}>{i.name||'Ingrédient '+(j+1)}</Text>
      <View style={{flex:1}}><Field label="Quantité (kg)" value={s.quantities[i.id]??''} onChangeText={q=>setStages(xs=>xs.map(x=>x.id===s.id?{...x,quantities:{...x.quantities,[i.id]:q}}:x))} keyboardType="decimal-pad"/></View>
     </View>)}
     <View style={ui.moneyRow} accessibilityLiveRegion="polite">
      <Text style={ui.fieldLabel}>Total saisi</Text>
      <Text style={ui.tileTitle}>{kg(sum(s,ingredients))} · {bags(sum(s,ingredients)/50)}</Text>
     </View>
     <Action compact mode="quiet" label="Retirer cet âge" onPress={()=>setStages(xs=>xs.filter(x=>x.id!==s.id))}/>
    </>}
   </View>)}
   {conflicts.slice(0,5).map(c=><Text key={c.left+'/'+c.right} style={ui.error} accessibilityRole="alert">{c.message}</Text>)}
   {conflicts.length>5&&<Text style={ui.error}>{conflicts.length-5} autres chevauchements à corriger.</Text>}
   <Action mode="outline" label="＋ Ajouter un âge" onPress={()=>{const x=stage();setStages(xs=>[...xs,x]);setOpened(x.id);}}/>
   {!!localError&&<Text style={ui.error} accessibilityRole="alert">{localError}</Text>}{err}
   <Action label="Enregistrer la formule" disabled={busy} onPress={()=>ensureDraft(()=>{
    if(stages.some(x=>!x.open&&!x.to.trim()))throw Error('Renseignez le dernier jour ou choisissez Jusqu’à la fin.');
    const input={id:formulaId,name:title,ingredients,stages:stages.map(x=>({...x,to:x.open?'':x.to}))};
    r.parseRecipe(input);return save(s=>r.saveRecipe(s,store.id,input),back);
   })}/>
  </>;
 }
 if(!recipe&&!r.pricingStages(formula))return <Intro title="Formule indisponible"/>;
 const orgs=r.eligible(state).filter(o=>!route.bandId||o.id===route.orgId).map(o=>route.bandId?{...o,farms:o.farms.filter(f=>f.id===route.farmId).map(f=>({...f,bands:f.bands.filter(b=>b.id===route.bandId)}))}:o);
 const target=(o,f,b)=>({orgId:o.id,farmId:f.id,bandId:b.id});
 const allTargets=orgs.filter(o=>company.includes(o.id)).flatMap(o=>o.farms.flatMap(f=>f.bands.map(b=>target(o,f,b))));
 const targets=allTargets.filter(t=>selected.includes(r.targetKey(t)));
 const previewScope=targets.map(t=>{
  const o=access.orgOf(state,t.orgId),f=o?.farms.find(x=>x.id===t.farmId),b=f?.bands.find(x=>x.id===t.bandId);
  const dated=Object.values(b?.reports??{}).filter(x=>x.sacks>0).map(x=>x.date).sort();
  return {name:b?.name,arrival:b?.arrivalDate,first:dated[0],last:dated.at(-1),count:dated.filter(d=>d>=when).length};
 });
 const changed=fn=>{setReview(false);setLocalError('');fn();};
 let preview;try{preview=r.pricingStages(formula)?r.valuePriceStages(formula,prices):r.valueRecipe(recipe,prices);}catch{}
 const chooseCompany=o=>changed(()=>{
  const next=toggle(company,o.id);setCompany(next);
  if(!next.includes(o.id)){const keys=o.farms.flatMap(f=>f.bands.map(b=>r.targetKey(target(o,f,b))));setSelected(old=>old.filter(k=>!keys.includes(k)));}
 });
 const chooseFarm=(o,f)=>changed(()=>{
  const keys=f.bands.map(b=>r.targetKey(target(o,f,b)));
  setSelected(old=>keys.every(k=>old.includes(k))?old.filter(k=>!keys.includes(k)):Array.from(new Set([...old,...keys])));
 });
 return <><Intro title="Mettre à jour les prix" kicker={store.name+' / '+formula.name} caption="Modifiez les prix d'achat par ingrédient ; les champs inconnus peuvent rester vides."/>
  {initialTariff.previous?<Tile tint title={'Prix repris du tarif '+initialTariff.previous.code} detail={'Date d’effet : '+initialTariff.previous.effectiveDate+'. Modifiables sans modifier ce tarif.'}/>:<Text style={ui.muted}>Premier tarif : les prix d’achat ou d’inventaire connus sont proposés si disponibles.</Text>}
  <Section>Coût du sac de 50 kg par âge</Section>
  {preview?preview.totals.map(t=><Tile key={t.id} title={t.name+' · '+cash(t.amount)} detail={range(t)+(!t.missing.length?'':' · À renseigner : '+t.missing.join(', '))}/>):
   <Text style={ui.muted}>Vérifiez les prix et les unités d’achat.</Text>}
  <Section>{r.pricingStages(formula)?'Prix au sac par âge':'Prix des ingrédients'}</Section>
  {r.pricingStages(formula)?.map(t=><Field key={t.id} label={t.name+' · FCFA / sac'} value={prices[t.id]??''} onChangeText={v=>changed(()=>setPrices(old=>({...old,[t.id]:v})))} keyboardType="number-pad"/>)}
  {(recipe?.ingredients??[]).map(i=>{
   const old=initialTariff.sources[i.id],v=initialTariff.prices[i.id];
   const hint=old?.kind==='tariff'?'Ancien prix : '+format.format(Number(v))+' FCFA (tarif '+old.code+')':old?.kind==='missing'?'Ancien prix non renseigné':old?.kind==='changed'?'Ingrédient ou conditionnement modifié : vérifiez le prix':old?'Prix de référence '+(old.kind==='purchase'?'de l’achat':old.kind==='inventory'?'de l’inventaire':'enregistré')+' du '+old.date+(old.rounded?' (arrondi au FCFA)':''):'Aucun ancien prix connu';
   return <View key={i.id} style={ui.box}><Field label={i.name+' · FCFA pour '+(i.packKg?unit(i.packKg):'une unité à définir')} value={prices[i.id]??''}
    onChangeText={v=>changed(()=>setPrices(old=>({...old,[i.id]:v})))} keyboardType="number-pad"/><Text style={ui.muted}>{hint}</Text></View>;
  })}
  <Section>Destination du tarif</Section>
  {route.bandId&&<Text style={ui.note}>Votre bande est déjà cochée. Ce tarif ne sera appliqué qu’à {previewScope[0]?.name??'la bande sélectionnée'}.</Text>}
  {!route.bandId&&<>{!!orgs.length&&<Action compact mode="quiet" label={company.length===orgs.length?'Tout désélectionner':'Sélectionner toutes les entreprises'}
   onPress={()=>changed(()=>{setCompany(company.length===orgs.length?[]:orgs.map(o=>o.id));setSelected([]);})}/>}
  {orgs.map(o=><View key={o.id} style={ui.box}>
   <Toggle title={o.name} value={check(company,o.id)} onChange={()=>chooseCompany(o)}/>
   {check(company,o.id)&&o.farms.map(f=><View key={f.id} style={{gap:6,paddingLeft:8}}>
    {f.bands.length>0?<Toggle title={f.name+' · Toutes les bandes'} value={f.bands.every(b=>check(selected,r.targetKey(target(o,f,b))))} onChange={()=>chooseFarm(o,f)}/>:<Text style={ui.muted}>{f.name} · Aucune bande accessible</Text>}
    {f.bands.map(b=>{const k=r.targetKey(target(o,f,b));return <View key={b.id} style={{paddingLeft:12}}>
     <Toggle title={b.name} value={check(selected,k)} onChange={()=>changed(()=>setSelected(xs=>toggle(xs,k)))}/>
    </View>;})}
   </View>)}
  </View>)}</>}
  <Field label="Date d’effet du tarif (AAAA-MM-JJ)" value={when} onChangeText={d=>changed(()=>setWhen(d))} maxLength={10}/>
  {previewScope.map((p,i)=><Text key={i} style={ui.muted}>{p.name} · arrivée {p.arrival}{p.first?' · rapports '+p.first+' au '+p.last+' · '+p.count+' consommation(s) à partir de cette date':' · aucun rapport d’aliment'}{p.last&&when>p.last?' (date après la dernière consommation)':''}</Text>)}
  {!!localError&&<Text style={ui.error} accessibilityRole="alert">{localError}</Text>}{err}
  {!review?<Action label="Vérifier le tarif" onPress={()=>ensureDraft(()=>{
   if(route.bandId&&targets.length!==1)throw Error('Bande indisponible.');
   r.saveTariff(state,store.id,{id:tariffId,formulaId:formula.id,prices,effectiveDate:when,targets});setReview(true);
  })}/>:<><Tile tint title={targets.length?targets.length+' bande(s) concernée(s)':'Tarif conservé dans l’historique seulement'}
   detail={'À partir du '+when+' inclus. Les consommations antérieures gardent leur prix ; celles à partir de cette date suivent ce tarif, jusqu’au suivant. Les corrections manuelles explicites restent prioritaires.'}/>
   <Action label={targets.length?'Confirmer et appliquer':'Enregistrer sans appliquer'} disabled={busy}
    onPress={()=>save(s=>r.saveTariff(s,store.id,{id:tariffId,formulaId:formula.id,prices,effectiveDate:when,targets}),()=>go(route.bandId?{name:'expense-feed',orgId:route.orgId,farmId:route.farmId,bandId:route.bandId}:{...route,name:'feed-price-history',subject:store.id,itemId:tariffId},{replace:true}))}/>
  </>}
 </>;
}
