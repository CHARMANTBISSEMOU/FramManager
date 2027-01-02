'use strict';
const settings=require('../bandSettings/model.cjs'),vet=require('../inventory/conditionnement.cjs');
const photos=require('./vet-photo.cjs');
const DAY=86400000;
function stamp(d){const t=Date.parse(d+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==d)throw new Error('Saisissez une date valide au format AAAA-MM-JJ.');return t;}
const dateBy=t=>new Date(t).toISOString().slice(0,10);
const addDays=(d,n)=>dateBy(stamp(d)+DAY*n);
const bandDay=(b,d)=>(stamp(d)-stamp(b.arrivalDate))/DAY+1;
function period(b,start,mode,value){
 const ts=stamp(start);if(bandDay(b,start)<1)throw new Error('La période ne peut pas commencer avant l’arrivée de la bande.');
 const count=mode==='end'?(stamp(value)-ts)/DAY+1:Number(value);
 if(!Number.isSafeInteger(count)||count<1||count>3660)throw new Error('Vérifiez le nombre de jours ou la date de fin.');
 return {start,end:addDays(start,count-1),count};
}
const scopeReportDay=(b,p,d)=>p&&d>=p.start&&d<=p.end?p:period(b,d,'days',1);
function num(v,name,{fraction=false,required=false,rate=false}={}){
 const s=String(v??'').trim().replace(/[^\S\n\r]+/g,'').replace(',','.');
 if(!s){if(required)throw new Error(name+' est obligatoire.');return null;}
 const n=Number(s);
 if(!(rate?/^\d+(\.\d{1,12})?$/:fraction?/^\d+(\.\d{1,3})?$/:/^\d+$/).test(s)||!Number.isFinite(n)||n>(rate?1e15:1e12))throw new Error(name+' : saisissez une valeur positive ou zéro.');
 return n;
}
const records=b=>b.reports??{};
const reportDrafts=b=>b.reportDrafts??{};
const queue=b=>b.localOutbox??[];
const assertActive=b=>{if(b.archived)throw new Error('Cette bande est en lecture seule.');};
const draftShape=(b,d)=>{
 if(reportDrafts(b)[d])return reportDrafts(b)[d];
 const r=records(b)[d];
 const str=x=>x==null?'':String(x);
 return r?{deaths:str(r.deaths),consumed:str(r.consumed),sacks:str(r.sacks),ration:r.ration??'',heating:str(r.heating),fuel:r.fuel?{type:r.fuel.type,quantity:str(r.fuel.quantity),price:str(r.fuel.price)}:undefined,observations:r.observations??'',products:r.products.map(x=>({...x,quantity:str(x.quantity),price:x.price==null?'':vet.rateText(x.price)}))}:{deaths:'',consumed:'',sacks:'',ration:'',heating:'',observations:'',products:[]};
};
function saveDraft(b,d,draft){
 assertActive(b);if(bandDay(b,d)<1)throw new Error('Ce jour est antérieur à la bande.');
 return {...b,reportDrafts:{...reportDrafts(b),[d]:draft}};
}
const entered=v=>String(v??'').trim()!=='';
const fuelEntered=f=>!!f&&[f.type,f.quantity,f.price].some(entered);
function readFuel(f){
 if(!fuelEntered(f))return null;
 if(!['Bois','Charbon','Gaz'].includes(f.type))throw new Error('Choisissez le type de chauffage.');
 const quantity=num(f.quantity,'La quantité de chauffage',{required:true,fraction:true});
 const price=num(f.price,'Le prix unitaire du chauffage',{required:true});
 if(!Number.isSafeInteger(Math.round(quantity*price)))throw new Error('Le montant du chauffage est trop élevé.');
 return {type:f.type,quantity,price};
}
const reportEntered=draft=>[draft.deaths,draft.consumed,draft.sacks,draft.heating,draft.ration,draft.observations].some(entered)||fuelEntered(draft.fuel)||(draft.products??[]).some(x=>[x.name,x.quantity,x.price,x.photoId,x.photoB64].some(entered));
function saveReportPeriod(b,p,drafts,makeId,feedItems,state){
 const checked=period(b,p.start,'end',p.end);
 return Object.keys(drafts).sort().filter(d=>d>=checked.start&&d<=checked.end&&(records(b)[d]||reportEntered(drafts[d]))).reduce((next,d)=>{
  try{return saveReport(next,d,drafts[d],makeId(),feedItems,state);}catch(e){throw new Error(d+' : '+e.message);}
 },b);
}
function heatingTotal(draft){try{const fuel=readFuel(draft?.fuel);return fuel?Math.round(fuel.quantity*fuel.price):num(draft?.heating,'Le chauffage');}catch{return null;}}
function vetPreview(product){try{const quantity=num(product.quantity,'Quantité',{fraction:true,required:true}),price=num(product.price,'Prix',{rate:true,required:true});if(quantity<=0)return null;return vetAmount({...product,quantity,price});}catch{return null;}}
function vetAmount(product){
 if(product.price===null||product.quantity===null)return null;
 const basis=product.priceBasis;
 return Math.round(basis?product.quantity*basis.amount/basis.capacity:product.quantity*product.price);
}
function saveReport(b,d,draft,mutationId,feedItems,state){
 assertActive(b);if(bandDay(b,d)<1)throw new Error('Ce jour est antérieur à la bande.');
 if(!mutationId)throw new Error('Identifiant de saisie absent.');
 if(queue(b).some(x=>x.id===mutationId))return b;
 const deaths=num(draft.deaths,'La mortalité'),consumed=num(draft.consumed,'Les poulets consommés');
 const sacks=num(draft.sacks,'L’aliment consommé',{fraction:true});
 const fuel=readFuel(draft.fuel),heating=fuel?Math.round(fuel.quantity*fuel.price):num(draft.heating,'Le chauffage');
 const ration=String(draft.ration??'').trim(),observations=String(draft.observations??'').trim();
 if(ration.length>160||observations.length>500)throw new Error('La ration ou les observations dépassent la longueur autorisée.');
 photos.photosForReport(draft.products);
 const products=(draft.products??[]).filter(x=>[x.name,x.quantity,x.price,x.photoId,x.photoB64].some(entered)).map(x=>{
  const name=String(x.name??'').trim();
  const image=photos.photoFields(x);
  if(!x.id||(!name&&!image.photoId)||name.length>90)throw new Error('Indiquez le nom du produit vétérinaire ou prenez une photo.');
  const quantity=num(x.quantity,'La quantité du produit',{required:!image.photoId,fraction:true});
  if(quantity===0)throw new Error('La quantité du produit doit être supérieure à zéro.');
  const price=name&&quantity!==null?num(x.price,'Le prix unitaire du produit',{rate:true}):null, basis=x.priceBasis;
  const priceBasis=price!==null&&basis&&Number.isSafeInteger(basis.amount)&&basis.amount>=0&&basis.amount<=1e12
   &&Number.isFinite(basis.capacity)&&basis.capacity>=0.001&&basis.capacity<=1e9
   &&price===Number((basis.amount/basis.capacity).toFixed(12))?basis:null;
  const product={id:x.id,name,quantity,price,...(priceBasis?{priceBasis}:{}),...(name&&x.catalogId?{catalogId:x.catalogId,unit:x.unit}:vet.measures.includes(x.unit)?{unit:x.unit}:{}),...image};
  const prior=records(b)[d]?.products?.find(p=>p.id===x.id&&p.photoId===image.photoId);
  if(prior?.photoB64&&!product.photoB64&&image.photoId){delete product.photoPending;product.photoB64=prior.photoB64;}
  if(price!==null&&!Number.isSafeInteger(vetAmount(product)))throw new Error('Le montant du produit est trop élevé.');
  return product;
 });
 if(new Set(products.map(x=>x.id)).size!==products.length)throw new Error('Une ligne produit existe déjà.');
 if(!records(b)[d]&&[deaths,consumed,sacks,heating].every(x=>x===null)&&!ration&&!observations&&!products.length)throw new Error('Saisissez au moins une donnée. Un champ vide ne compte pas comme zéro.');
 const previous=records(b)[d], last=queue(b).filter(x=>x.kind==='report'&&x.key===d).at(-1), rev=(previous?.rev??(last?.payload?.deleted?last.payload.rev:0)??0)+1;
 const stockChange=(deaths??0)+(consumed??0)-(previous?.deaths??0)-(previous?.consumed??0);
 if(!Number.isSafeInteger(b.live-stockChange))throw new Error('Le solde déclaré dépasse la limite prise en charge.');
 const feedRate=previous&&(previous.sacks>0||previous.sacks===sacks)&&Object.hasOwn(previous,'feedRate')?previous.feedRate:
  feedItems===undefined?undefined:(settings.bandReference(state??{},b,bandDay(b,d),d,feedItems)??{
   itemId:null,price:settings.costAt(settings.history(b),bandDay(b,d),1)
  });
 const feedStockId=previous?.sacks>0?(previous.feedStockId??null):
  feedItems!==undefined&&sacks>0&&feedItems.some(x=>x.id===feedRate?.itemId)?feedRate.itemId:null;
 const entry={...(feedRate===undefined?{}:{feedRate}),feedStockId,date:d,deaths,consumed,sacks,ration,heating,fuel,observations,products,rev,serverRevision:previous?.serverRevision??null};
 const {[d]:omitted,...drafts}=reportDrafts(b);
 if(previous&&['deaths','consumed','sacks','heating','fuel','ration','observations','products'].every(
  key=>JSON.stringify(entry[key]??null)===JSON.stringify(previous[key]??null)))return {...b,reportDrafts:drafts};
 return {...b,live:b.live-stockChange,deaths:b.deaths+(deaths??0)-(previous?.deaths??0),consumed:b.consumed+(consumed??0)-(previous?.consumed??0),
  sacks:Math.round((b.sacks+(sacks??0)-(previous?.sacks??0))*1000)/1000,reports:{...records(b),[d]:entry},reportDrafts:drafts,
  localOutbox:[...queue(b),{id:mutationId,kind:'report',key:d,baseRevision:previous?.serverRevision??null,payload:entry}]};
}
// Daily cumulative quantities are a preview, never a change to the band or its stock.
function cumulativeThroughDay(b,d,currentDraft){
 const saved=records(b), drafts=reportDrafts(b);
 const dates=[...new Set([...Object.keys(saved),...Object.keys(drafts),d])].filter(date=>date>=b.arrivalDate&&date<=d);
 const result={};
 for(const field of ['deaths','sacks']){
  let total=0,provisional=false,invalid=false;
  for(const date of dates){
   const entry=saved[date];
   const pending=date===d&&currentDraft!==undefined?currentDraft:drafts[date];
   const options={fraction:field==='sacks'};
   try{
    const original=num(entry?.[field],field,options);
    const value=pending?num(pending[field],field,options):original;
    if(pending&&value!==original)provisional=true;
    total+=value??0;
   }catch{invalid=true;provisional=true;}
  }
  result[field]={total:field==='sacks'?Math.round(total*1000)/1000:total,provisional,invalid};
 }
 return result;
}
function reportSummary(b,p){
 const list=Object.keys(records(b)).filter(d=>d>=p.start&&d<=p.end);
 const draft=Object.keys(reportDrafts(b)).filter(d=>d>=p.start&&d<=p.end).sort()[0];
 const last=[p.start,...list].sort().at(-1);
 const current=addDays(b.arrivalDate,Math.max(0,(b.day??1)-1));
 const end=[p.end,[p.start,current,last].sort().at(-1)].sort()[0];
 const available=Math.min(7,bandDay(b,end));
 const days=Array.from({length:available},(_,i)=>addDays(end,i+1-available)).map(d=>({date:d,day:bandDay(b,d),deaths:records(b)[d]?.deaths??null,recorded:!!records(b)[d]}));
 return {progress:list.length,draft,days};
}
function addExpense(b,input){
 assertActive(b);
 if(bandDay(b,input.date)<1)throw new Error('La date précède l’arrivée de la bande.');
 if(!['heating','misc','feedManual'].includes(input.category))throw new Error('Utilisez le rapport d’origine pour l’aliment ou un produit vétérinaire.');
 if(input.category==='feedManual'&&b.feedCostMode!=='manual')throw new Error('Choisissez d’abord les achats saisis dans Dépenses → Aliment.');
 const amount=num(input.amount,'Le montant',{required:true}),label=String(input.label??'').trim();
 if(!input.id||!label||label.length>120)throw new Error('Indiquez un libellé.');
 if((b.manualExpenses??[]).some(x=>x.id===input.id))return b;
 const entry={id:input.id,date:input.date,category:input.category,label,amount,attachment:input.attachment??null};
 return {...b,manualExpenses:[...(b.manualExpenses??[]),entry],localOutbox:[...queue(b),{id:input.id,kind:'expense',key:input.id,baseRevision:null,payload:entry}]};
}
function changeManualExpense(b,id,input,mutationId,expected){
 assertActive(b);
 if(!mutationId)throw new Error('Identifiant de correction absent.');
 if(queue(b).some(x=>x.id===mutationId))return b;
 const previous=(b.manualExpenses??[]).find(x=>x.id===id);
 if(!previous||JSON.stringify(previous)!==JSON.stringify(expected))throw new Error('Cette dépense a changé. Rouvrez-la pour la vérifier.');
 let entry=null;
 if(input!==null){
  const checked=addExpense({...b,manualExpenses:[],localOutbox:[]},{...input,id,category:previous.category,attachment:input.attachment??previous.attachment}).manualExpenses[0];
  entry={...previous,...checked};
  if(JSON.stringify(entry)===JSON.stringify(previous))return b;
 }
 return {...b,manualExpenses:(b.manualExpenses??[]).flatMap(x=>x.id!==id?[x]:entry?[entry]:[]),
  localOutbox:[...queue(b),{id:mutationId,kind:'expense',key:id,baseRevision:previous.serverRevision??null,payload:entry??{...previous,deleted:true}}]};
}
// Only change the specific charge inside its original daily report.
function changeReportExpense(b,row,input,mutationId,expectedRev){
 assertActive(b);
 if(!mutationId)throw new Error('Identifiant de correction absent.');
 if(queue(b).some(x=>x.id===mutationId))return b;
 const date=row.date,previous=records(b)[date];
 if(!previous||previous.rev!==expectedRev)throw new Error('Ce rapport a changé. Rouvrez la dépense.');
 if(row.source!=='report'||!['feed','vet','heating'].includes(row.category))throw new Error('Dépense du rapport introuvable.');
 const pending=reportDrafts(b)[date],entry={...previous};
 let patch=null;
 const same=(a,c)=>JSON.stringify(a??null)===JSON.stringify(c??null);
 const conflict=()=>{throw new Error('Cette ligne a un brouillon différent. Corrigez ou enregistrez le rapport avant de poursuivre.');};
 if(row.category==='feed'){
  if(previous.sacks==null)throw new Error('Consommation introuvable.');
  if(pending){try{if(num(pending.sacks,'Aliment',{fraction:true})!==previous.sacks)conflict();}catch{conflict();}}
  const sacks=input===null?null:num(input.quantity,'Quantité en sacs',{required:true,fraction:true});
  if(sacks===previous.sacks)return b;
  entry.sacks=sacks;
  if(sacks===null)entry.feedStockId=null;
  patch={sacks:sacks===null?'':String(sacks)};
 }else if(row.category==='heating'){
  if(previous.heating==null)throw new Error('Chauffage introuvable.');
  if(input!==null)throw new Error('Utilisez la correction du chauffage.');
  if(pending){const draftFuel=readFuel(pending.fuel);const draftHeat=draftFuel?Math.round(draftFuel.quantity*draftFuel.price):num(pending.heating,'Chauffage');
   if(draftHeat!==previous.heating||!same(draftFuel,previous.fuel))conflict();}
  entry.heating=null;entry.fuel=null;patch={heating:'',fuel:null};
 }else{
  const product=previous.products.find(x=>x.id===row.productId);
  if(!product)throw new Error('Produit du rapport introuvable.');
  if(pending){
   const pd=(pending.products??[]).find(x=>x.id===product.id);
   if(!pd||pd.name!==product.name||pd.catalogId!==product.catalogId||pd.unit!==product.unit||num(pd.quantity,'Quantité',{fraction:true})!==product.quantity)conflict();
  }
  const quantity=input===null?null:num(input.quantity,'Quantité',{required:true,fraction:true});
  if(quantity===0)throw new Error('La quantité doit être supérieure à zéro ; utilisez Supprimer pour retirer la ligne.');
  if(quantity===product.quantity)return b;
  if(quantity!==null&&(!vet.measures.includes(product.unit)||product.price!=null&&!Number.isSafeInteger(vetAmount({...product,quantity}))))throw new Error('Vérifiez l’unité et le montant de ce produit.');
  entry.products=previous.products.flatMap(x=>x.id!==product.id?[x]:quantity===null?[]:[{...x,quantity}]);
  if(pending)patch={products:pending.products.flatMap(x=>x.id!==product.id?[x]:quantity===null?[]:[{...x,quantity:String(quantity)}])};
 }
 entry.rev=(previous.rev??0)+1;
 return {...b,...(row.category==='feed'?{sacks:Math.round(((b.sacks??0)-(previous.sacks??0)+(entry.sacks??0))*1000)/1000}:{}),
  ...(pending&&patch?{reportDrafts:{...reportDrafts(b),[date]:{...pending,...patch}}}:{}),
  reports:{...records(b),[date]:entry},
  localOutbox:[...queue(b),{id:mutationId,kind:'report',key:date,baseRevision:previous.serverRevision??null,payload:entry}]};
}
function priceProduct(b,d,productId,raw,mutationId,priceBasis,catalogId){
 const r=records(b)[d], row=r?.products.find(x=>x.id===productId);
 if(!r||!row)throw new Error('Produit du rapport introuvable.');
 if(row.price!=null)throw new Error('Ce produit est déjà valorisé.');
 if(!row.name?.trim()||row.quantity==null)throw new Error('Identifiez le produit et renseignez sa quantité dans le rapport avant de le valoriser.');
 num(raw,'Le prix unitaire',{required:true,rate:true});
 const draft=draftShape({...b,reportDrafts:{}},d);
 const next=saveReport(b,d,{...draft,products:draft.products.map(x=>x.id===productId?{...x,price:raw,priceBasis,...(catalogId?{catalogId}: {})}:x)},mutationId);
 const unsaved=reportDrafts(b)[d];
 if(!unsaved)return next;
 return {...next,reportDrafts:{...reportDrafts(next),[d]:{...unsaved,products:unsaved.products.map(x=>x.id===productId&&x.catalogId===row.catalogId&&x.unit===row.unit&&!String(x.price??'').trim()?{...x,price:raw,priceBasis,...(catalogId?{catalogId}: {})}:x)}}};
}
const heatingDays=b=>Object.keys(records(b)).filter(d=>records(b)[d].heating!=null).sort();
function heatingPosition(b,d){
 const days=heatingDays(b),i=days.indexOf(d);
 return i<0?null:{position:i+1,total:days.length,previous:days[i-1]??null,next:days[i+1]??null};
}
function editHeating(b,d,input,mutationId,expectedRev){
 assertActive(b);
 const previous=records(b)[d];
 if(previous?.heating==null)throw new Error('Aucun chauffage enregistré pour ce jour.');
 if(!mutationId)throw new Error('Identifiant de saisie absent.');
 if(queue(b).some(x=>x.id===mutationId))return b;
 if(previous.rev!==expectedRev)throw new Error('Ce rapport a changé. Revenez à la liste et rouvrez le chauffage.');
 const fuel=readFuel(input.fuel);
 // Old reports may only contain a global amount. Do not invent a fuel type.
 const heating=fuel?Math.round(fuel.quantity*fuel.price):previous.fuel?null:num(input.legacyAmount,'Le montant du chauffage',{required:true});
 if(heating===null)throw new Error('Choisissez le type de chauffage, puis la quantité et le prix unitaire.');
 if(previous.heating===heating&&JSON.stringify(previous.fuel??null)===JSON.stringify(fuel))return b;
 const entry={...previous,fuel,heating,rev:(previous.rev??0)+1};
 const draft=reportDrafts(b)[d];
 const patchDraft=draft?{reportDrafts:{...reportDrafts(b),[d]:{...draft,
  heating:fuel?'':String(heating),
  fuel:fuel?{...fuel,quantity:String(fuel.quantity),price:String(fuel.price)}:null,
 }}}:{};
 return {...b,...patchDraft,reports:{...records(b),[d]:entry},
  localOutbox:[...queue(b),{id:mutationId,kind:'report',key:d,baseRevision:previous.serverRevision??null,payload:entry}]};
}
function journal(b){
 const entries=[...(b.manualExpenses??[]).filter(x=>x.category!=='feedManual'||b.feedCostMode==='manual').map(x=>({...x,category:x.category==='feedManual'?'feed':x.category,source:'manual'}))];
 for(const [d,r] of Object.entries(records(b))){
  if(r.sacks!=null&&b.feedCostMode!=='manual')entries.push({id:d+'/feed',date:d,source:'report',category:'feed',label:'Aliment',quantity:r.sacks,amount:settings.reportFeedCost(b,r,bandDay(b,d)),feedRate:r.feedRate??null});
  if(r.heating!==null)entries.push({id:d+'/heating',date:d,source:'report',category:'heating',label:r.fuel?'Chauffage · '+r.fuel.type:'Chauffage',quantity:r.fuel?.quantity,amount:r.heating});
  for(const x of r.products)entries.push({id:d+'/'+x.id,productId:x.id,catalogId:x.catalogId,date:d,source:'report',category:'vet',label:photos.label(x),quantity:x.quantity,unit:x.unit,amount:vetAmount(x),...(x.photoId?{photoId:x.photoId,unidentified:!x.name?.trim()}: {})});
 }
 return entries.sort((a,b)=>(b.date??'').localeCompare(a.date??''));
}
// Veterinary expenses are a read-only aggregation of the original accounting rows.
function vetExpenses(b,includeRows=false){
 const rows=journal(b).filter(x=>x.category==='vet');
 const nameKey=x=>String(x.label??'').trim().normalize('NFC').toLocaleLowerCase('fr-FR').replace(/\s+/g,' ');
 const idsByName=new Map();
 for(const x of rows)if(x.catalogId){
  const ids=idsByName.get(nameKey(x))??new Set();ids.add(x.catalogId);idsByName.set(nameKey(x),ids);
 }
 const groups=new Map();
 for(const x of rows){
  const ids=idsByName.get(nameKey(x)),catalogId=x.unidentified?null:x.catalogId??(ids?.size===1?[...ids][0]:null);
  const id=x.unidentified?'unidentified':catalogId?'catalog:'+catalogId:'name:'+nameKey(x);
  let g=groups.get(id);
  if(!g){g={id,label:x.label,amount:0,pricedCount:0,missingCount:0,missingRowId:null};groups.set(id,g);}
  if(includeRows)(g.rows??=[]).push(x);
  if(x.amount===null){g.missingCount++;g.missingRowId??=x.id;}
  else{g.amount+=x.amount;g.pricedCount++;}
 }
 return [...groups.values()].sort((a,b)=>a.label.localeCompare(b.label,'fr'));
}
// Group the dated, actually recorded prices, never recalculate history for display.
function feedPeriods(b){
 const rows=journal(b).filter(x=>x.category==='feed'&&x.source==='report').sort((a,b)=>a.date.localeCompare(b.date));
 const periods=[];
 for(const row of rows){
  if(row.quantity==null)continue;
  const day=bandDay(b,row.date),stored=row.feedRate;
  const rule=settings.entryAt(settings.history(b),day);
  const stage=rule?.stages?.filter(x=>x.from<=day).at(-1);
  const link=(b.datedFeedTariffs??[]).filter(t=>t.id===stored?.tariffId&&(!stored.storeId||t.storeId===stored.storeId)&&t.from<=row.date).sort((a,b)=>a.from.localeCompare(b.from)).at(-1);
  const sharedStage=link?.totals.find(x=>x.from<=day&&(x.to===null||x.to>=day));
  const fallbackStage=settings.formulas[rule?.formulaId]?.stages.find(x=>day>=x.from&&(x.to===null||day<=x.to));
  const age=stored?.stageName??sharedStage?.name??(stage?'Âge '+(rule.stages.indexOf(stage)+1):fallbackStage?'Âge '+(settings.formulas[rule.formulaId].stages.indexOf(fallbackStage)+1):'Âge non défini');
  const formula=stored?.formulaName??rule?.name??(stored?null:settings.formulas[rule?.formulaId]?.name)??'Prix de bande';
  const price=stored?stored.price:row.amount!=null&&row.quantity>0?fallbackStage?.price??null:null;
  const identity=JSON.stringify([stored?.storeId??link?.storeId,stored?.tariffId,stored?.ruleId??(!stored?.tariffId?rule?.id:null),formula,age,stored?.stageId??sharedStage?.id??stage?.from??fallbackStage?.from,price]);
  let p=periods.at(-1);
  if(!p||p.identity!==identity){
   p={identity,formula,age,price,code:stored?.tariffCode??null,storeName:stored?.storeName??null,from:row.date,to:row.date,firstDay:day,lastDay:day,days:1,recordedDays:0,quantity:0,amount:0,missingQuantity:0};periods.push(p);
  }
  p.to=row.date;p.lastDay=day;p.days=p.lastDay-p.firstDay+1;p.recordedDays++;
  p.quantity+=row.quantity;
  if(row.amount==null)p.missingQuantity+=row.quantity;else p.amount+=row.amount;
 }
 return periods;
}
const totalCharges=b=>journal(b).reduce((sum,x)=>sum+(x.amount??0),settings.effectiveAmount(b,'costs'));
module.exports={heatingTotal,vetPreview,stamp,addDays,bandDay,period,scopeReportDay,records,reportDrafts,draftShape,saveDraft,saveReport,saveReportPeriod,reportEntered,cumulativeThroughDay,reportSummary,addExpense,changeManualExpense,changeReportExpense,priceProduct,heatingDays,heatingPosition,editHeating,journal,vetExpenses,feedPeriods,totalCharges};
