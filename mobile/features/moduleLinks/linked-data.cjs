'use strict';
const a=require('../access/model.cjs'),requests=require('./model.cjs'),stock=require('../inventory/model.cjs');
const findFarm=(o,id)=>o?.farms.find(f=>f.id===id);
function linksFor(state,orgId,farmId){
 const o=a.orgOf(state,orgId), f=findFarm(o,farmId);
 if(!a.canFarm(o,state.session,f))return [];
 return [...requests.approved(state,{orgId}),...requests.approved(state,{orgId,farmId})];
}
function source(state,scope,linkId){
 const link=linksFor(state,scope.orgId,scope.farmId).find(x=>x.id===linkId);
 if(!link)return null;
 if(link.kind==='feed'){
  const store=state.feedStores?.find(x=>x.id===link.source.storeId&&x.owner===link.senderId);
  return store?{kind:'feed',id:link.id,title:store.name,storeId:store.id,tariffs:store.tariffs??[]}:null;
 }
 if(!stock.canRead(state,scope.orgId,scope.farmId,'vet'))return null;
 const o=a.orgOf(state,link.source.orgId),farm=findFarm(o,link.source.farmId);
 if(!farm||!stock.canEdit({...state,session:link.senderId},o.id,farm.id,'vet'))return null;
 const data=farm.inventory?.vet;
 const products=(data?.items??[]).filter(x=>!x.archived).map(item=>({id:item.id,name:item.name,unit:item.unit,
  stock:stock.availableMilli(data,item.id)/1000}));
 return {kind:'vet',id:link.id,title:'Pharmacie · '+farm.name,products};
}
const available=(state,scope)=>linksFor(state,scope.orgId,scope.farmId).map(link=>source(state,scope,link.id)).filter(Boolean);
function attachTariff(state,scope,linkId,tariffId,effectiveDate){
 const shared=source(state,scope,linkId);
 const tariff=shared?.kind==='feed'?shared.tariffs.find(x=>x.id===tariffId):null;
 if(!tariff)throw new Error('Ce tarif ne fait pas partie d’un magasin lié à cette ferme.');
 const date=new Date(effectiveDate+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==effectiveDate||effectiveDate<tariff.effectiveDate)
  throw new Error('Choisissez une date d’effet valide, au plus tôt le '+tariff.effectiveDate+'.');
 return a.updateBand(state,scope.orgId,scope.farmId,scope.bandId,b=>{
  const current=b.datedFeedTariffs??[];
  if(current.some(x=>x.storeId===shared.storeId&&x.id===tariffId&&x.from===effectiveDate))return b;
  const item={id:tariffId,storeId:shared.storeId,storeName:shared.title,code:tariff.code,formulaId:tariff.formulaId,
   formulaName:tariff.formulaName,from:effectiveDate,
   totals:tariff.totals.map(({id,name,from,to,amount})=>({id,name,from,to,amount}))};
  return {...b,datedFeedTariffs:[...current,item]};
 });
}
module.exports={available,source,attachTariff};
