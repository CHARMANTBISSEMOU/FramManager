'use strict';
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
 if(!Number.isSafeInteger(live)||live<0)throw new Error('Le nombre corrigé est inférieur aux sorties déjà comptabilisées.');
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
function verifyFormula(b,input){
 assertEditable(b);
 const day=whole(input.day,'Le jour de prise d’effet');
 if(day>3650)throw new Error('Jour de prise d’effet hors plage.');
 if(!formulas[input.formulaId])throw new Error('Sélectionnez la nouvelle formule.');
 if(!input.id||history(b).some(x=>x.id===input.id))throw new Error('Ce changement est déjà enregistré.');
 const next={id:input.id,formulaId:input.formulaId,day,createdAt:input.createdAt};
 const beforeRules=history(b), nextRules=[...beforeRules,next];
 const reports=Object.values(b.reports??{}).filter(r=>r.date>=b.arrivalDate&&r.date>=dateAt(b,day)&&r.sacks!==null&&r.sacks!==undefined).map(r=>{
   const reportDay=Math.round((Date.parse(r.date+'T00:00:00Z')-Date.parse(b.arrivalDate+'T00:00:00Z'))/86400000)+1;
   return {date:r.date,day:reportDay,sacks:r.sacks,before:costAt(beforeRules,reportDay,r.sacks),after:costAt(nextRules,reportDay,r.sacks)};
 }).sort((a,b)=>a.day-b.day);
 const totals=key=>reports.some(x=>x[key]===null)?null:reports.reduce((n,r)=>n+r[key],0);
 const before=totals('before'),after=totals('after');
 return {next,day,date:dateAt(b,day),reports,before,after,delta:before===null||after===null?null:after-before};
}
function confirmFormula(b,input){
 const preview=verifyFormula(b,input);
 return {...b,feedChanges:[...history(b),preview.next]};
}
module.exports={formulas,sumParts,percentage,changeParticipants,correctInitial,effectiveAmount,financial,adjustments,history,activeTimeline,entryAt,dateAt,costAt,verifyFormula,confirmFormula};
