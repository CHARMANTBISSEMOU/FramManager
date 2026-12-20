'use strict';
const a=require('../access/model.cjs');
const feed=require('../feed/model.cjs');
const inventory=require('../inventory/model.cjs');
const rows=s=>s.moduleLinkRequests??[];
const requireThat=(ok,msg)=>{if(!ok)throw new Error(msg);};
const key=x=>typeof x==='string'&&/^[\w-]{1,90}$/.test(x);
const timing=at=>{requireThat(typeof at==='string'&&Number.isFinite(Date.parse(at)),'Date invalide.');return at;};
const findFarm=(o,id)=>o?.farms.find(f=>f.id===id);
const targetFor=(s,t)=>{
 const o=a.orgOf(s,t?.orgId);
 requireThat(o&&(!t.farmId||findFarm(o,t.farmId)),'Destination indisponible.');
 return o;
};
const sourceFor=(s,kind,source)=>{
 if(kind==='feed'){
  requireThat(feed.mine(s).some(x=>x.id===source?.storeId),'Magasin indisponible.');
  return {storeId:source.storeId};
 }
 requireThat(kind==='vet'&&inventory.canEdit(s,source?.orgId,source?.farmId,'vet'),'Pharmacie indisponible ou non autorisée.');
 return {orgId:source.orgId,farmId:source.farmId};
};
const sameScope=(a,b)=>a.orgId===b.orgId&&(a.farmId??null)===(b.farmId??null);
const sameSource=(a,b)=>a.storeId? a.storeId===b.storeId : sameScope(a,b);
const recipient=(s,r)=>{
 const o=a.orgOf(s,r.target.orgId);
 return Boolean(s.session&&s.session===r.recipientId&&s.session===o?.owner&&a.memberOf(o,s.session));
};
function request(s,input){
 requireThat(s.session&&key(input.id)&&!rows(s).some(x=>x.id===input.id),'Demande non valide ou déjà enregistrée.');
 const source=sourceFor(s,input.kind,input.source);
 const o=targetFor(s,input.target), farmId=input.target.farmId??null;
 const target={orgId:o.id,farmId};
 requireThat(a.memberOf(o,s.session)||(!farmId&&a.publicCard(o)),'Destination indisponible.');
 if(farmId)requireThat(a.canFarm(o,s.session,findFarm(o,farmId)),'Destination indisponible.');
 requireThat(a.memberOf(o,o.owner),'Destinataire indisponible.');
 if(input.kind==='vet')requireThat(!sameScope(source,target)&&inventory.enabled(o,'vet'),'Liaison de pharmacie indisponible.');
 requireThat(!rows(s).some(x=>x.kind===input.kind&&sameSource(source,x.source)&&sameScope(x.target,target)&&['pending','accepted'].includes(x.status)),'Cette liaison est déjà demandée ou approuvée.');
 return {...s,moduleLinkRequests:[...rows(s),{id:input.id,kind:input.kind,source,target,senderId:s.session,recipientId:o.owner,status:'pending',createdAt:timing(input.at)}]};
}
const change=(s,r,status,at)=>({...s,moduleLinkRequests:rows(s).map(x=>x===r?{...x,status,resolvedAt:timing(at),resolvedBy:s.session}:x)});
function decide(s,id,status,at){
 const r=rows(s).find(x=>x.id===id&&x.status==='pending');
 requireThat(r&&recipient(s,r)&&['accepted','refused'].includes(status),'Demande indisponible ou action réservée au PDG destinataire.');
 if(status==='accepted'){
  const org=targetFor(s,r.target);
  sourceFor({...s,session:r.senderId},r.kind,r.source);
  if(r.kind==='vet')requireThat(inventory.enabled(org,'vet'),'La pharmacie de destination est désactivée.');
 }
 return change(s,r,status,at);
}
function cancel(s,id,at){
 const r=rows(s).find(x=>x.id===id&&x.status==='pending'&&s.session&&x.senderId===s.session);
 requireThat(r,'Seul l’émetteur peut annuler une demande en attente.');
 return change(s,r,'cancelled',at);
}
const inbox=s=>rows(s).filter(r=>r.status==='pending'&&recipient(s,r));
const outbox=s=>rows(s).filter(r=>s.session&&r.senderId===s.session);
// Métadonnées de portée exacte : aucune lecture, migration ou mutualisation de stocks.
function approved(s,scope,kind){
 const o=a.orgOf(s,scope.orgId);
 if(!a.memberOf(o,s.session))return [];
 if(scope.farmId&&!a.canFarm(o,s.session,findFarm(o,scope.farmId)))return [];
 return rows(s).filter(r=>r.status==='accepted'&&sameScope(scope,r.target)&&(!kind||r.kind===kind)&&
  (r.kind!=='vet'||(scope.farmId?inventory.canRead(s,o.id,scope.farmId,'vet'):inventory.enabled(o,'vet')&&a.can(o,s.session,'farm.inventory.view'))));
}
module.exports={request,decide,cancel,inbox,outbox,approved};
