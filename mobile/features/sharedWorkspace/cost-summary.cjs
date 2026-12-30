'use strict';
const reports=require('../reports/model.cjs'),settings=require('../bandSettings/model.cjs');
const finite=n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const label=v=>typeof v==='string'&&v.length>0&&v.length<=150;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
function validateCostSummary(value){
 if(!value||![value.total,value.initial,value.manual].every(n=>finite(n)&&n>=0)||!count(value.missing)||!Array.isArray(value.feed)||!Array.isArray(value.vet)||!Array.isArray(value.heating)||[value.feed,value.vet,value.heating].some(x=>x.length>300))throw Error('Résumé des charges invalide.');
 const feed=value.feed.map(x=>{
  if(!label(x.formula)||!label(x.age)||!date(x.from)||!date(x.to)||x.to<x.from||!count(x.days)||!finite(x.quantity)||x.quantity<0||!finite(x.missingQuantity)||x.missingQuantity<0||!finite(x.amount)||x.amount<0||x.price!==null&&(!finite(x.price)||x.price<0)||x.code!==null&&!(typeof x.code==='number'||label(x.code)))throw Error('Période alimentaire invalide.');
  return {formula:x.formula,age:x.age,from:x.from,to:x.to,days:x.days,quantity:x.quantity,missingQuantity:x.missingQuantity,amount:x.amount,price:x.price,code:x.code};
 });
 const vet=value.vet.map(x=>{if(!label(x.label)||!count(x.pricedCount)||!count(x.missingCount)||!finite(x.amount)||x.amount<0)throw Error('Charge vétérinaire invalide.');return {label:x.label,amount:x.amount,pricedCount:x.pricedCount,missingCount:x.missingCount};});
 const heating=value.heating.map(x=>{if(!label(x.label)||!count(x.days)||!finite(x.amount)||x.amount<0)throw Error('Charge de chauffage invalide.');return {label:x.label,days:x.days,amount:x.amount};});
 const sum=list=>list.reduce((n,x)=>n+x.amount,0);
 if(value.total!==value.initial+value.manual+sum(feed)+sum(vet)+sum(heating))throw Error('Le résumé des charges ne correspond pas au journal.');
 return {total:value.total,initial:value.initial,manual:value.manual,missing:value.missing,feed,vet,heating};
}
function summarizeCosts(band){
 const journal=reports.journal(band),groups=new Map();
 for(const row of journal.filter(x=>x.source==='report'&&x.category==='heating')){
  const g=groups.get(row.label)??{label:row.label,amount:0,days:0};g.amount+=row.amount??0;g.days++;groups.set(row.label,g);
 }
 return validateCostSummary({
  total:reports.totalCharges(band),initial:settings.effectiveAmount(band,'costs'),manual:journal.filter(x=>x.source==='manual').reduce((n,x)=>n+(x.amount??0),0),missing:journal.filter(x=>x.amount===null).length,
  feed:reports.feedPeriods(band).map(({formula,age,from,to,days,quantity,missingQuantity,amount,price,code})=>({formula,age,from,to,days,quantity,missingQuantity,amount,price,code})),
  vet:reports.vetExpenses(band).map(({label,amount,pricedCount,missingCount})=>({label,amount,pricedCount,missingCount})),
  heating:[...groups.values()],
 });
}
module.exports={validateCostSummary,summarizeCosts};
