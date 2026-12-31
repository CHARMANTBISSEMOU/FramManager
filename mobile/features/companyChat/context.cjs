'use strict';
const a=require('../access/model.cjs');
const {idOK}=require('../publicDirectory/model.cjs');
const {validDate}=require('../sharedWorkspace/records.cjs');
const {hasRight}=require('../sharedWorkspace/grant.cjs');
const right=kind=>kind==='report'?'band.reports':kind==='sale'?'band.sales':null;
const kindName=k=>k==='report'?'Rapport':k==='sale'?'Vente':null;
function scope(value){
 if(!value||![value.orgId,value.farmId,value.bandId].every(idOK)||!right(value.kind))throw Error('Contexte de discussion invalide.');
 return {orgId:value.orgId,farmId:value.farmId,bandId:value.bandId,kind:value.kind};
}
function anchor(value){
 const s=scope(value);
 if(!validDate(value.date))throw Error('Date de discussion invalide.');
 return {...s,date:value.date};
}
const scopeId=s=>{const x=scope(s);return [x.orgId,x.farmId,x.bandId,x.kind].join('/');};
const anchorId=x=>scopeId(x)+'/'+anchor(x).date;
function localAccess(state,value){
 const s=scope(value),org=a.orgOf(state,s.orgId),farm=org?.farms.find(f=>f.id===s.farmId),band=farm?.bands.find(b=>b.id===s.bandId);
 const allowed=a.canBand(org,state.session,farm,band)&&a.can(org,state.session,right(s.kind));
 return allowed?{org,farm,band,read:true,write:!band.archived&&a.can(org,state.session,right(s.kind)+'.write')}:null;
}
function remoteAccess(member,value){
 const s=scope(value),farm=member?.grant?.farms?.[s.farmId],band=farm?.bands?.[s.bandId];
 return member?.orgId===s.orgId&&member.status==='accepted'&&hasRight(member.grant,s.farmId,s.bandId,right(s.kind))?
 {org:{id:s.orgId,name:member.companyName},farm,band,read:true}:null;
}
function validDay(info,x){return !!info&&validDate(x.date)&&x.date>=info.band.arrivalDate;}
function label(info,value){const x=anchor(value);if(!validDay(info,x))throw Error('Journée indisponible.');return kindName(x.kind)+' du '+x.date+' · '+info.farm.name+' / '+info.band.name;}
function localDestination(state,value){
 const x=anchor(value),info=localAccess(state,x);if(!validDay(info,x))throw Error('Vous n’avez pas accès à cette journée.');
 const {date,kind,...ids}=x;
 return kind==='report'?{...ids,name:'report-day',date,period:{start:date,end:date,count:1}}:{...ids,name:info.write?'sales-edit':'sales-read',saleDate:date};
}
function remoteDestination(member,value){
 const x=anchor(value),info=remoteAccess(member,x);if(!validDay(info,x))throw Error('Vous n’avez pas accès à cette journée.');
 return {...x,name:'shared-entry',period:{start:x.date,end:x.date,count:1}};
}
function localScopes(state,orgId){
 const org=a.orgOf(state,orgId);if(!org)return [];
 return org.farms.flatMap(f=>f.bands.flatMap(b=>['report','sale'].flatMap(kind=>{const x={orgId,farmId:f.id,bandId:b.id,kind};return localAccess(state,x)?[{...x,farmName:f.name,bandName:b.name,arrivalDate:b.arrivalDate}]:[];})));
}
function remoteScopes(member){
 if(member?.status!=='accepted'||!member.grant)return [];
 return Object.entries(member.grant.farms).flatMap(([farmId,f])=>Object.entries(f.bands).flatMap(([bandId,b])=>['report','sale'].flatMap(kind=>{const x={orgId:member.orgId,farmId,bandId,kind};return remoteAccess(member,x)?[{...x,farmName:f.name,bandName:b.name,arrivalDate:b.arrivalDate}]:[];})));
}
const validMessageId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(id);
const text=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>2000)throw Error('Saisissez un message de 1 à 2 000 caractères.');return value.trim();};
function localHistory(state,x){
 const s=scope(x);if(!localAccess(state,s))throw Error('Conversation non autorisée.');
 return (a.orgOf(state,s.orgId).companyChat??[]).filter(m=>{try{return m.type==='context'&&scopeId(m.context)===scopeId(s)&&!!localAccess(state,m.context)&&validDay(localAccess(state,m.context),m.context);}catch{return false;}});
}
function addLocal(state,value,id,body,now=new Date()){
 const x=anchor(value),info=localAccess(state,x);if(!validDay(info,x))throw Error('Conversation non autorisée.');
 if(!validMessageId(id))throw Error('Message invalide.');
 const message=text(body),member=a.memberOf(info.org,state.session),rows=info.org.companyChat??[];
 const prior=rows.find(m=>m.id===id);
 if(prior){if(prior.authorId===member.id&&prior.type==='context'&&anchorId(prior.context)===anchorId(x)&&prior.text===message)return state;throw Error('Identifiant de message déjà utilisé.');}
 const item={id,type:'context',context:x,text:message,authorId:member.id,authorName:(state.localProfile?.id===member.id?state.localProfile.name:null)??member.name??'Membre',at:now.toISOString()};
 return {...state,organisations:state.organisations.map(o=>o.id===x.orgId?{...o,companyChat:[...rows,item]}:o)};
}
module.exports={scope,anchor,scopeId,anchorId,right,kindName,localAccess,remoteAccess,validDay,label,localDestination,remoteDestination,localScopes,remoteScopes,validMessageId,text,localHistory,addLocal};
