'use strict';
const {idOK}=require('../publicDirectory/model.cjs'),inv=require('../inventory/model.cjs'),access=require('../access/model.cjs');
const MAX_STOCK_ITEMS=250;
const kinds=['feed','vet'];
function cleanStock(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Stock partagé invalide.');
 const out={};
 for(const kind of kinds){
  const group=value[kind];if(!group||typeof group.enabled!=='boolean'||!Array.isArray(group.items)||group.items.length>MAX_STOCK_ITEMS)throw Error('Stock partagé invalide.');
  const ids=new Set();
  out[kind]={enabled:group.enabled,items:group.items.map(r=>{
   if(!r||!idOK(r.id)||ids.has(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>90||!inv.units[kind].includes(r.unit)||!Number.isSafeInteger(r.stockMilli)||!(r.price===null||Number.isSafeInteger(r.price)&&r.price>=0)||r.priceRate!==undefined&&(typeof r.priceRate!=='string'||!/^\d+(?:[.,]\d+)?$/.test(r.priceRate)||r.priceRate.length>32)||r.category!==undefined&&(typeof r.category!=='string'||r.category.length>90))throw Error('Article partagé invalide.');
   ids.add(r.id);return {id:r.id,name:r.name,unit:r.unit,stockMilli:r.stockMilli,price:r.price,...(r.priceRate?{priceRate:r.priceRate}:{}),...(r.category?{category:r.category}:{})};
  })};
  if(!group.enabled&&group.items.length)throw Error('Module désactivé : aucun article ne doit être partagé.');
 }
 return out;
}
function farmStock(state,scope,day){
 const org=access.orgOf(state,scope.orgId),farm=org?.farms.find(f=>f.id===scope.farmId);
 if(!farm||org.owner!==state.session)throw Error('Ferme non autorisée.');
 return cleanStock(Object.fromEntries(kinds.map(kind=>{
  const enabled=inv.enabled(org,kind),data=enabled?inv.list(state,scope.orgId,scope.farmId,kind):null;
  const items=(data?.items??[]).filter(x=>!x.archived);
  if(items.length>MAX_STOCK_ITEMS)throw Error('Ce stock dépasse la limite de partage ; aucun article n’est masqué.');
  return [kind,{enabled,items:items.map(r=>{const rate=kind==='vet'?inv.vetPriceFields(inv.vetReference(data,r,day)).price:null;return {id:r.id,name:r.name,unit:r.unit,stockMilli:inv.availableMilli(data,r.id,day),price:kind==='feed'?inv.priceAt(r,day)?.amount??null:null,...(rate?{priceRate:rate}:{}),...(r.category?{category:r.category}:{})};})}];
 })));
}
module.exports={cleanStock,farmStock,MAX_STOCK_ITEMS};
