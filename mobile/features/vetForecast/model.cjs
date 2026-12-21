'use strict';
const a=require('../access/model.cjs'),stock=require('../inventory/model.cjs'),r=require('../reports/model.cjs');
function history(state,{orgId,farmId}){
 if(!stock.canRead(state,orgId,farmId,'vet'))return {error:'Accès au stock indisponible.'};
 const org=a.orgOf(state,orgId),farm=org.farms.find(f=>f.id===farmId);
 const archived=farm.bands.filter(b=>b.archived&&a.canBand(org,state.session,farm,b)&&a.can(org,state.session,'band.reports'));
 return {org,farm,archived,types:[...new Set(archived.map(b=>b.type).filter(Boolean))]};
}
function forecast(state,{orgId,farmId,type,subjects,today}){
 const {error,org,farm,archived,types}=history(state,{orgId,farmId});
 if(error)return {error};
 if(!types.length)return {types,error:'Aucune bande terminée n’est disponible dans cette ferme. Au moins trois bandes comparables avec des rapports complets sont nécessaires.'};
 if(!type||!Number.isSafeInteger(subjects)||subjects<1||subjects>1000000)return {types,error:'Choisissez le type et indiquez un effectif de 1 à 1 000 000 sujets.'};
 const candidate=archived.filter(b=>b.type===type).sort((x,y)=>String(y.archivedAt??'').localeCompare(String(x.archivedAt??''))||String(y.arrivalDate??'').localeCompare(String(x.arrivalDate??'')));
 const bands=[];
 for(const b of candidate){
  const end=b.archivedAt?.slice(0,10);let length=0;try{if(end)length=r.bandDay(b,end);}catch{continue;}
  if(!(Number.isSafeInteger(b.received)&&b.received>0&&length>0&&length<=730))continue;
  const records=r.records(b),days=Array.from({length},(_,i)=>records[r.addDays(b.arrivalDate,i)]);
  if(days.some(d=>!d))continue;
  bands.push({id:b.id,name:b.name,subjects:b.received,days});
  if(bands.length===4)break;
 }
 if(bands.length<3)return {types,error:'Données insuffisantes : '+bands.length+'/3 bandes récentes comparables avec rapports quotidiens complets.'};
 const data=stock.list(state,orgId,farmId,'vet'),base=bands.reduce((n,b)=>n+b.subjects,0),horizon=Math.max(...bands.map(b=>b.days.length));
 const known=new Map(data.items.map(i=>[i.id,i])),curves=new Map(); let omitted=0;
 for(const b of bands)for(let ix=0;ix<b.days.length;ix++)for(const x of b.days[ix].products??[]){
  const item=known.get(x.catalogId);
  if(!item||item.archived||item.unit!==x.unit||!Number.isFinite(x.quantity)||x.quantity<=0){omitted++;continue;}
  if(!curves.has(item.id))curves.set(item.id,Array(horizon).fill(0));
  curves.get(item.id)[ix]+=x.quantity;
 }
 const rows=[];
 for(const [id,series] of curves){
  const item=known.get(id),available=stock.availableMilli(data,id,today)/1000;
  let raw=0,depletion=null;
  for(let i=0;i<horizon;i++){raw+=series[i];if(depletion===null&&raw>0&&raw*subjects/base>=available)depletion=i+1;}
  const expected=Math.ceil((raw*subjects/base)*1000-1e-9)/1000;
  const missing=Math.max(0,Math.round((expected-available)*1000)/1000),price=stock.latestVetPurchasePrice(data,item,today)??stock.applicableVetPrice(item,today);
  const packs=price?.packaging&&missing>0?Math.ceil(missing/price.packaging.capacity-1e-12):null;
  const cost=missing===0?0:price?Math.ceil(packs===null?missing*price.amount:packs*price.amount):null;
  rows.push({id,name:item.name,unit:item.unit,available,expected,missing,depletion,packs,cost:Number.isSafeInteger(cost)?cost:null});
 }
 return {types,rows,org:org.name,farm:farm.name,bands:bands.map(({name,subjects})=>({name,subjects})),type,subjects,today,horizon,omitted,author:state.localProfile?.id===state.session?state.localProfile.name:(a.memberOf(org,state.session)?.name??'Non renseigné')};
}
module.exports={history,forecast};
