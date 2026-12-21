'use strict';
const a=require('../access/model.cjs'),inv=require('../inventory/model.cjs'),m=require('./model.cjs'),vet=require('../inventory/conditionnement.cjs');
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
 const {catalogId,unit,priceBasis,...fields}=row;
 const item=choice.item,quote=item?inv.applicableVetPrice(item,day):null;
 const basis=quote?.packaging?{amount:quote.amount,capacity:quote.packaging.capacity}:null;
 return {...fields,name:choice.name,price:quote?vet.rateText(quote.amount,quote.packaging):'',
  ...(basis?{priceBasis:basis}:{}),...(item?{catalogId:item.id,unit:item.unit}:{})};
}
function createAndSelect(state,{orgId,farmId,bandId},entryDate,boughtOn,form,id,draft,lineId){
 const hasPurchase=inv.initialVetDetails(form).receipt!==null;
 if(!(draft.products??[]).some(row=>row.id===lineId))throw new Error('La ligne du rapport a été retirée.');
 const next=inv.createVetProduct(state,orgId,farmId,{...form,id,effectiveDate:hasPurchase?boughtOn:entryDate,boughtOn});
 const item=inv.list(next,orgId,farmId,'vet').items.find(x=>x.id===id);
 const selected={...draft,products:draft.products.map(row=>row.id===lineId?select(row,{name:item.name,item},entryDate):row)};
 return {state:a.updateBand(next,orgId,farmId,bandId,band=>m.saveDraft(band,entryDate,selected),'band.reports.write'),draft:selected};
}
function save(state,{orgId,farmId,bandId},scope,makeId){
 const initialOrg=a.orgOf(state,orgId);
 const initialFarm=initialOrg?.farms.find(f=>f.id===farmId);
 const feedItems=inv.enabled(initialOrg,'feed')?initialFarm?.inventory?.feed?.items??[]:[];
 let previous,updated;
 const next=a.updateBand(state,orgId,farmId,bandId,band=>{
  previous=band;
  const drafts=m.reportDrafts(band);
  if(typeof scope==='string'){
   const draft=drafts[scope];
   updated=draft&&(m.records(band)[scope]||m.reportEntered(draft))?m.saveReport(band,scope,draft,makeId(),feedItems,state):band;
  }else updated=m.saveReportPeriod(band,scope,drafts,makeId,feedItems,state);
  return updated;
 },'band.reports.write');
 if(previous===updated)return state;
 const org=a.orgOf(next,orgId);
 const farm=org.farms.find(f=>f.id===farmId);
 const entries=Object.values(m.records(updated)).filter(row=>row!==m.records(previous)[row.date]);
 let inventory=farm.inventory;
 for(const kind of ['vet','feed']){
  if(!inv.enabled(org,kind))continue;
  const data=inventory?.[kind]??{items:[],movements:[]};
  const result=inv.reconcileReports(data,bandId,entries,state.session,kind);
  if(result!==data)inventory={...inventory,[kind]:result};
 }
 if(inventory===farm.inventory)return next;
 return {...next,organisations:next.organisations.map(o=>o.id!==orgId?o:{...o,farms:o.farms.map(f=>f.id!==farmId?f:{...f,inventory})})};
}
module.exports={choices,select,save,createAndSelect};
