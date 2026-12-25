'use strict';
const a=require('../access/model.cjs');
const need=(check,message)=>{if(!check)throw Error(message);};
const text=v=>String(v??'').trim();
const clean=v=>text(v).toLocaleLowerCase('fr').normalize('NFC');
const name=v=>{const n=text(v);need(n.length>=2&&n.length<=90,'Indiquez un nom de 2 à 90 caractères.');return n;};
const id=v=>{need(typeof v==='string'&&/^[\w-]{1,90}$/.test(v),'Identifiant invalide.');return v;};
const number=(v,optional=false)=>{
 const raw=text(v).replace(/[ \u202f\u00a0]/g,'').replace(',','.');
 if(!raw&&optional)return null;
 need(/^\d+(\.\d{1,3})?$/.test(raw)&&Number(raw)<=1e9,'Vérifiez la quantité ou le prix.');
 return Number(raw);
};
const day=v=>{const n=number(v);need(Number.isInteger(n)&&n>=1&&n<=3650,'Vérifiez les âges en jours.');return n;};
const date=v=>{const d=new Date(String(v)+'T00:00:00Z');need(Number.isFinite(+d)&&d.toISOString().slice(0,10)===v,'Saisissez une date valide (AAAA-MM-JJ).');return v;};
const kg=(stage)=>Math.round(Object.values(stage.quantities).reduce((s,x)=>s+x,0)*1000)/1000;
const resolveStore=(s,storeId)=>{const x=(s.feedStores??[]).find(x=>x.id===storeId&&s.session&&x.owner===s.session);need(x,'Magasin indisponible.');return x;};
const patchStore=(s,store)=>({...s,feedStores:s.feedStores.map(x=>x.id===store.id?store:x)});
function sourceRecipe(store,formula){
 if(!formula)return null;
 if(formula.recipe)return formula.recipe;
 const legacy=formula.versions?.at(-1);
 if(!legacy||legacy.direct!=null||!legacy.rows.length)return null;
 // An old non-kg quantity has no defensible mass: leave it for the user to fill.
 const ingredients=legacy.rows.map(row=>{
  const i=store.ingredients.find(x=>x.id===row.ingredientId);
  return {id:row.ingredientId,name:i?.name??row.ingredientId,packKg:i?.unit==='kg'?1:null};
 });
 const quantities=Object.fromEntries(legacy.rows.filter(row=>ingredients.find(x=>x.id===row.ingredientId).packKg===1).map(row=>[row.ingredientId,row.quantity]));
 return {ingredients,stages:[{id:'legacy',name:'Aliment',from:1,to:null,quantities}]};
}
function ageConflicts(stages){
 const cleanDay=v=>/^\d+$/.test(text(v))&&Number(v)>=1&&Number(v)<=3650?Number(v):null;
 const rows=stages.map((x,i)=>{const from=cleanDay(x.from),
  to=x.open===true||x.to===null?Infinity:cleanDay(x.to);
  return {id:x.id,name:text(x.name)||'Âge '+(i+1),from,to};
 }).filter(x=>x.from!==null&&x.to!==null&&x.to>=x.from);
 const format=x=>x.name+' (J'+x.from+(x.to===Infinity?' jusqu’à la fin':' à J'+x.to)+')';
 const conflicts=[];
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  const a=rows[i],b=rows[j],start=Math.max(a.from,b.from),end=Math.min(a.to,b.to);
  if(start>end)continue;
  const when=start===end?'au jour '+start:end===Infinity?'à partir du jour '+start:'du jour '+start+' au jour '+end;
  conflicts.push({left:a.id,right:b.id,start,end,message:format(a)+' et '+format(b)+' se chevauchent '+when+'.'});
 }
 return conflicts;
}
function parseRecipe(input){
 need(input.ingredients?.length>=1&&input.ingredients.length<=100,'Ajoutez au moins un ingrédient.');
 const seen=new Set(),ids=new Set();
 const ingredients=input.ingredients.map(row=>{
  const ingredient={id:id(row.id),name:name(row.name),packKg:number(row.packKg)};
  need(ingredient.packKg>0,'Le poids de l’unité d’achat doit être supérieur à zéro.');
  need(!seen.has(clean(ingredient.name))&&!ids.has(ingredient.id),'Un ingrédient ne doit figurer qu’une fois.');
  seen.add(clean(ingredient.name));ids.add(ingredient.id);return ingredient;
 });
 need(input.stages?.length>=1&&input.stages.length<=40,'Ajoutez au moins un âge.');
 const stageIds=new Set(),stages=input.stages.map(stage=>{
  const stageId=id(stage.id);need(!stageIds.has(stageId),'Âge en double.');stageIds.add(stageId);
  const from=day(stage.from),to=text(stage.to)?day(stage.to):null;
  need(to===null||to>=from,'Le dernier jour doit être après le premier.');
  const quantities=Object.fromEntries(ingredients.map(i=>[i.id,number(stage.quantities?.[i.id],true)??0]));
  const out={id:stageId,name:name(stage.name),from,to,quantities};
  need(kg(out)>0,'Indiquez au moins une quantité pour '+out.name+'.');return out;
 }).sort((x,y)=>x.from-y.from);
 const clashes=ageConflicts(stages);
 need(!clashes.length,clashes[0]?.message);
 return {ingredients,stages};
}
function saveRecipe(s,storeId,input){
 const store=resolveStore(s,storeId),formulaId=id(input.id),title=name(input.name);
 const old=store.formulas.find(x=>x.id===formulaId);
 need(!store.formulas.some(x=>x.id!==formulaId&&clean(x.name)===clean(title)),'Cette formule existe déjà.');
 const recipe=parseRecipe(input),row={id:formulaId,name:title,versions:old?.versions??[],recipe};
 return patchStore(s,{...store,formulas:old?store.formulas.map(x=>x===old?row:x):[...store.formulas,row]});
}
// A draft is independent of saved tariffs. Reuse only compatible purchase units.
function initialTariffDraft(store,formula,when){
 const recipe=sourceRecipe(store,formula);
 const previous=(store.tariffs??[]).filter(t=>t.formulaId===formula?.id).reduce((a,b)=>!a||b.code>=a.code?b:a,null);
 const prices={},sources={};
 if(!recipe)return {prices,sources,previous};
 const ops=require('../storeOps/model.cjs');
 for(const i of recipe.ingredients){
  prices[i.id]='';
  const old=previous?.inputs?.find(p=>p.id===i.id);
  if(old){
   if(old.packKg===i.packKg&&clean(old.name)===clean(i.name)){
    if(Number.isInteger(old.amount)&&old.amount>=0){prices[i.id]=String(old.amount);sources[i.id]={kind:'tariff',code:previous.code,date:previous.effectiveDate};}
    else sources[i.id]={kind:'missing',code:previous.code};
   }else sources[i.id]={kind:'changed'};
   continue;
  }
  if(!(i.packKg>0))continue;
  const item=ops.recipeStockItem(store,i);
  const valuation=item?ops.lastValuation(store,item.id,when):null;
  if(valuation&&Number.isFinite(valuation.unitPrice)&&valuation.unitPrice>=0&&valuation.unitPrice<=1e9){
   const amount=Math.round(valuation.unitPrice);
   prices[i.id]=String(amount);
   sources[i.id]={kind:valuation.kind==='count'?'inventory':'purchase',date:valuation.date,rounded:amount!==valuation.unitPrice};
   continue;
  }
  const legacy=(store.ingredients??[]).find(x=>x.id===i.id&&clean(x.name)===clean(i.name)&&(x.unit==='kg'?1:x.packKg)===i.packKg);
  const historical=(legacy?.prices??[]).filter(x=>x.effectiveDate<=when).reduce((a,b)=>!a||b.effectiveDate>=a.effectiveDate?b:a,null);
  if(historical&&Number.isInteger(historical.amount)&&historical.amount>=0){
   prices[i.id]=String(historical.amount);sources[i.id]={kind:'legacy',date:historical.effectiveDate};
  }
 }
 return {prices,sources,previous};
}
function valueRecipe(recipe,prices){
 const inputs=recipe.ingredients.map(i=>{
  const amount=number(prices?.[i.id],true);
  need(amount===null||Number.isInteger(amount),'Saisissez les prix en FCFA entiers.');
  need(amount===null||i.packKg>0,'Indiquez le poids de l’unité d’achat de '+i.name+'.');
  return {...i,amount};
 });
 const totals=recipe.stages.map(stage=>{
  const mass=kg(stage),missing=[];
  let total=0;
  for(const i of inputs){
   const used=stage.quantities[i.id]??0;
   if(!used)continue;
   if(i.amount===null||!i.packKg)missing.push(i.name);
   else total+=used*i.amount/i.packKg;
  }
  const amount=mass>0?Math.round(total*50/mass):null;
  return {id:stage.id,name:stage.name,from:stage.from,to:stage.to,kg:mass,bags:mass/50,amount:!missing.length&&Number.isSafeInteger(amount)?amount:null,missing};
 });
 return {inputs,totals};
}
function eligible(s){
 return a.companies(s).filter(o=>a.can(o,s.session,'band.manage')).map(o=>({
  id:o.id,name:o.name,farms:o.farms.filter(f=>a.canFarm(o,s.session,f)).map(f=>({
   id:f.id,name:f.name,bands:f.bands.filter(b=>a.canBand(o,s.session,f,b)&&!b.archived).map(b=>({id:b.id,name:b.name})),
  })),
 }));
}
const targetKey=t=>JSON.stringify([t.orgId,t.farmId,t.bandId]);
// A legacy band formula defines sack prices, not ingredient quantities. Keep that distinction.
function linkedFarmRows(s,storeId){
 const links=(s.moduleLinkRequests??[]).filter(x=>x.kind==='feed'&&x.status==='accepted'&&x.source.storeId===storeId);
 return a.companies(s).filter(o=>a.can(o,s.session,'band.expenses')||a.can(o,s.session,'band.manage')).flatMap(o=>o.farms.filter(f=>a.canFarm(o,s.session,f)).flatMap(f=>{
  const bands=f.bands.filter(b=>a.canBand(o,s.session,f,b));
  const linked=links.some(x=>x.target.orgId===o.id&&(!x.target.farmId||x.target.farmId===f.id))
   ||bands.some(b=>[...(b.datedFeedTariffs??[]),...(b.sharedFeed??[])].some(x=>x.storeId===storeId));
  return linked?[{orgId:o.id,orgName:o.name,farmId:f.id,farmName:f.name,bands}]:[];
 }));
}
function localPriceFormulas(s,storeId){
 return linkedFarmRows(s,storeId).flatMap(f=>f.bands.flatMap(b=>(b.feedChanges??[]).filter(x=>x.stages?.length).map(rule=>({
  orgId:f.orgId,farmId:f.farmId,bandId:b.id,bandName:b.name,ruleId:rule.id,name:rule.name,day:rule.day,
  stages:rule.stages.map((x,i)=>({id:'age-'+(i+1),name:'Âge '+(i+1),from:x.from,to:rule.stages[i+1]?rule.stages[i+1].from-1:null,amount:x.override??null}))
 }))));
}
function importLocalFormula(s,storeId,scope,formulaId){
 const store=resolveStore(s,storeId);
 const row=localPriceFormulas(s,storeId).find(x=>x.orgId===scope.orgId&&x.farmId===scope.farmId&&x.bandId===scope.bandId&&x.ruleId===scope.ruleId);
 need(row,'Formule de bande indisponible.');
 need(!store.formulas.some(x=>x.id===formulaId),'Cette formule existe déjà.');
 const existing=store.formulas.find(x=>x.origin&&targetKey(x.origin)===targetKey(scope)&&x.origin.ruleId===scope.ruleId);
 if(existing)return s;
 let title=row.name??'Aliment de bande';
 if(store.formulas.some(x=>clean(x.name)===clean(title)))title=(title.slice(0,60)+' · '+row.bandName).slice(0,90);
 return patchStore(s,{...store,formulas:[...store.formulas,{id:id(formulaId),name:title,versions:[],priceStages:row.stages,origin:{orgId:row.orgId,farmId:row.farmId,bandId:row.bandId,ruleId:row.ruleId}}]});
}
function pricingStages(formula){
 if(formula?.priceStages)return formula.priceStages;
 const direct=formula?.versions?.at(-1)?.direct;
 return direct!=null?[{id:'direct',name:'Tous les âges',from:1,to:null,amount:direct}]:null;
}
function priceStageDraft(store,formula){
 const previous=(store.tariffs??[]).filter(t=>t.formulaId===formula.id).at(-1);
 return Object.fromEntries(pricingStages(formula).map(x=>[x.id,String(previous?.totals.find(t=>t.id===x.id)?.amount??(previous?'':x.amount??''))]));
}
function valuePriceStages(formula,prices){
 return {inputs:[],totals:pricingStages(formula).map(x=>{
  const amount=number(prices?.[x.id],true);need(amount===null||Number.isInteger(amount),'Saisissez les prix en FCFA entiers.');
  return {...x,amount,missing:amount===null?[x.name]:[]};
 })};
}
function applyTariffToBand(s,b,store,tariff,effectiveDate){
 const link={id:tariff.id,code:tariff.code,storeId:store.id,storeName:store.name,formulaId:tariff.formulaId,formulaName:tariff.formulaName,from:effectiveDate,
  totals:tariff.totals.map(({id,name,from,to,amount})=>({id,name,from,to,amount}))};
 if((b.datedFeedTariffs??[]).some(x=>x.id===link.id&&x.storeId===link.storeId&&x.from===link.from))return b;
 const updated={...b,datedFeedTariffs:[...(b.datedFeedTariffs??[]),link]};
 if(b.feedCostMode==='manual'||!b.reports)return updated;
 const settings=require('../bandSettings/model.cjs'),reports={...b.reports};
 for(const [d,row] of Object.entries(reports)){
  if(d<effectiveDate||d<b.arrivalDate||row.sacks==null)continue;
  const age=Math.round((Date.parse(d+'T00:00:00Z')-Date.parse(b.arrivalDate+'T00:00:00Z'))/86400000)+1;
  const applied=settings.bandReference(s,updated,age,d);
  if(applied?.tariffId===tariff.id&&applied.storeId===store.id)reports[d]={...row,feedRate:applied};
 }
 return {...updated,reports};
}
// A tariff's reference date describes the price snapshot, not the band's start date.
function applicationDate(b,storeId,tariff,requested,fallback){
 if(requested)return requested;
 const existing=(b?.datedFeedTariffs??[]).filter(x=>x.storeId===storeId&&x.id===tariff?.id).map(x=>x.from).sort()[0];
 return existing??tariff?.effectiveDate??fallback;
}
function applySavedTariff(s,storeId,tariffId,effectiveDate,targets){
 const store=resolveStore(s,storeId),tariff=store.tariffs?.find(x=>x.id===tariffId);
 need(tariff,'Tarif indisponible.');
 date(effectiveDate);
 need(targets.length>0,'Choisissez au moins une bande.');
 let next=s;
 for(const t of targets)next=a.updateBand(next,t.orgId,t.farmId,t.bandId,b=>applyTariffToBand(next,b,store,tariff,effectiveDate));
 return next;
}
function saveTariff(s,storeId,input){
 const store=resolveStore(s,storeId),formula=store.formulas.find(x=>x.id===input.formulaId);
 need(formula,'Formule indisponible.');
 const recipe=sourceRecipe(store,formula);
 need(pricingStages(formula)||recipe?.ingredients.every(i=>i.packKg>0),'Vérifiez les unités d’achat dans la formule.');
 const {inputs,totals}=pricingStages(formula)?valuePriceStages(formula,input.prices):valueRecipe(recipe,input.prices);
 const effectiveDate=date(input.effectiveDate);
 const history=store.tariffs??[],tariffId=id(input.id);
 need(!history.some(x=>x.id===tariffId),'Ce tarif a déjà été enregistré.');
 const code=history.reduce((x,t)=>Math.max(x,t.code),0)+1;
 const targets=input.targets??[];
 need(Array.isArray(targets)&&targets.length<=1000,'Vérifiez les bandes sélectionnées.');
 const allowed=new Set(eligible(s).flatMap(o=>o.farms.flatMap(f=>f.bands.map(b=>targetKey({orgId:o.id,farmId:f.id,bandId:b.id})))));
 const seen=new Set();
 const chosen=targets.map(t=>{
  const k=targetKey(t);need(allowed.has(k)&&!seen.has(k),'Une bande sélectionnée n’est plus accessible.');seen.add(k);
  return {orgId:t.orgId,farmId:t.farmId,bandId:t.bandId};
 });
 const tariff={id:tariffId,code,formulaId:formula.id,formulaName:formula.name,effectiveDate,inputs,totals,targets:chosen};
 let next=patchStore(s,{...store,tariffs:[...history,tariff]});
 for(const t of chosen){
  next=a.updateBand(next,t.orgId,t.farmId,t.bandId,b=>applyTariffToBand(next,b,store,tariff,effectiveDate));
 }
 return next;
}
function bandTariff(b,when){
 const link=(b.datedFeedTariffs??[]).reduce((out,x)=>x.from<=when&&(!out||x.from>=out.from)?x:out,null);
 if(!link)return null;
 const age=Math.round((Date.parse(when+'T00:00:00Z')-Date.parse(b.arrivalDate+'T00:00:00Z'))/86400000)+1;
 if(age<1)return null;
 const stage=link.totals.find(x=>x.from<=age&&(x.to===null||x.to>=age));
 return {itemId:null,price:stage?.amount??null,source:'shared-store',tariffId:link.id,tariffCode:link.code,storeId:link.storeId,storeName:link.storeName,formulaId:link.formulaId,formulaName:link.formulaName,stageId:stage?.id??null,stageName:stage?.name??null};
}
module.exports={pricingStages,linkedFarmRows,localPriceFormulas,importLocalFormula,priceStageDraft,valuePriceStages,applyTariffToBand,applicationDate,applySavedTariff,initialTariffDraft,sourceRecipe,parseRecipe,saveRecipe,valueRecipe,eligible,saveTariff,targetKey,bandTariff,kg,ageConflicts};
