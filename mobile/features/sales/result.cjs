'use strict';
const {bilanBande}=require('../../core/bilan.cjs');
const {effectiveAmount}=require('../bandSettings/model.cjs');
const {journal,totalCharges}=require('../reports/model.cjs');
const participantsOf=b=>b.participants??[];
const pm=require('../partners/movements.cjs');
function withMovements(person,result){
 const moves=pm.effective(person.capitalMovements??[]);if(!moves.length)return result;
 const t=pm.totals(moves),retrait=pm.add(result.retrait,t.out);
 return {...result,apports:t.in,retrait,soldeRestant:pm.add(pm.add(result.soldeRestant,t.in),-t.out),capitalMovements:moves};
}
function getResult(band){
 const b=band;
 const people=participantsOf(b), byId=new Map(people.map(x=>[x.id,x]));
 const connected=people.filter(x=>x.subjects>0).map(x=>({id:x.id,sujets:x.subjects,capitalInitial:x.capital??0,retraits:[x.withdrawn??0]}));
 const missing=journal(b).filter(x=>x.amount===null).map(()=>null);
 const base=bilanBande({sujetsRecus:b.received,morts:b.deaths,consommes:b.consumed,vendus:b.received-b.deaths-b.consumed-b.live,
   charges:[totalCharges(b),...missing],ventes:[effectiveAmount(b,'sales')],participants:connected,archivee:b.archived===true});
 const allocated = connected.length===0 ? null : b.received - people.reduce((sum,x)=>sum+x.subjects,0);
 const shares=new Map(base.participants.map(x=>[x.id,x]));
 return {...base,archived:!!b.archived,ecartAttribution:allocated,participants:allocated===0?people.map(person=>{
   const x=shares.get(person.id);
   return withMovements(person,x?{...x,name:byId.get(x.id).name}:{id:person.id,name:person.name,sujets:0,pourcentage:0,recettes:0,charges:0,resultat:0,capitalInitial:person.capital??0,retrait:person.withdrawn??0,soldeRestant:(person.capital??0)-(person.withdrawn??0)});
 }):[]};
}
function pdfSource(band,kind,personId=null){
 if(!['band','part','all'].includes(kind))throw new Error('Format PDF inconnu.');
 const result=getResult(band);const participant=kind==='part'?result.participants.find(x=>x.id===personId):null;
 if(kind==='part'&&!participant)throw new Error('Bilan individuel indisponible : vérifiez la répartition.');
 if(kind==='all'&&!result.participants.length)throw new Error('Aucun participant valorisable : vérifiez la répartition.');
 return {kind,bandName:band.name,date:band.arrivalDate,mode:result.archived?(result.provisoire?'Archivée · Montants provisoires':'Archivée'):'Provisoire',
  result:kind==='band'?{recettes:result.recettes,charges:result.chargesConfirmees,profit:result.resultat,chargesSansPrix:result.chargesSansPrix,sujetsRecus:result.sujetsRecus,stock:result.stock}:undefined,
  participants:kind==='part'?[participant]:kind==='all'?result.participants:undefined};
}
module.exports={getResult,pdfSource};
