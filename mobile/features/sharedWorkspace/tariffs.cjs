'use strict';
const a=require('../access/model.cjs'),recipes=require('../feed/recipes.cjs'),linked=require('../moduleLinks/linked-data.cjs'),{idOK}=require('../publicDirectory/model.cjs');
const {validCommandId}=require('./stock-command.cjs');
const getBand=(state,scope)=>a.orgOf(state,scope.orgId)?.farms.find(f=>f.id===scope.farmId)?.bands.find(b=>b.id===scope.bandId);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const label=v=>typeof v==='string'&&v.trim()&&v.length<=90;
const amount=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const ensure=(ok,msg)=>{if(!ok)throw Error(msg);};
function cleanCatalog(value){
 ensure(value&&typeof value.active==='boolean'&&typeof value.manual==='boolean'&&Array.isArray(value.tariffs)&&value.tariffs.length<=150,'Catalogue des tarifs indisponible.');
 const seen=new Set();
 const tariffs=value.tariffs.map(r=>{
  ensure(r&&idOK(r.storeId)&&idOK(r.tariffId)&&label(r.storeName)&&label(r.formulaName)&&Number.isSafeInteger(r.code)&&r.code>0&&date(r.referenceDate)&&Array.isArray(r.stages)&&r.stages.length<=40&&r.stages.length>0,'Tarif partagé invalide.');
  const key=r.storeId+'/'+r.tariffId;ensure(!seen.has(key),'Tarif dupliqué.');seen.add(key);
  const stageIds=new Set();
  const stages=r.stages.map(x=>{ensure(x&&idOK(x.id)&&!stageIds.has(x.id)&&label(x.name)&&Number.isSafeInteger(x.from)&&x.from>=1&&x.from<=3650&&(x.to===null||Number.isSafeInteger(x.to)&&x.to>=x.from&&x.to<=3650)&&amount(x.amount),'Prix partagé invalide.');stageIds.add(x.id);return {id:x.id,name:x.name,from:x.from,to:x.to,amount:x.amount};});
  return {storeId:r.storeId,tariffId:r.tariffId,storeName:r.storeName,formulaName:r.formulaName,code:r.code,referenceDate:r.referenceDate,stages};
 });
 return {active:value.active,manual:value.manual,tariffs};
}
function sources(state,scope,band){
 // A store is visible only if approved for this farm/company or previously
 // applied to this specific band. Never expose unrelated stores or ingredients.
 const allowed=new Map();
 for(const s of linked.available(state,scope).filter(x=>x.kind==='feed'))allowed.set(s.storeId,{storeId:s.storeId,title:s.title,tariffs:s.tariffs});
 for(const t of band.datedFeedTariffs??[]){
  const s=(state.feedStores??[]).find(x=>x.id===t.storeId&&x.owner===state.session);
  if(s&&!allowed.has(s.id))allowed.set(s.id,{storeId:s.id,title:s.name,tariffs:s.tariffs??[]});
 }
 return [...allowed.values()];
}
function bandTariffCatalog(state,scope){
 const org=a.orgOf(state,scope.orgId),b=getBand(state,scope);
 ensure(org?.owner===state.session&&b,'Bande non autorisée.');
 const available=sources(state,scope,b).flatMap(s=>s.tariffs.map(t=>({storeId:s.storeId,storeName:s.title,tariffId:t.id,formulaName:t.formulaName,code:t.code,referenceDate:t.effectiveDate,stages:t.totals})));
 return cleanCatalog({active:!b.archived,manual:b.feedCostMode==='manual',tariffs:available});
}
function normalizeTariffRequest(input){
 ensure(input&&idOK(input.storeId)&&idOK(input.tariffId)&&date(input.date),'Choisissez un tarif et une date d’effet valide.');
 return {storeId:input.storeId,tariffId:input.tariffId,date:input.date};
}
function applyTariffRequest(state,scope,command){
 ensure(validCommandId(command.id)&&typeof command.writerUid==='string'&&command.writerUid,'Déclaration non identifiable.');
 const payload=normalizeTariffRequest(command.payload),org=a.orgOf(state,scope.orgId),b=getBand(state,scope);
 ensure(org?.owner===state.session&&b,'Bande indisponible.');
 const prior=(b.sharedTariffOperations??[]).find(x=>x.id===command.id);
 if(prior){ensure(prior.writerUid===command.writerUid&&JSON.stringify(prior.payload)===JSON.stringify(payload),'Identifiant de tarif déjà utilisé.');return state;}
 ensure(!b.archived,'Bande archivée.');
 ensure(b.feedCostMode!=='manual','Cette bande utilise les dépenses d’aliment manuelles.');
 const store=sources(state,scope,b).find(x=>x.storeId===payload.storeId),tariff=store?.tariffs.find(t=>t.id===payload.tariffId);
 ensure(tariff,'Tarif non autorisé ou magasin non lié à cette bande.');
 return a.updateBand(state,scope.orgId,scope.farmId,scope.bandId,old=>{
  const next=recipes.applyTariffToBand(state,old,{id:store.storeId,name:store.title},tariff,payload.date);
  return {...next,sharedTariffOperations:[...(old.sharedTariffOperations??[]),{id:command.id,writerUid:command.writerUid,payload}]};
 },'band.manage');
}
function tariffScopesFor(state,requests,uid){
 const out=new Map();
 for(const row of requests){
  const o=a.orgOf(state,row.orgId);
  if(row.status!=='accepted'||!row.grant?.rights.includes('band.expenses')||!row.grant.rights.includes('band.expenses.write')||o?.owner!==state.session||o.directoryOnlineUid!==uid)continue;
  for(const [farmId,f] of Object.entries(row.grant.farms))for(const bandId of Object.keys(f.bands)){
   const scope={orgId:o.id,farmId,bandId}; if(getBand(state,scope))out.set(JSON.stringify(scope),scope);
  }
 }
 return [...out.values()];
}
const tariffWriterAllowed=(requests,scope,writerUid)=>requests.some(r=>r.status==='accepted'&&r.orgId===scope.orgId&&r.requesterUid===writerUid&&r.grant?.rights.includes('band.expenses.write')&&r.grant.rights.includes('band.expenses')&&!!r.grant.farms?.[scope.farmId]?.bands?.[scope.bandId]);
async function syncTariffRequests({api,scope,uid,getState,commit,alive=()=>true,authorized=()=>true}){
 const result={applied:0,needsReview:0,invalid:0};
 const page=await api.listTariffCommands(scope,uid);result.invalid=page.invalid?.length??0;
 for(const command of page.items){
  if(!alive())return result;
  let problem=null;
  try{const current=getState(),next=applyTariffRequest(current,scope,command);if(next!==current)ensure(authorized(command.writerUid),'Les droits de saisie des dépenses et des prix ont été retirés.');}catch(e){problem=String(e.message??e).slice(0,200);}
  if(problem){if(!alive())return result;await api.acknowledgeTariffCommand(scope,command.id,'needs_review',problem,uid);result.needsReview++;continue;}
  await commit(s=>{if(!alive())throw Error('Session modifiée.');const next=applyTariffRequest(s,scope,command);if(next!==s&&!authorized(command.writerUid))throw Error('Droits modifiés.');return next;});
  if(!alive())return result;
  await api.acknowledgeTariffCommand(scope,command.id,'applied','Tarif appliqué à cette bande.',uid);result.applied++;
 }
 return result;
}
module.exports={cleanCatalog,bandTariffCatalog,normalizeTariffRequest,applyTariffRequest,tariffScopesFor,tariffWriterAllowed,syncTariffRequests};
