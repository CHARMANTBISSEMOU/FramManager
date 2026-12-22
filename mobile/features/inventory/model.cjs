'use strict';
const {revise}=require('./profile.cjs');
const a=require('../access/model.cjs'), vet=require('./conditionnement.cjs');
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
// Product, dated package price and optional initial stock are committed together.
function initialVetDetails(input){
 const measure=input.measure, unit=measure==='kg'?'g':measure;
 check(['g','kg','ml'].includes(measure),'Choisissez g, kg ou ml.');
 check(['bulk','package'].includes(input.purchaseMode),'Choisissez un mode d’achat.');
 const hasPack=input.purchaseMode==='package';
 const packaging=hasPack?vet.pack({...input,measure:unit,capacity:measure==='kg'?quantityMilli(input.capacity):input.capacity}):null;
 const direct=entered(input.quantity),packed=hasPack&&entered(input.count);
 const unitPrice=input.unitPrice;
 if(!direct&&!packed){
  check(!entered(input.total),'Indiquez la quantité pour calculer le prix total.');
  const raw=String(unitPrice??'').trim().replace(',','.');
  check(!raw||(/^\d+(?:\.\d{1,3})?$/.test(raw)&&Number(raw)<=1e12),'Prix unitaire invalide.');
  const rate=raw?Number(raw):null;
  return {unit,packaging,receipt:null,price:rate===null?null:packaging?{amount:rate,packaging}:{amount:measure==='kg'?rate/1000:rate,unit}};
 }
 const receipt=purchaseDetails(unit,{quantity:input.quantity,measure,count:packed?input.count:'',capacity:packed?input.capacity:'',capacityUnit:measure,total:input.total,unitPrice},true);
 const price=receipt.rate===null?null:packed?{amount:receipt.rate,packaging}:{amount:measure==='kg'?receipt.rate/1000:receipt.rate,unit};
 return {unit,packaging,receipt,price};
}
function createVetProduct(state,orgId,farmId,input){
 if(input.purchaseMode){
  const values=initialVetDetails(input),id=identifier(input.id),name=clean(input.name,2,90,'Indiquez le nom du produit.');
  const effectiveDate=values.price?date(input.effectiveDate):null,boughtOn=values.receipt?movementDate(input.boughtOn):null;
  return change(state,orgId,farmId,'vet',data=>{
   check(!data.items.some(x=>x.id===id||nameKey(x.name)===nameKey(name)),'Ce produit existe déjà dans cette ferme. Vérifiez aussi les archives.');
   const recordedAt=new Date().toISOString(),author=state.session;
   const prices=values.price?[{id,effectiveDate,...values.price,author,recordedAt}]:[];
   const movements=values.receipt?[...data.movements,{id,itemId:id,date:boughtOn,deltaMilli:values.receipt.milli,reason:'Achat initial',receipt:values.receipt,author,recordedAt}]:data.movements;
   return {...data,items:[...data.items,{id,name,...revise({},input,recordedAt),unit:values.unit,...(values.packaging?{packaging:values.packaging}:{}),archived:false,prices}],movements};
  });
 }

 const {packaging,count,milli}=vet.purchase(input);
 const id=identifier(input.id),name=clean(input.name,2,90,'Indiquez le nom du produit.');
 const amount=String(input.amount??'').trim()===''?null:fcfa(input.amount);
 check(amount===null||Number.isSafeInteger(amount*count),'Le montant total de l’achat est trop élevé.');
 const effectiveDate=amount===null?null:date(input.effectiveDate);
 const boughtOn=count?movementDate(input.boughtOn):null;
 return change(state,orgId,farmId,'vet',data=>{
  check(!data.items.some(x=>x.id===id||nameKey(x.name)===nameKey(name)),'Ce produit existe déjà dans cette ferme. Vérifiez aussi les archives.');
  const recordedAt=new Date().toISOString(),author=state.session;
  const prices=amount===null?[]:[{id,effectiveDate,amount,packaging,author,recordedAt}];
  const movements=count?[...data.movements,{id,itemId:id,date:boughtOn,deltaMilli:milli,reason:'Achat initial',
   purchase:{count,packaging,amount},author,recordedAt}]:data.movements;
  return {...data,items:[...data.items,{id,name,...revise({},input,recordedAt),unit:packaging.measure,packaging,archived:false,prices}],movements};
 });
}
function editVetProduct(state,orgId,farmId,itemId,input){
 const name=clean(input.name,2,90,'Indiquez le nom du produit.');
 const packaging=input.keepLegacy?null:vet.pack(input);
 return change(state,orgId,farmId,'vet',data=>{
  const item=itemOf(data,itemId);
  check(!item.archived,'Réactivez ce produit avant de le modifier.');
  check(!data.items.some(x=>x.id!==itemId&&nameKey(x.name)===nameKey(name)),'Ce nom existe déjà dans cette ferme.');
  if(input.keepLegacy)check(!item.packaging,'Indiquez la contenance du produit.');
  const unit=packaging?.measure??item.unit;
  if(unit!==item.unit){
   const farm=moduleContext(state,orgId,farmId,'vet').farm;
   const used=[...farm.bands,...(farm.trashedBands??[]).map(t=>t.band)].some(b=>[...Object.values(b.reports??{}),...Object.values(b.reportDrafts??{})]
    .some(r=>r.products?.some(x=>x.catalogId===itemId)));
   check(!used&&!timeline(data,itemId).length,'L’unité de ce produit est déjà utilisée dans le stock ou les rapports. Créez un autre produit pour changer d’unité.');
  }
  const effectiveDate=date(input.effectiveDate);
  const prior=priceAt(item,effectiveDate);
  const changed=JSON.stringify(item.packaging??null)!==JSON.stringify(packaging);
  // Only carry forward a package price when the purchase unit remains the same kind.
  const prices=changed&&packaging&&prior?.packaging?.type===packaging.type&&prior.packaging.measure===packaging.measure
   ? [...item.prices,{id:identifier(input.id),effectiveDate,amount:prior.amount,packaging,author:state.session,recordedAt:new Date().toISOString()}]
   : item.prices;
  return {...data,items:data.items.map(x=>x.id===itemId?{...x,...revise(item,input,new Date().toISOString()),name,unit,...(unit!==item.unit?{legacyUnit:item.legacyUnit??item.unit}:{}),...(packaging?{packaging}:{}),prices}:x)};
 });
}
function applicableVetPrice(item,day){
 const price=priceAt(item,day);
 if(!price)return null;
 if(price.packaging)return price.packaging.measure===item.unit?price:null;
 // Legacy prices are for the original usage unit, never re-interpret as a package.
 return item.unit===(price.unit??item.legacyUnit??item.unit)?price:null;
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
  const entry={id,effectiveDate,amount,...(kind==='vet'?(item.packaging?{packaging:item.packaging}:{unit:item.unit}):{}),author:state.session,recordedAt:new Date().toISOString()};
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
const entered=value=>String(value??'').trim()!=='';
function purchaseDetails(unit,input,allowNoPrice=false){
 const direct=entered(input.quantity), packed=entered(input.count)||entered(input.capacity);
 check(direct||packed,'Saisissez une quantité ou un conditionnement.');
 const convert=(raw,u)=>{
  check(['g','kg','ml'].includes(u)&&(u==='kg'?'g':u)===unit,'Unité incompatible avec ce produit.');
  const out=quantityMilli(raw)*(u==='kg'?1000:1);
  check(Number.isSafeInteger(out)&&out<=1e12,'Quantité totale trop élevée.');return out;
 };
 const directMilli=direct?convert(input.quantity,input.measure):null;
 const count=packed?fcfa(input.count):null;
 if(packed)check(count>0,'Indiquez un nombre positif de contenants.');
 const packageMilli=packed?convert(input.capacity,input.capacityUnit)*count:null;
 if(packed)check(Number.isSafeInteger(packageMilli)&&packageMilli<=1e12,'Quantité totale trop élevée.');
 if(direct&&packed)check(directMilli===packageMilli,'La quantité directe ne correspond pas au nombre de contenants et à leur contenance.');
 const milli=directMilli??packageMilli, basis=packed?count:Number(input.quantity.toString().replace(',','.'));
 const rateText=String(input.unitPrice??'').trim().replace(',','.');
 const rate=entered(input.unitPrice)?Number(rateText):null, total=entered(input.total)?fcfa(input.total):null;
 check(rate===null||(/^\d+(?:\.\d{1,3})?$/.test(rateText)&&rate>=0&&rate<=1e12),'Prix unitaire invalide : jusqu’à trois décimales.');
 check(allowNoPrice||rate!==null||total!==null,'Indiquez le prix total ou le prix unitaire.');
 const computed=rate===null?null:Math.round(rate*basis);
 check(computed===null||(Number.isSafeInteger(computed)&&computed<=1e12),'Prix total trop élevé.');
 if(rate!==null&&total!==null)check(computed===total,'Le prix unitaire ne correspond pas au prix total.');
 const amountTotal=total??computed;
 return {milli,count,capacity:packed?String(input.capacity):null,measure:packed?input.capacityUnit:input.measure,amountTotal,rate:rate??(amountTotal===null?null:amountTotal/basis),rateUnit:packed?'contenant':input.measure};
}
function vetPurchase(state,orgId,farmId,itemId,input){
 const id=identifier(input.id),date=movementDate(input.date);
 return change(state,orgId,farmId,'vet',data=>{
  const item=itemOf(data,itemId);check(!item.archived,'Réactivez ce produit avant un achat.');
  const receipt=purchaseDetails(item.unit,input,true), prior=data.movements.find(m=>m.id===id);
  if(prior){check(prior.itemId===itemId&&prior.date===date&&JSON.stringify(prior.receipt)===JSON.stringify(receipt),'Identifiant d’achat déjà utilisé.');return data;}
  const row={id,itemId,date,deltaMilli:receipt.milli,reason:'Achat',receipt,author:state.session,recordedAt:new Date().toISOString()};
  checkTimeline(data,row);return {...data,movements:[...data.movements,row]};
 });
}
function latestVetPurchasePrice(data,item,until){
 const day=date(until), movements=timeline(data,item.id).filter(x=>x.date<=day);
 const reversed=new Set(movements.filter(x=>x.reverses).map(x=>x.reverses));
 const options=movements.filter(x=>!reversed.has(x.id)&&
  ((x.receipt?.amountTotal!=null&&x.receipt?.rate!=null&&x.deltaMilli===x.receipt.milli&&(x.receipt.measure==='kg'?'g':x.receipt.measure)===item.unit)||
    (x.purchase?.amount!=null&&x.purchase?.count>0&&x.purchase.packaging?.measure===item.unit)));
 const row=options.reduce((best,x)=>!best||x.date>best.date||
  (x.date===best.date&&(x.recordedAt??'')>=(best.recordedAt??''))?x:best,null);
 if(!row)return null;
 if(row.purchase)return {amount:row.purchase.amount,packaging:{...row.purchase.packaging},date:row.date,source:'purchase'};
 const info=row.receipt, expected=info.measure==='kg'?'g':info.measure;
 // Never reinterpret a historical receipt if an old product unit was changed.
 if(expected!==item.unit)return null;
 if(info.count!=null){
  return {amount:info.rate,packaging:{type:'contenant',measure:item.unit,capacity:(info.milli/1000)/info.count},date:row.date,source:'purchase'};
 }
 return {amount:info.amountTotal/(info.milli/1000),unit:item.unit,date:row.date,source:'purchase'};
}
function vetCount(state,orgId,farmId,itemId,input){
 const id=identifier(input.id),date=movementDate(input.date),reason=clean(input.reason,2,140,'Indiquez le motif du comptage.');
 const countedMilli=/^0(?:[.,]0{1,3})?$/.test(String(input.quantity).trim())?0:quantityMilli(input.quantity);
 return change(state,orgId,farmId,'vet',data=>{
  const item=itemOf(data,itemId);check(!item.archived,'Réactivez ce produit avant un comptage.');
  const prior=data.movements.find(m=>m.id===id);
  if(prior){check(prior.itemId===itemId&&prior.date===date&&prior.countedMilli===countedMilli&&prior.reason===reason,'Identifiant de comptage déjà utilisé.');return data;}
  check(!timeline(data,itemId).some(m=>m.date>date),'Comptage antérieur à un mouvement existant.');
  const row={id,itemId,date,deltaMilli:countedMilli-availableMilli(data,itemId,date),reason,countedMilli,author:state.session,recordedAt:new Date().toISOString()};
  checkTimeline(data,row);return {...data,movements:[...data.movements,row]};
 });
}
function vetPhoto(state,orgId,farmId,itemId,photo){
 check(photo===null||/^file:\/\/[^?#]+\/farem-produit-[a-z0-9-]+\.(jpg|png|webp)$/.test(photo),'Photo locale invalide.');
 return change(state,orgId,farmId,'vet',data=>{
  const item=itemOf(data,itemId);check(!item.archived,'Réactivez ce produit avant modification.');
  return {...data,items:data.items.map(x=>x.id===itemId?{...x,photo}:x)};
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
 const additions=[];
 for(const report of entries){
  const wanted=new Map(),current=new Map();
  const lines=kind==='vet'?report.products:report.sacks>0&&report.feedStockId?[
   {catalogId:report.feedStockId,quantity:report.sacks,unit:'sac'}
  ]:[];
  for(const row of lines){
   if(!row.catalogId)continue;
   const item=data.items.find(x=>x.id===row.catalogId);
   if(!item||item.unit!==row.unit)continue;
   let qty;try{qty=quantityMilli(row.quantity);}catch{continue;}
   wanted.set(item.id,(wanted.get(item.id)??0)+qty);
  }
  for(const move of data.movements){
   if(move.source===source&&move.bandId===bandId&&move.date===report.date)
    current.set(move.itemId,(current.get(move.itemId)??0)-move.deltaMilli);
  }
  for(const itemId of new Set([...wanted.keys(),...current.keys()])){
   const deltaMilli=(current.get(itemId)??0)-(wanted.get(itemId)??0);
   if(!deltaMilli)continue;
   const item=data.items.find(x=>x.id===itemId);
   if(!item||(item.archived&&deltaMilli<0))continue;
   let when;try{when=movementDate(report.date);}catch{continue;}
   const id=JSON.stringify([source,bandId,when,report.rev,itemId]);
   if(data.movements.some(x=>x.id===id))continue;
   additions.push({id,itemId,date:when,deltaMilli,source,bandId,reportRevision:report.rev,
    reason:deltaMilli>0?'Correction du rapport de bande':'Consommation du rapport de bande',author,recordedAt:new Date().toISOString()});
  }
 }
 const accepted=[];
 additions.sort((a,b)=>(a.deltaMilli<0)-(b.deltaMilli<0)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 for(const row of additions){
  const daily=new Map();
  for(const move of [...data.movements,...accepted,row])if(move.itemId===row.itemId)daily.set(move.date,(daily.get(move.date)??0)+move.deltaMilli);
  let total=0;
  if([...daily].sort(([x],[y])=>x.localeCompare(y)).every(([,delta])=>{
   total+=delta;return Number.isSafeInteger(total)&&total>=0;
  }))accepted.push(row);
 }
 return accepted.length?{...data,movements:[...data.movements,...accepted]}:data;
}
module.exports={latestVetPurchasePrice,initialVetDetails,purchaseDetails,vetPurchase,vetCount,vetPhoto,reconcileReports,kinds,units,enabled,isOwner,canRead,canEdit,list,setModuleEnabled,addItem,createVetProduct,editVetProduct,applicableVetPrice,priceAt,setPrice,timeline,availableMilli,recordMovement,reverseMovement,setArchived};
