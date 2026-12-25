'use strict';
const a=require('../access/model.cjs'),inv=require('../inventory/model.cjs'),m=require('./model.cjs'),vet=require('../inventory/conditionnement.cjs');
const normal=s=>String(s??'').trim().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
function choices(state,{orgId,farmId,bandId}){
 const org=a.orgOf(state,orgId),farm=org?.farms.find(f=>f.id===farmId),band=farm?.bands.find(b=>b.id===bandId);
 if(!a.can(org,state.session,'band.reports')||!a.canBand(org,state.session,farm,band))return [];
 const data=inv.enabled(org,'vet')?farm.inventory?.vet:null;
 const items=data?.items??[];
 const result=items.filter(i=>!i.archived).map(item=>({name:item.name,item,data}));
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
 const item=choice.item,quote=item?inv.vetReference(choice.data,item,day):null;
 return {...fields,name:choice.name,...inv.vetPriceFields(quote),...(row.unit&&item&&row.unit!==item.unit?{quantity:''}:{}),
  ...(item?{catalogId:item.id,unit:item.unit}:vet.measures.includes(unit)?{unit}:{})};
}
function createAndSelect(state,{orgId,farmId,bandId},entryDate,boughtOn,form,id,draft,lineId){
 const hasPurchase=inv.initialVetDetails(form).receipt!==null;
 if(!(draft.products??[]).some(row=>row.id===lineId))throw new Error('La ligne du rapport a été retirée.');
 const next=inv.createVetProduct(state,orgId,farmId,{...form,id,effectiveDate:hasPurchase?boughtOn:entryDate,boughtOn});
 const data=inv.list(next,orgId,farmId,'vet'),item=data.items.find(x=>x.id===id);
 const selected={...draft,products:draft.products.map(row=>row.id===lineId?select(row,{name:item.name,item,data},entryDate):row)};
 return {state:a.updateBand(next,orgId,farmId,bandId,band=>m.saveDraft(band,entryDate,selected),'band.reports.write'),draft:selected};
}
function priceDraft(draft,record,data,day,strict=true){
 return {...draft,products:(draft.products??[]).map(row=>{
  if(!String(row.name??'').trim()&&!String(row.quantity??'').trim())return row;
  const prior=record?.products?.find(x=>x.id===row.id&&x.catalogId===row.catalogId&&x.unit===row.unit&&x.name===row.name);
  // Historical known values stay immutable; legacy units may be retained only
  // on the original row. New usage is exclusively g or ml.
  if(!strict&&!vet.measures.includes(row.unit))return row;
  if(!vet.measures.includes(row.unit)&&(!prior||String(prior.quantity)!==String(row.quantity)))throw Error('Choisissez g ou ml pour '+(row.name||'le produit')+'.');
  if(prior?.price!=null)return {...row,price:vet.rateText(prior.price),priceBasis:prior.priceBasis};
  const item=inv.matchVetItem(data,row);
  const quote=item?inv.vetReference(data,item,day):null;
  return {...row,...(item?{catalogId:item.id}:{}),...inv.vetPriceFields(quote)};
 })};
}
function save(state,{orgId,farmId,bandId},scope,makeId,strict=false){
 const initialOrg=a.orgOf(state,orgId);
 const initialFarm=initialOrg?.farms.find(f=>f.id===farmId);
 const feedItems=inv.enabled(initialOrg,'feed')?initialFarm?.inventory?.feed?.items??[]:[];
 let previous,updated;
 const next=a.updateBand(state,orgId,farmId,bandId,band=>{
  previous=band;
  const initialDrafts=m.reportDrafts(band),vetData=inv.enabled(initialOrg,'vet')?initialFarm?.inventory?.vet:null;
  const drafts=Object.fromEntries(Object.entries(initialDrafts).map(([day,draft])=>[day, (typeof scope==='string'?day===scope:day>=scope.start&&day<=scope.end)?priceDraft(draft,m.records(band)[day],vetData,day,strict):draft]));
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
function applyKnownPrice(state,{orgId,farmId,bandId},day,productId,expectedQuote,quoteDay,mutationId){
 const org=a.orgOf(state,orgId),farm=org?.farms.find(f=>f.id===farmId),band=farm?.bands.find(b=>b.id===bandId);
 const data=inv.enabled(org,'vet')?farm?.inventory?.vet:null;
 const row=m.records(band??{})[day]?.products.find(p=>p.id===productId),item=inv.matchVetItem(data,row);
 if(!item||row.price!=null)throw Error('Cette consommation a changé.');
 const current=inv.vetReference(data,item,quoteDay);
 if(!current||JSON.stringify(current)!==JSON.stringify(expectedQuote))throw Error('Le prix a changé. Rouvrez cette consommation pour le vérifier.');
 const fields=inv.vetPriceFields(current);
 let updated;
 const next=a.updateBand(state,orgId,farmId,bandId,b=>{updated=m.priceProduct(b,day,productId,fields.price,mutationId,fields.priceBasis,item.id);return updated;},'band.expenses.write');
 if(row.catalogId)return next;
 const inventory=inv.reconcileReports(data,bandId,[updated.reports[day]],state.session,'vet');
 return inventory===data?next:{...next,organisations:next.organisations.map(o=>o.id!==orgId?o:{...o,farms:o.farms.map(f=>f.id!==farmId?f:{...f,inventory:{...f.inventory,vet:inventory}})})};
}
module.exports={choices,select,save,createAndSelect,priceDraft,applyKnownPrice};
