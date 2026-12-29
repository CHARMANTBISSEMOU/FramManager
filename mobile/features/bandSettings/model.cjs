'use strict';
const stock=require('../inventory/model.cjs'),sharedFeed=require('../feed/model.cjs');
const NUMBER=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const formulas={
 start:{id:'start',name:'Démarrage A',stages:[{from:1,to:14,price:15500},{from:15,to:null,price:15000}]},
 grow:{id:'grow',name:'Croissance B',stages:[{from:1,to:14,price:16200},{from:15,to:null,price:15500}]}
};
const sumParts=parts=>parts.reduce((n,p)=>n+Number(p.subjects||0),0);
const percentage=(count,received)=>received?NUMBER.format(count*100/received)+' %':'—';
const digits=(s)=>String(s??'').replace(/[\s\u00a0\u202f]/g,'');
function whole(s,name,{zero=false}={}){
 const clean=digits(s);
 const n=Number(clean);
 if(!/^\d+$/.test(clean)||!Number.isSafeInteger(n)||(zero?n<0:n<1))throw new Error(name+' doit être un entier '+(zero?'positif ou nul.':'strictement positif.'));
 return n;
}
const assertEditable=b=>{if(b.archived)throw new Error('La bande archivée est en lecture seule.');};
const list=b=>b.participants??[];
function changeParticipants(b,draft){
 assertEditable(b);
 const seen=new Set(),ids=new Set();
 if(list(b).some(p=>(p.partnerLink||p.capitalMovements?.length)&&!draft.some(x=>x.id===p.id)))throw new Error('Un participant avec un compte lié ou des mouvements ne peut pas être supprimé. Conservez son historique.');
 const next=draft.map(row=>{
  const name=String(row.name??'').trim(),id=row.id;
  if(!name||name.length>70||!id||seen.has(name.toLocaleLowerCase())||ids.has(id))throw new Error('Indiquez un nom différent pour chaque participant.');
  seen.add(name.toLocaleLowerCase());ids.add(id);
  const former=list(b).find(p=>p.id===id);
  return {...former,id,name,subjects:whole(row.subjects,'Le nombre de sujets',{zero:true})};
 });
 if(sumParts(next)>b.received)throw new Error('Le total attribué dépasse l’effectif initial.');
 return {...b,participants:next};
}
function correctInitial(b,v,type){
 assertEditable(b);
 const received=whole(v,'Le nombre de poussins'), nextType=String(type??'').trim();
 if(!nextType||nextType.length>70)throw new Error('Indiquez le type de poussins.');
 const live=b.live+(received-b.received);
 if(!Number.isSafeInteger(live))throw new Error('Le nombre corrigé est inférieur aux sorties déjà comptabilisées.');
 return {...b,received,type:nextType,live};
}
const adjustments=b=>b.financialAdjustments??[];
function effectiveAmount(b,target){
 const base=target==='sales'?b.sales+(b.saleDelta??0):b.costs;
 return adjustments(b).filter(x=>x.target===target).reduce((n,x)=>n+x.amount,base);
}
function financial(b,input){
 assertEditable(b);
 if(!['sales','costs'].includes(input.target)||!['add','subtract'].includes(input.direction))throw new Error('Sélectionnez le montant et le sens de correction.');
 const n=whole(input.amount,'Le montant'),reason=String(input.reason??'').trim();
 if(!reason||reason.length>300)throw new Error('Saisissez un motif de 1 à 300 caractères.');
 if(!input.id||adjustments(b).some(x=>x.id===input.id))throw new Error('Cet ajustement est déjà enregistré.');
 const amount=input.direction==='subtract'?-n:n;
 const before=effectiveAmount(b,input.target),after=before+amount;
 if(!Number.isSafeInteger(after)||after<0)throw new Error('Le montant corrigé ne peut pas devenir négatif.');
 return {...b,financialAdjustments:[...adjustments(b),{id:input.id,target:input.target,amount,reason,createdAt:input.createdAt,before,after}]};
}
const base=()=>[{id:'initial',formulaId:'start',day:1}];
const history=b=>b.feedChanges??base();
function activeTimeline(changes){
 return changes.reduce((rows,item)=>[...rows.filter(x=>x.day<item.day),item],[]);
}
function entryAt(changes,day){return activeTimeline(changes).filter(x=>x.day<=day).at(-1);}
function dateAt(b,day){
 const epoch=Date.parse(b.arrivalDate+'T00:00:00Z');
 return new Date(epoch+(day-1)*86400000).toISOString().slice(0,10);
}
function costAt(changes,day,sacks){
 if(typeof sacks!=='number'||!Number.isFinite(sacks)||sacks<0)return null;
 const rule=entryAt(changes,day);
 const stage=formulas[rule?.formulaId]?.stages.find(x=>day>=x.from&&(x.to===null||day<=x.to));
 if(stage?.price==null)return null;
 const cost=Math.round(sacks*stage.price);
 return Number.isSafeInteger(cost)?cost:null;
}
function referenceAt(changes,day,date,items=[]){
 const rule=entryAt(changes,day);
 if(!rule?.stages)return null;
 const stage=rule.stages.filter(x=>x.from<=day).at(-1);
 if(!stage)return null;
 const item=items.find(x=>x.id===stage.itemId);
 const price=stage.override??stock.priceAt(item,date)?.amount??null;
 return {itemId:stage.itemId??null,price,ruleId:rule.id,formulaName:rule.name,stageId:'age-'+(rule.stages.indexOf(stage)+1),stageName:'Âge '+(rule.stages.indexOf(stage)+1)};
}
function bandReference(state,b,day,date,items=[]){
 const local=referenceAt(history(b),day,date,items);
 const override=(b.feedOverrides??[]).filter(x=>day>=x.from&&day<=x.to).at(-1);
 if(override)return override.price===null?(sharedFeed.reference(state,b,date)??local):{...(sharedFeed.reference(state,b,date)??local??{}),tariffId:null,tariffCode:null,storeId:null,storeName:null,itemId:local?.itemId??null,price:override.price,source:'band'};
 const dated=require('../feed/recipes.cjs').bandTariff(b,date);
 if(dated)return dated;
 if(local?.price!=null&&entryAt(history(b),day)?.stages?.filter(x=>day>=x.from).at(-1)?.override!=null)return local;
 return sharedFeed.reference(state,b,date)??local;
}
function previewOverride(state,b,input,items=[]){
 assertEditable(b);
 const from=whole(input.from,'Le premier âge');
 const to=String(input.to??'').trim()?whole(input.to,'Le dernier âge'):3650;
 if(from>to||to>3650)throw new Error('Vérifiez les âges de début et de fin.');
 const price=input.useStore?null:whole(input.price,'Le prix par sac',{zero:true});
 if(!input.id||(b.feedOverrides??[]).some(x=>x.id===input.id))throw new Error('Cette correction existe déjà.');
 const next={...b,feedOverrides:[...(b.feedOverrides??[]),{id:input.id,from,to,price}]};
 const reports={...next.reports},rows=[];
 for(const r of Object.values(reports)){
  const day=Math.round((Date.parse(r.date+'T00:00:00Z')-Date.parse(b.arrivalDate+'T00:00:00Z'))/86400000)+1;
  if(day<from||day>to||r.sacks==null)continue;
  const feedRate=bandReference(state,next,day,r.date,items);
  rows.push({date:r.date,day,before:reportFeedCost(b,r,day),after:r.sacks===0?0:referenceCost(feedRate,r.sacks)});
  reports[r.date]={...r,feedRate};
 }
 return {band:{...next,reports},rows};
}
function referenceCost(ref,sacks){
 const amount=ref?.price==null?null:Math.round(ref.price*sacks);
 return Number.isSafeInteger(amount)?amount:null;
}
function reportFeedCost(b,r,day){
 if(r.sacks===0)return 0;
 return Object.hasOwn(r,'feedRate')?referenceCost(r.feedRate,r.sacks):costAt(history(b),day,r.sacks);
}
function verifyFormula(b,input,items=[]){
 assertEditable(b);
 const day=whole(input.day,'Le jour de prise d’effet');
 if(day>3650)throw new Error('Jour de prise d’effet hors plage.');
 if(!Array.isArray(input.stages))throw new Error('Associez les aliments ou renseignez leurs prix.');
 if(!input.id||history(b).some(x=>x.id===input.id))throw new Error('Ce changement est déjà enregistré.');
 const name=String(input.name??'').trim();
 if(!name||name.length>70)throw new Error('Indiquez un nom de formule.');
 const stages=input.stages.map((row,index)=>{
  const from=whole(row.from,'Le début du stade');
  if(from>3650||(index===0&&from!==1))throw new Error('Le premier stade commence au jour 1.');
  const itemId=row.itemId||null;
  if(itemId&&!items.some(x=>x.id===itemId&&!x.archived&&x.unit==='sac'))throw new Error('Choisissez un aliment actif de cette ferme.');
  const override=digits(row.override)?whole(row.override,'Le prix du sac',{zero:true}):null;
  if(!itemId&&override===null)throw new Error('Sélectionnez un aliment ou indiquez le prix du sac.');
  return {from,itemId,override};
 });
 if(!stages.length||stages.some((s,i)=>i>0&&s.from<=stages[i-1].from))throw new Error('Les jours de début des stades doivent être croissants.');
 const next={id:input.id,name,stages,day,createdAt:input.createdAt};
 const beforeRules=history(b), nextRules=[...beforeRules,next];
 const reports=Object.values(b.reports??{}).filter(r=>r.date>=b.arrivalDate&&r.date>=dateAt(b,day)&&r.sacks!==null&&r.sacks!==undefined).map(r=>{
   const reportDay=Math.round((Date.parse(r.date+'T00:00:00Z')-Date.parse(b.arrivalDate+'T00:00:00Z'))/86400000)+1;
   const rate=referenceAt(nextRules,reportDay,r.date,items);
   return {date:r.date,day:reportDay,sacks:r.sacks,before:reportFeedCost(b,r,reportDay),after:r.sacks===0?0:referenceCost(rate,r.sacks),rate};
 }).sort((a,b)=>a.day-b.day);
 const totals=key=>reports.some(x=>x[key]===null)?null:reports.reduce((n,r)=>n+r[key],0);
 const before=totals('before'),after=totals('after');
 return {next,day,date:dateAt(b,day),reports,before,after,delta:before===null||after===null?null:after-before};
}
function confirmFormula(b,input,items=[],expected){
 const preview=verifyFormula(b,input,items);
 if(expected&&JSON.stringify(preview.reports)!==JSON.stringify(expected.reports))throw new Error('Les prix ou les rapports ont changé. Vérifiez à nouveau l’impact.');
 const reports={...b.reports};
 for(const row of preview.reports)reports[row.date]={...reports[row.date],feedRate:row.rate};
 return {...b,reports,feedChanges:[...history(b),preview.next]};
}
module.exports={formulas,sumParts,percentage,changeParticipants,correctInitial,effectiveAmount,financial,adjustments,history,bandReference,previewOverride,referenceAt,referenceCost,reportFeedCost,activeTimeline,entryAt,dateAt,costAt,verifyFormula,confirmFormula};
