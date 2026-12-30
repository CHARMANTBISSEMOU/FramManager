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
function buildGrant(org,session,roleId,selectedFarms,selectedBands){
 if(org?.owner!==session||!access.memberOf(org,session))throw Error('Seul le PDG peut attribuer les droits.');
 const role=org.roles.find(r=>r.id===roleId)|| (roleId==='guest'?{label:'Invité',rights:[]}:null);
 if(!role||roleId==='owner')throw Error('Choisissez un rôle.');
 const rights=sharedRights.filter(r=>role.rights.includes(r)||r==='farm.inventory.view'&&role.rights.includes('farm.inventory.manage'));
 const normalized=rights.filter(r=>!r.endsWith('.write')||rights.includes(r.slice(0,-6)));
 const farms={};
 for(const f of org.farms.filter(f=>selectedFarms.includes(f.id))){
  const bands={};
  for(const b of f.bands.filter(b=>selectedBands.includes(f.id+'/'+b.id)))bands[b.id]={name:b.name,arrivalDate:b.arrivalDate,...(normalized.includes('band.expenses')&&b.feedCostMode==='manual'?{feedCostMode:'manual'}:{})};
  farms[f.id]={name:f.name,bands};
 }
 return validateGrant({role:role.label,rights:normalized,farms});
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
module.exports={sharedRights,validateGrant,buildGrant,hasRight,encode,decode,grantFromField};
