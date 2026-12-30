'use strict';
const inv=require('../inventory/model.cjs'),access=require('../access/model.cjs'),{idOK}=require('../publicDirectory/model.cjs');
const validCommandId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{8,60}$/.test(id);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function normalizeMovement(value){
 if(!value||!['feed','vet'].includes(value.kind)||!idOK(value.itemId)||!inv.units[value.kind].includes(value.unit)||!['in','out','purchase'].includes(value.direction)||!validDate(value.date))throw Error('Mouvement partagé invalide.');
 const purchase=value.direction==='purchase';
 if(purchase&&(value.kind!=='vet'||!['g','ml'].includes(value.unit)))throw Error('Un achat vétérinaire nécessite un produit en g ou ml.');
 const qty=String(value.quantity??'').trim().replace(',','.'),reason=purchase?'Achat':String(value.reason??'').trim().replace(/\s+/g,' ');
 if(!/^\d+(?:\.\d{1,3})?$/.test(qty)||reason.length<2||reason.length>140)throw Error('Quantité ou motif invalide.');
 const [whole,fraction='']=qty.split('.'),factor=purchase&&['kg','L'].includes(value.measure)?1000:1;
 if(purchase&&value.measure&&!([value.unit,value.unit==='g'?'kg':'L'].includes(value.measure)))throw Error('Unité d’achat incompatible.');
 const quantityMilli=(Number(whole)*1000+Number(fraction.padEnd(3,'0')))*factor;
 if(!Number.isSafeInteger(quantityMilli)||quantityMilli<=0||quantityMilli>1e12)throw Error('Quantité invalide.');
 const raw=String(value.amountTotal??'').trim().replace(/[ \u00a0\u202f]/g,'');
 if(raw&&(!purchase||!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>1e12))throw Error('Prix total en FCFA invalide.');
 return {kind:value.kind,itemId:value.itemId,unit:value.unit,direction:value.direction,date:value.date,quantityMilli,reason,...(raw?{amountTotal:Number(raw)}:{})};
}
function fromMilli(value){
 if(!Number.isSafeInteger(value.quantityMilli)||value.quantityMilli<1||value.quantityMilli>1e12)throw Error('Quantité non conforme.');
 return normalizeMovement({...value,measure:undefined,quantity:String(value.quantityMilli/1000)});
}
function applyMovement(state,scope,command){
 if(!validCommandId(command.id)||typeof command.writerUid!=='string'||!command.writerUid)throw Error('Déclaration non identifiable.');
 const payload=fromMilli(command.payload),org=access.orgOf(state,scope.orgId);
 if(org?.owner!==state.session)throw Error('Seul le PDG peut intégrer cette déclaration.');
 const data=inv.list(state,scope.orgId,scope.farmId,payload.kind);
 const id='shared-stock-'+command.id,prior=data.movements.find(m=>m.id===id);
 if(prior){
  if(prior.sharedWriterUid!==command.writerUid||prior.itemId!==payload.itemId||prior.date!==payload.date||prior.deltaMilli!==(payload.direction==='out'?-1:1)*payload.quantityMilli||prior.reason!==payload.reason||((payload.direction==='purchase')!==(prior.sharedPurchase===true))||(payload.direction==='purchase'&&prior.sharedOriginalPurchaseTotal!==(payload.amountTotal??null)))throw Error('Identifiant distant déjà utilisé : comparaison nécessaire.');
  return state;
 }
 const item=data.items.find(x=>x.id===payload.itemId);
 if(!item||item.archived||item.unit!==payload.unit)throw Error('Article absent, archivé ou unité modifiée : déclaration à vérifier.');
 const next=payload.direction==='purchase'
  ?inv.vetPurchase(state,scope.orgId,scope.farmId,payload.itemId,{id,date:payload.date,quantity:payload.quantityMilli/1000,measure:payload.unit,total:payload.amountTotal??''})
  :inv.recordMovement(state,scope.orgId,scope.farmId,payload.kind,payload.itemId,{id,date:payload.date,direction:payload.direction,quantity:payload.quantityMilli/1000,reason:payload.reason});
 return {...next,organisations:next.organisations.map(o=>o.id!==scope.orgId?o:{...o,farms:o.farms.map(f=>f.id!==scope.farmId?f:{...f,inventory:{...f.inventory,[payload.kind]:{...f.inventory[payload.kind],movements:f.inventory[payload.kind].movements.map(m=>m.id===id?{...m,sharedWriterUid:command.writerUid,sharedCommandId:command.id,...(payload.direction==='purchase'?{sharedPurchase:true,sharedOriginalPurchaseTotal:payload.amountTotal??null}:{})}:m)}}})})};
}
module.exports={normalizeMovement,fromMilli,validCommandId,applyMovement};
