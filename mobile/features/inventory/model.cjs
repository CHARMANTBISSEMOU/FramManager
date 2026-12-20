'use strict';
const a=require('../access/model.cjs');
const kinds=Object.freeze({feed:'Magasin',vet:'Pharmacie'});
const units=Object.freeze({feed:['sac'],vet:['flacon','boîte','sachet','dose','ml','g','unité']});
const blank=()=>({items:[],movements:[]});
const known=k=>Object.hasOwn(kinds,k);
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const enabled=(org,kind)=>known(kind)&&org?.stockModules?.[kind]===true;
const isOwner=(org,session)=>!!(session&&org?.owner===session&&a.memberOf(org,session));
function moduleContext(state,orgId,farmId,kind){
 const org=a.orgOf(state,orgId),farm=org?.farms.find(f=>f.id===farmId);
 const access=a.canFarm(org,state.session,farm)&&enabled(org,kind);
 const edit=!!(access&&a.can(org,state.session,'farm.inventory.manage'));
 const view=!!(edit||(access&&a.can(org,state.session,'farm.inventory.view')));
 return {org,farm,view,edit,data:view?farm.inventory?.[kind]??blank():null};
}
const canRead=(state,orgId,farmId,kind)=>moduleContext(state,orgId,farmId,kind).view;
const canEdit=(state,orgId,farmId,kind)=>moduleContext(state,orgId,farmId,kind).edit;
function list(state,orgId,farmId,kind) {
 const c=moduleContext(state,orgId,farmId,kind);
 check(c.view,'Vous n’avez pas accès à ce stock.');
 return c.data;
}
function setModuleEnabled(state,orgId,kind,active){
 const org=a.orgOf(state,orgId);
 check(known(kind)&&typeof active==='boolean','Module inconnu.');
 check(isOwner(org,state.session),'Seul le PDG peut modifier les modules.');
 if(enabled(org,kind)===active)return state;
 return {...state,organisations:state.organisations.map(o=>o.id===orgId?{...o,stockModules:{...o.stockModules,[kind]:active}}:o)};
}
function change(state,orgId,farmId,kind,apply){
 const c=moduleContext(state,orgId,farmId,kind);
 check(c.edit,'Vous n’avez pas le droit de modifier ce stock.');
 const next=apply(c.data);
 if(next===c.data)return state;
 return {...state,organisations:state.organisations.map(o=>o.id===orgId?{...o,farms:o.farms.map(f=>f.id===farmId?{...f,inventory:{...f.inventory,[kind]:next}}:f)}:o)};
}
function clean(raw,min,max,message){
 const value=String(raw??'').trim().replace(/\s+/g,' ');
 check(value.length>=min&&value.length<=max,message);
 return value;
}
function identifier(raw){
 const id=String(raw??'');
 check(/^[A-Za-z0-9_-]{1,90}$/.test(id),'Identifiant de saisie invalide.');
 return id;
}
function date(raw){
 const value=String(raw??''),ms=Date.parse(value+'T00:00:00Z');
 check(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value,'Date invalide (AAAA-MM-JJ).');
 return value;
}
function movementDate(raw){
 const value=date(raw),now=new Date();
 const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
 check(value<=today,'Un mouvement de stock ne peut pas être daté dans le futur.');
 return value;
}
function quantityMilli(raw){
 const value=String(raw??'').trim().replace(',','.');
 check(/^\d+(?:\.\d{1,3})?$/.test(value),'Quantité invalide : jusqu’à trois décimales.');
 const [whole,fraction='']=value.split('.');
 const milli=Number(whole)*1000+Number(fraction.padEnd(3,'0'));
 check(Number.isSafeInteger(milli)&&milli>0&&milli<=1e12,'La quantité doit être positive et dans la limite autorisée.');
 return milli;
}
function fcfa(raw){
 const value=String(raw??'').trim().replace(/[ \u00a0\u202f]/g,'');
 check(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)<=1e12,'Entrez un prix en FCFA entier (0 accepté).');
 return Number(value);
}
const nameKey=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
function addItem(state,orgId,farmId,kind,input){
 const id=identifier(input.id),name=clean(input.name,2,90,'Indiquez le nom de l’article.'),unit=input.unit;
 check(known(kind)&&units[kind].includes(unit),'Choisissez une unité valide.');
 return change(state,orgId,farmId,kind,data=>{
  const same=data.items.find(x=>x.id===id);
  if(same){check(same.name===name&&same.unit===unit,'Identifiant d’article déjà utilisé.');return data;}
  check(!data.items.some(x=>nameKey(x.name)===nameKey(name)),'Cet article existe déjà dans cette ferme. Vérifiez aussi les archives.');
  return {...data,items:[...data.items,{id,name,unit,archived:false,prices:[]}]};
 });
}
function itemOf(data,id){const item=data.items.find(i=>i.id===id);check(item,'Article introuvable dans cette ferme.');return item;}
function priceAt(item,day){
 const when=date(day);
 return (item?.prices??[]).reduce((best,row)=>row.effectiveDate<=when&&(!best||row.effectiveDate>=best.effectiveDate)?row:best,null);
}
function setPrice(state,orgId,farmId,kind,itemId,input){
 const id=identifier(input.id),effectiveDate=date(input.effectiveDate),amount=fcfa(input.amount);
 return change(state,orgId,farmId,kind,data=>{
  const item=itemOf(data,itemId);check(!item.archived,'Réactivez cet article avant de changer son prix.');
  const prior=item.prices.find(x=>x.id===id);
  if(prior){check(prior.effectiveDate===effectiveDate&&prior.amount===amount,'Cette saisie a déjà été utilisée.');return data;}
  const entry={id,effectiveDate,amount,author:state.session,recordedAt:new Date().toISOString()};
  return {...data,items:data.items.map(x=>x.id===item.id?{...x,prices:[...x.prices,entry]}:x)};
 });
}
const timeline=(data,itemId)=>data.movements.filter(x=>x.itemId===itemId);
function availableMilli(data,itemId,until=null){
 return timeline(data,itemId).filter(x=>!until||x.date<=until).reduce((sum,m)=>sum+m.deltaMilli,0);
}
function checkTimeline(data,row){
 const sort=[...timeline(data,row.itemId),row].sort((a,b)=>a.date.localeCompare(b.date));
 let total=0;
 for(const entry of sort){
  total+=entry.deltaMilli;
  check(Number.isSafeInteger(total)&&total>=0,'Stock insuffisant à la date '+entry.date+'. Aucune sortie enregistrée.');
 }
}
function recordMovement(state,orgId,farmId,kind,itemId,input){
 const id=identifier(input.id),when=movementDate(input.date),quantity=quantityMilli(input.quantity),direction=input.direction;
 check(direction==='in'||direction==='out','Choisissez une entrée ou une sortie.');
 const reason=clean(input.reason,2,140,'Indiquez le motif du mouvement.');
 const deltaMilli=direction==='in'?quantity:-quantity;
 return change(state,orgId,farmId,kind,data=>{
  const item=itemOf(data,itemId);check(!item.archived,'Réactivez cet article avant un mouvement.');
  const prior=data.movements.find(x=>x.id===id);
  if(prior){check(prior.itemId===itemId&&prior.date===when&&prior.deltaMilli===deltaMilli&&prior.reason===reason,'Cette saisie a déjà été utilisée.');return data;}
  const row={id,itemId,date:when,deltaMilli,reason,author:state.session,recordedAt:new Date().toISOString()};
  checkTimeline(data,row);
  return {...data,movements:[...data.movements,row]};
 });
}
function reverseMovement(state,orgId,farmId,kind,movementId,input){
 const id=identifier(input.id),when=movementDate(input.date),reason=clean(input.reason,2,140,'Indiquez le motif de la correction.');
 return change(state,orgId,farmId,kind,data=>{
  const row=data.movements.find(x=>x.id===movementId);
  check(row&&!row.reverses&&!row.source,'Rectifiez un mouvement de rapport dans son rapport d’origine.');
  const item=itemOf(data,row.itemId);check(!item.archived,'Réactivez cet article avant la correction.');
  const prior=data.movements.find(x=>x.id===id);
  if(prior){check(prior.reverses===movementId&&prior.date===when&&prior.reason===reason,'Cette saisie a déjà été utilisée.');return data;}
  check(!data.movements.some(x=>x.reverses===movementId),'Ce mouvement a déjà été rectifié.');
  check(when>=row.date,'La correction ne peut pas précéder le mouvement.');
  const reverse={id,itemId:row.itemId,date:when,deltaMilli:-row.deltaMilli,reason,author:state.session,recordedAt:new Date().toISOString(),reverses:movementId};
  checkTimeline(data,reverse);
  return {...data,movements:[...data.movements,reverse]};
 });
}
function setArchived(state,orgId,farmId,kind,itemId,archived){
 return change(state,orgId,farmId,kind,data=>{
  const item=itemOf(data,itemId);
  if(item.archived===archived)return data;
  check(typeof archived==='boolean','Choix invalide.');
  check(!archived||availableMilli(data,itemId)===0,'Soldez le stock avant d’archiver cet article.');
  return {...data,items:data.items.map(x=>x.id===itemId?{...x,archived}:x)};
 });
}
// Only the report transaction supplies validated entries. Changes are dated to consumption.
function reconcileReports(data,bandId,entries,author,kind){
 const source=kind==='vet'?'vet-report':'feed-report';
 const additions=[], affected=new Set();
 for(const report of entries){
  const wanted=new Map(),current=new Map();
  const lines=kind==='vet'?report.products:report.sacks>0&&report.feedStockId?[
   {catalogId:report.feedStockId,quantity:report.sacks,unit:'sac'}
  ]:[];
  for(const row of lines){
   if(!row.catalogId)continue;
   const item=itemOf(data,row.catalogId);
   check((kind==='feed'||item.name===row.name)&&item.unit===row.unit,'Référence ou unité de pharmacie invalide.');
   wanted.set(item.id,(wanted.get(item.id)??0)+quantityMilli(row.quantity));
  }
  for(const move of data.movements){
   if(move.source===source&&move.bandId===bandId&&move.date===report.date)
    current.set(move.itemId,(current.get(move.itemId)??0)-move.deltaMilli);
  }
  for(const itemId of new Set([...wanted.keys(),...current.keys()])){
   const deltaMilli=(current.get(itemId)??0)-(wanted.get(itemId)??0);
   if(!deltaMilli)continue;
   const item=itemOf(data,itemId);
   check(!item.archived,'Réactivez « '+item.name+' » avant de modifier sa consommation.');
   const when=movementDate(report.date);
   const id=JSON.stringify([source,bandId,when,report.rev,itemId]);
   check(!data.movements.some(x=>x.id===id),'Ce mouvement de rapport existe déjà.');
   affected.add(itemId);
   additions.push({id,itemId,date:when,deltaMilli,source,bandId,reportRevision:report.rev,
    reason:deltaMilli>0?'Correction du rapport de bande':'Consommation du rapport de bande',author,recordedAt:new Date().toISOString()});
  }
 }
 if(!additions.length)return data;
 const result={...data,movements:[...data.movements,...additions]};
 for(const id of affected){
  const daily=new Map();
  for(const move of timeline(result,id))daily.set(move.date,(daily.get(move.date)??0)+move.deltaMilli);
  let total=0;
  for(const [when,delta] of [...daily].sort(([x],[y])=>x.localeCompare(y))){
   total+=delta;
   check(Number.isSafeInteger(total)&&total>=0,'Stock insuffisant pour « '+itemOf(data,id).name+' » le '+when+'. Le brouillon est conservé.');
  }
 }
 return result;
}
module.exports={reconcileReports,kinds,units,enabled,isOwner,canRead,canEdit,list,setModuleEnabled,addItem,priceAt,setPrice,timeline,availableMilli,recordMovement,reverseMovement,setArchived};
