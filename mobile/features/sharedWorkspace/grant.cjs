'use strict';
const {idOK}=require('../publicDirectory/model.cjs');
const access=require('../access/model.cjs');
// Only modules whose remote granular records are implemented can be granted.
// Sending an invitation never exposes backups, capital or unrelated farms.
const sharedRights=['band.reports','band.reports.write','band.sales','band.sales.write','band.expenses','band.expenses.write','band.result','farm.inventory.view','farm.inventory.manage'];
const validName=v=>typeof v==='string'&&v.trim().length>1&&v.length<=70;
function validateGrant(grant){
 if(!grant||!validName(grant.role)||!Array.isArray(grant.rights)||grant.rights.length>sharedRights.length||
 !grant.rights.every(x=>sharedRights.includes(x))||new Set(grant.rights).size!==grant.rights.length||
 !grant.rights.every(x=>!x.endsWith('.write')||grant.rights.includes(x.slice(0,-6)))||
 (grant.rights.includes('farm.inventory.manage')&&!grant.rights.includes('farm.inventory.view'))||
 !grant.farms||typeof grant.farms!=='object'||Array.isArray(grant.farms)||Object.keys(grant.farms).length>30)throw Error('Droits d’intégration invalides.');
 let total=0;
 for(const [fid,f] of Object.entries(grant.farms)){
  if(!idOK(fid)||!validName(f.name)||!f.bands||Array.isArray(f.bands)||typeof f.bands!=='object')throw Error('Ferme invalide.');
  for(const [bid,b] of Object.entries(f.bands)){
   if(!idOK(bid)||!validName(b.name)||typeof b.arrivalDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.arrivalDate)||b.feedCostMode!==undefined&&b.feedCostMode!=='manual'||++total>100)throw Error('Bande invalide.');
  }
 }
 return grant;
}
const prerequisites={'band.reports.write':'band.reports','band.sales.write':'band.sales','band.expenses.write':'band.expenses','farm.inventory.manage':'farm.inventory.view'};
function toggleRight(current,right,enabled){
 if(!sharedRights.includes(right)||typeof enabled!=='boolean')throw Error('Action non disponible à distance.');
 const set=new Set(current);
 if(enabled){set.add(right);if(prerequisites[right])set.add(prerequisites[right]);}
 else{set.delete(right);for(const [child,parent] of Object.entries(prerequisites))if(parent===right)set.delete(child);}
 return sharedRights.filter(x=>set.has(x));
}
function modelRights(role){
 const rights=new Set((role?.rights??[]).filter(r=>sharedRights.includes(r)));
 for(const right of [...rights])if(prerequisites[right])rights.add(prerequisites[right]);
 return sharedRights.filter(x=>rights.has(x));
}
function buildPersonalGrant(org,session,position,selectedRights,selectedFarms,selectedBands,{allowIncomplete=false}={}){
 if(org?.owner!==session||!access.memberOf(org,session))throw Error('Seul le PDG peut attribuer les droits.');
 if(!Array.isArray(selectedRights)||selectedRights.some(x=>!sharedRights.includes(x))||new Set(selectedRights).size!==selectedRights.length)throw Error('Droits non autorisés.');
 const normalized=sharedRights.filter(x=>selectedRights.includes(x));
 const title=String(position??'').trim()||'Collaborateur';
 if(!validName(title))throw Error('Indiquez un poste de 2 à 70 caractères, ou laissez le champ vide.');
 for(const [child,parent] of Object.entries(prerequisites))if(normalized.includes(child)&&!normalized.includes(parent))throw Error('Une saisie nécessite aussi le droit de consultation correspondant.');
 const farms={};
 for(const f of org.farms.filter(f=>selectedFarms.includes(f.id))){
  const bands={};
  for(const b of f.bands.filter(b=>selectedBands.includes(f.id+'/'+b.id)))bands[b.id]={name:b.name,arrivalDate:b.arrivalDate,...(normalized.includes('band.expenses')&&b.feedCostMode==='manual'?{feedCostMode:'manual'}:{})};
  farms[f.id]={name:f.name,bands};
 }
 if(!allowIncomplete){
  if(normalized.some(r=>r.startsWith('farm.'))&&!Object.keys(farms).length)throw Error('Choisissez au moins une ferme pour les actions de stock.');
  if(normalized.some(r=>r.startsWith('band.'))&&!Object.values(farms).some(f=>Object.keys(f.bands).length))throw Error('Choisissez au moins une bande pour les rapports, ventes, dépenses ou résultats.');
 }
 return validateGrant({role:title,rights:normalized,farms});
}
function buildGrant(org,session,roleId,selectedFarms,selectedBands){
 if(org?.owner!==session||!access.memberOf(org,session))throw Error('Seul le PDG peut attribuer les droits.');
 const role=org.roles.find(r=>r.id===roleId)|| (roleId==='guest'?{label:'Invité',rights:[]}:null);
 if(!role||roleId==='owner')throw Error('Choisissez un rôle.');
 const rights=sharedRights.filter(r=>role.rights.includes(r)||r==='farm.inventory.view'&&role.rights.includes('farm.inventory.manage'));
 return buildPersonalGrant(org,session,role.label,rights.filter(r=>!r.endsWith('.write')||rights.includes(r.slice(0,-6))),selectedFarms,selectedBands,{allowIncomplete:true});
}
const hasRight=(grant,farmId,bandId,right)=>!!(grant?.farms?.[farmId]?.bands?.[bandId]&&grant.rights?.includes(right));
function encode(v){
 if(typeof v==='string')return {stringValue:v};
 if(Array.isArray(v))return {arrayValue:{values:v.map(encode)}};
 if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
 throw Error('Droits non sérialisables.');
}
function decode(v){
 if(typeof v?.stringValue==='string')return v.stringValue;
 if(v?.arrayValue)return(v.arrayValue.values??[]).map(decode);
 if(v?.mapValue)return Object.fromEntries(Object.entries(v.mapValue.fields??{}).map(([k,x])=>[k,decode(x)]));
 throw Error('Droits illisibles.');
}
const grantFromField=v=>v===undefined?null:validateGrant(decode(v));
module.exports={sharedRights,prerequisites,toggleRight,modelRights,validateGrant,buildGrant,buildPersonalGrant,hasRight,encode,decode,grantFromField};
