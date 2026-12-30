'use strict';
const reports=require('../reports/model.cjs'),settings=require('../bandSettings/model.cjs');
const fields=['received','live','deaths','consumed','sacks','charges','sales','balance','unpriced'];
function validateResult(value){
 if(!value||fields.some(k=>typeof value[k]!=='number'||!Number.isFinite(value[k])||Math.abs(value[k])>Number.MAX_SAFE_INTEGER)||typeof value.provisional!=='boolean')throw Error('Bilan partagé invalide.');
 if(['received','deaths','consumed','sacks','charges','sales','unpriced'].some(k=>value[k]<0)||['received','live','deaths','consumed','unpriced'].some(k=>!Number.isSafeInteger(value[k]))||value.balance!==value.sales-value.charges)throw Error('Bilan partagé incohérent.');
 return {...Object.fromEntries(fields.map(k=>[k,value[k]])),provisional:value.provisional};
}
function bandResult(b){
 const charges=reports.totalCharges(b),sales=settings.effectiveAmount(b,'sales'),unpriced=reports.journal(b).filter(e=>e.amount===null).length;
 return validateResult({received:b.received,live:b.live,deaths:b.deaths??0,consumed:b.consumed??0,sacks:b.sacks??0,charges,sales,balance:sales-charges,unpriced,provisional:!b.archived||unpriced>0||b.live<0});
}
module.exports={validateResult,bandResult};
