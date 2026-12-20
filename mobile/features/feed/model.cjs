'use strict';
const a=require('../access/model.cjs'),recipes=require('./recipes.cjs');
const stores=s=>s.feedStores??[];
const need=(condition,message)=>{if(!condition)throw new Error(message);};
const name=v=>{const x=String(v??'').trim();need(x.length>=2&&x.length<=90,'Indiquez un nom valide.');return x;};
const id=v=>{need(typeof v==='string'&&/^[\w-]{1,90}$/.test(v),'Identifiant invalide.');return v;};
const date=v=>{const d=new Date(String(v)+'T00:00:00Z');need(Number.isFinite(+d)&&d.toISOString().slice(0,10)===v,'Saisissez une date valide (AAAA-MM-JJ).');return v;};
function number(v,fraction=false,positive=false){
 const x=String(v??'').trim().replace(/[ \u202f\u00a0]/g,'').replace(',','.');
 const n=Number(x);
 need((fraction?/^\d+(\.\d{1,3})?$/:/^\d+$/).test(x)&&n<=1e9&&(!positive||n>0),'Vérifiez la quantité ou le prix.');
 return n;
}
const at=(rows,d)=>rows.reduce((best,x)=>x.effectiveDate<=d&&(!best||x.effectiveDate>=best.effectiveDate)?x:best,null);
const mine=s=>stores(s).filter(x=>x.owner===s.session&&Boolean(s.session));
function create(s,input){
 need(s.session,'Ouvrez votre espace local.');
 const store={id:id(input.id),name:name(input.name),owner:s.session,ingredients:[],formulas:[]};
 need(!stores(s).some(x=>x.id===store.id||(x.owner===s.session&&x.name.toLowerCase()===store.name.toLowerCase())),'Ce magasin existe déjà.');
 return {...s,feedStores:[...stores(s),store]};
}
function change(s,storeId,update){
 const store=mine(s).find(x=>x.id===storeId);
 need(store,'Vous ne pouvez pas modifier ce magasin.');
 return {...s,feedStores:stores(s).map(x=>x===store?update(x):x)};
}
function saveIngredient(s,storeId,input){
 return change(s,storeId,store=>{
  const ingredientId=id(input.id),title=name(input.name),unit=String(input.unit??'').trim();
  need(['kg','litre','unité','sac'].includes(unit),'Choisissez une unité.');
  const previous=store.ingredients.find(x=>x.id===ingredientId);
  need(!previous||previous.unit===unit,'L’unité d’un ingrédient existant ne peut pas changer.');
  need(!store.ingredients.some(x=>x.id!==ingredientId&&x.name.toLowerCase()===title.toLowerCase()),'Cet ingrédient existe déjà.');
  const prices=[...(previous?.prices??[])];
  if(String(input.price??'').trim())prices.push({amount:number(input.price),effectiveDate:date(input.effectiveDate)});
  const record={id:ingredientId,name:title,unit,prices};
  return {...store,ingredients:previous?store.ingredients.map(x=>x===previous?record:x):[...store.ingredients,record]};
 });
}
function saveFormula(s,storeId,input){
 return change(s,storeId,store=>{
  const formulaId=id(input.id),title=name(input.name),effectiveDate=date(input.effectiveDate);
  const previous=store.formulas.find(x=>x.id===formulaId);
  need(!store.formulas.some(x=>x.id!==formulaId&&x.name.toLowerCase()===title.toLowerCase()),'Cette formule existe déjà.');
  const seen=new Set();
  const rows=(input.rows??[]).map(x=>{
   need(store.ingredients.some(i=>i.id===x.ingredientId)&&!seen.has(x.ingredientId),'Choisissez un ingrédient différent sur chaque ligne.');
   seen.add(x.ingredientId);return {ingredientId:x.ingredientId,quantity:number(x.quantity,true,true)};
  });
  const direct=String(input.direct??'').trim()?number(input.direct):null;
  need(direct!==null||rows.length,'Saisissez un prix par sac ou des ingrédients.');
  const bags=rows.length?number(input.bags,true,true):null;
  const formula={id:formulaId,name:title,versions:[...(previous?.versions??[]),{effectiveDate,rows,bags,direct}]};
  return {...store,formulas:previous?store.formulas.map(x=>x===previous?formula:x):[...store.formulas,formula]};
 });
}
function quote(store,formulaId,when){
 const formula=store.formulas.find(x=>x.id===formulaId),v=at(formula?.versions??[],when);
 if(!v)return null;
 if(v.direct!==null)return {amount:v.direct,missing:[],version:v};
 const missing=[];
 const total=v.rows.reduce((sum,row)=>{
  const item=store.ingredients.find(x=>x.id===row.ingredientId),price=at(item?.prices??[],when);
  if(!price)missing.push(item?.name??row.ingredientId);
  return sum+(price?.amount??0)*row.quantity;
 },0);
 const amount=Math.round(total/v.bags);
 return {amount:!missing.length&&Number.isSafeInteger(amount)?amount:null,missing,version:v};
}
function assign(s,orgId,farmId,bandId,input){
 const store=mine(s).find(x=>x.id===input.storeId);
 need(store?.formulas.some(x=>x.id===input.formulaId),'Formule indisponible.');
 const from=date(input.from),to=date(input.to);
 need(to>=from,'La fin doit être postérieure au début.');
 return a.updateBand(s,orgId,farmId,bandId,b=>{
  need(from>=b.arrivalDate,'La période ne peut pas précéder l’arrivée.');
  need(!(b.sharedFeed??[]).some(x=>x.id===input.id),'Ce réglage a déjà été enregistré.');
  return {...b,sharedFeed:[...(b.sharedFeed??[]),{id:id(input.id),storeId:store.id,formulaId:input.formulaId,from,to}]};
 });
}
// A link grants only its price to the band, not access to the store or other companies.
function reference(s,band,when){
 const tariff=recipes.bandTariff(band,when);
 if(tariff)return tariff;
 const x=(band.sharedFeed??[]).filter(x=>x.from<=when&&x.to>=when).at(-1);
 const store=stores(s).find(store=>store.id===x?.storeId);
 if(!store)return null;
 return {itemId:null,price:quote(store,x.formulaId,when)?.amount??null,source:'shared-store'};
}
module.exports={mine,create,saveIngredient,saveFormula,quote,assign,reference,at};
