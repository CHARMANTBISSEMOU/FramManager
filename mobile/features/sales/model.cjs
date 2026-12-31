'use strict';
function stamp(date){
 const ms=Date.parse(date+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)throw new Error('Saisissez une date valide au format AAAA-MM-JJ.');
 return ms;
}
const bandDay=(b,d)=>(stamp(d)-stamp(b.arrivalDate))/86400000+1;
const clean=s=>String(s??'').trim().replace(/[\s\u00a0\u202f]/g,'');
function money(raw,label,{positive=false,optional=false}={}){
 const s=clean(raw), n=Number(s);
 if(!s&&optional)return 0;
 if(!/^\d+$/.test(s)||!Number.isSafeInteger(n)||(positive?n<=0:n<0))throw new Error(label+' doit être un entier '+(positive?'strictement positif.':'positif ou nul.'));
 return n;
}
const safe=n=>{if(!Number.isSafeInteger(n)||n<0)throw new Error('Le montant ou la quantité dépasse la limite prise en charge.');return n;};
const allSales=b=>b.salesRecords??{};
const allDrafts=b=>b.saleDrafts??{};
function checkDate(b,date){
 stamp(date);
 if(bandDay(b,date)<1)throw new Error('Cette date est antérieure à l’arrivée de la bande.');
}
function saleDraft(b,date,makeId){
 const stored=allDrafts(b)[date];
 if(stored)return stored;
 const prev=allSales(b)[date];
 return (prev?.lines??[{id:makeId(),label:'',quantity:'',unitPrice:'',discount:''}]).map(x=>({...x,quantity:String(x.quantity??''),unitPrice:String(x.unitPrice??''),discount:String(x.discount??'')}));
}
function compute(lines,{partial=false}={}){
 const ids=new Set(), result=[];
 let quantity=0,gross=0,discount=0,net=0;
 for(const [i,line] of lines.entries()){
   if(!saleLineEntered(line))continue;
  try{
   const label=String(line.label??'').trim(),id=line.id;
   if(!id||ids.has(id)||label.length>90)throw new Error('Référence de ligne invalide.');
   const q=money(line.quantity,'La quantité',{positive:true});
   const p=money(line.unitPrice,'Le prix unitaire');
   const rem=money(line.discount,'La remise',{optional:true});
   const before=safe(q*p);
   if(rem>before)throw new Error('La remise dépasse le total brut.');
   const totals=[safe(quantity+q),safe(gross+before),safe(discount+rem),safe(net+before-rem)];
   ids.add(id);
   result.push({id,label,quantity:q,unitPrice:p,discount:rem,gross:before,net:before-rem});
   [quantity,gross,discount,net]=totals;
  }catch(e){if(!partial)throw new Error('Ligne '+(i+1)+' : '+e.message);}
 }
 if(!partial&&!result.length)throw new Error('Ajoutez au moins une vente.');
 return {lines:result,quantity,gross,discount,net};
}
function saveDraft(b,date,lines){
 if(b.archived)throw new Error('Cette bande est en lecture seule.');
 checkDate(b,date);
 return {...b,saleDrafts:{...allDrafts(b),[date]:lines.map(x=>({...x}))}};
}
function saveSale(b,date,lines,mutationId){
 if(b.archived)throw new Error('Cette bande est en lecture seule.');
 checkDate(b,date);
 if(!mutationId)throw new Error('Identifiant de vente absent.');
 if((b.localOutbox??[]).some(x=>x.id===mutationId))return b;
 const summary=compute(lines),prior=allSales(b)[date];
 const stock=b.live+(prior?.quantity??0);
 if(!Number.isSafeInteger(stock-summary.quantity))throw new Error('Le solde déclaré dépasse la limite prise en charge.');
 const last=(b.localOutbox??[]).filter(x=>x.kind==='sale'&&x.key===date).at(-1);
 const sale={date,...summary,revision:(prior?.revision??(last?.payload?.deleted?last.payload.revision:0)??0)+1,serverRevision:prior?.serverRevision??null};
 const salesRecords={...allSales(b),[date]:sale};
 const saleDelta=Object.values(salesRecords).reduce((x,y)=>safe(x+y.net),0);
 const {[date]:ignored,...saleDrafts}=allDrafts(b);
 if(prior&&JSON.stringify(prior.lines)===JSON.stringify(summary.lines))return {...b,saleDrafts};
 return {...b,live:stock-sale.quantity,saleDelta,salesRecords,saleDrafts,localOutbox:[...(b.localOutbox??[]),{id:mutationId,kind:'sale',key:date,baseRevision:prior?.serverRevision??null,payload:sale}]};
}
function saleLineEntered(line){
 const hasValue=[line.label,line.quantity,line.unitPrice].some(x=>String(x??'').trim()!=='');
 const discount=clean(line.discount);
 return hasValue||discount!==''&&!/^0+$/.test(discount);
}
const saleEntered=lines=>lines.some(saleLineEntered);
// One effective declaration per day: an entered draft replaces that day's saved
// lines in the preview only. The journal itself is never modified here.
function cumulativeSales(b,through,{includeDrafts=true,currentLines}={}){
 checkDate(b,through);
 const saved=allSales(b),drafts=includeDrafts?{...allDrafts(b),...(currentLines===undefined?{}:{[through]:currentLines})}:{};
 const days=new Set([...Object.keys(saved),...Object.keys(drafts)]);
 let quantity=0,net=0,provisional=false,incomplete=false,overflow=false;
 for(const day of [...days].sort()){
  if(day<b.arrivalDate||day>through)continue;
  const draft=drafts[day],record=saved[day];
  if(!draft&&!record)continue;
  let dayQuantity=record?.quantity??0,dayNet=record?.net??0;
  if(Array.isArray(draft)&&saleEntered(draft)){
   const totals=compute(draft,{partial:true});
   const entered=draft.filter(line=>saleEntered([line]));
   provisional=true;incomplete=incomplete||totals.lines.length!==entered.length;
   const ids=new Set();dayQuantity=0;
   for(const line of entered){
    if(!line.id||ids.has(line.id))continue;ids.add(line.id);
    let q;try{q=money(line.quantity,'La quantité',{positive:true});}catch{continue;}
    if(!Number.isSafeInteger(dayQuantity+q)){overflow=true;continue;}
    dayQuantity+=q;
   }
   dayNet=totals.net;
  }else if(draft&&record){
   // An empty draft cannot erase a confirmed sale. Retain it and flag the draft.
   provisional=true;incomplete=true;
  }
  if(!Number.isSafeInteger(quantity+dayQuantity)||!Number.isSafeInteger(net+dayNet)){overflow=true;continue;}
  quantity+=dayQuantity;net+=dayNet;
 }
 return {quantity,net,provisional:provisional||overflow,incomplete:incomplete||overflow,overflow};
}
function saveSalePeriod(b,p,drafts,makeId){
 const checked=require('../reports/model.cjs').period(b,p.start,'end',p.end);
 return Object.keys(drafts).sort().filter(d=>d>=checked.start&&d<=checked.end&&saleEntered(drafts[d])).reduce((next,d)=>{
  try{return saveSale(next,d,drafts[d],makeId());}catch(e){const error=new Error(d+' : '+e.message,{cause:e});error.code=e.code;throw error;}
 },b);
}
// Recover every already-persisted draft of this band, without a date selection.
// A malformed day remains intact; each other complete day is saved once.
function saveAllDrafts(b,makeId){
 if(b.archived)throw new Error('Cette bande est en lecture seule.');
 let band=b;const saved=[],failed=[],empty=[];
 for(const [date,lines] of Object.entries(allDrafts(b)).sort(([a],[z])=>a.localeCompare(z))){
  try{
   if(!Array.isArray(lines))throw new Error('Brouillon invalide.');
   if(!saleEntered(lines)){empty.push(date);continue;}
   band=saveSale(band,date,lines,makeId());saved.push(date);
  }catch(e){failed.push({date,message:e.message});}
 }
 return {band,saved,failed,empty};
}
function participantFinance(b,id,raw){
 if(b.archived)throw new Error('Cette bande est en lecture seule.');
 if(!b.participants?.some(x=>x.id===id))throw new Error('Participant introuvable.');
 const capital=money(raw.capital,'Le capital initial',{optional:true}),withdrawn=money(raw.withdrawn,'Le montant retiré',{optional:true});
 return {...b,participants:b.participants.map(x=>x.id===id?{...x,capital,withdrawn}:x)};
}
module.exports={cumulativeSales,allSales,allDrafts,saleDraft,compute,saveDraft,saveSale,saveSalePeriod,saveAllDrafts,saleEntered,saleLineEntered,participantFinance};
