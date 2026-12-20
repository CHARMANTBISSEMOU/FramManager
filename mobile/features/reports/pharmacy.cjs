'use strict';
const a=require('../access/model.cjs'),inv=require('../inventory/model.cjs'),m=require('./model.cjs');
const normal=s=>String(s??'').trim().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
function choices(state,{orgId,farmId,bandId}){
 const org=a.orgOf(state,orgId),farm=org?.farms.find(f=>f.id===farmId),band=farm?.bands.find(b=>b.id===bandId);
 if(!a.can(org,state.session,'band.reports')||!a.canBand(org,state.session,farm,band))return [];
 const items=inv.enabled(org,'vet')?farm.inventory?.vet?.items??[]:[];
 const result=items.filter(i=>!i.archived).map(item=>({name:item.name,item}));
 const seen=new Set(items.map(i=>normal(i.name)));
 for(const name of farm.preferences?.vetProducts??[]){
  if(!seen.has(normal(name))){result.push({name});seen.add(normal(name));}
 }
 return result;
}
function select(row,choice,day){
 if(choice.item&&row.catalogId===choice.item.id)return row;
 if(!choice.item&&!row.catalogId&&row.name===choice.name)return row;
 const {catalogId,unit,...fields}=row;
 const item=choice.item,amount=item?inv.priceAt(item,day)?.amount:null;
 return {...fields,name:choice.name,price:amount==null?'':String(amount),...(item?{catalogId:item.id,unit:item.unit}:{})};
}
function save(state,{orgId,farmId,bandId},scope,makeId){
 let previous,updated;
 const next=a.updateBand(state,orgId,farmId,bandId,band=>{
  previous=band;
  const drafts=m.reportDrafts(band);
  if(typeof scope==='string'){
   const draft=drafts[scope];
   updated=draft&&(m.records(band)[scope]||m.reportEntered(draft))?m.saveReport(band,scope,draft,makeId()):band;
  }else updated=m.saveReportPeriod(band,scope,drafts,makeId);
  return updated;
 },'band.reports.write');
 if(previous===updated)return state;
 const org=a.orgOf(next,orgId);
 if(!inv.enabled(org,'vet'))return next;
 const farm=org.farms.find(f=>f.id===farmId);
 const data=farm.inventory?.vet??{items:[],movements:[]};
 const entries=Object.values(m.records(updated)).filter(row=>row!==m.records(previous)[row.date]);
 const result=inv.reconcileVeterinary(data,bandId,entries,state.session);
 if(result===data)return next;
 return {...next,organisations:next.organisations.map(o=>o.id!==orgId?o:{...o,farms:o.farms.map(f=>f.id!==farmId?f:{...f,inventory:{...f.inventory,vet:result}})})};
}
module.exports={choices,select,save};
