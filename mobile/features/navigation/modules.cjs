'use strict';
const a=require('../access/model.cjs'), inv=require('../inventory/model.cjs');
const destinations=[{kind:'feed',label:'Magasin',icon:'▦'},{kind:'vet',label:'Pharmacie',icon:'✚'}];
const root={name:'home'};
const screens=new Set(['home','directory','settings','company','company-evolution','company-modules','farm','band',
 'reports','sales','sales-summary','expenses','expense-feed','expense-vet','result','archives','band-settings',
 'module-hub','inventory-list','feed-stores','feed-store','feed-price-history']);
const mayShowBar=route=>screens.has(route.name);
function allowedOrgs(state,route,kind){
 return a.companies(state).filter(o=>(!route.orgId||o.id===route.orgId)&&inv.enabled(o,kind)&&
  (inv.isOwner(o,state.session)||o.farms.some(f=>inv.canRead(state,o.id,f.id,kind))));
}
function accessibleFarms(state,route,kind){
 return allowedOrgs(state,route,kind).flatMap(o=>o.farms.filter(f=>inv.canRead(state,o.id,f.id,kind)).map(f=>
  ({orgId:o.id,orgName:o.name,farmId:f.id,farmName:f.name,route:{name:'inventory-list',orgId:o.id,farmId:f.id,kind}})));
}
function entries(state,route){
 return [{kind:'home',label:'Accueil',icon:'⌂',route:root},...destinations.filter(b=>allowedOrgs(state,route,b.kind).length>0).map(b=>({
  ...b,route:{name:'module-hub',kind:b.kind,...(route.orgId?{orgId:route.orgId}:{}),...(route.farmId?{farmId:route.farmId}:{})}
 }))];
}
function selected(route){
 if(route.name==='module-hub'||route.name.startsWith('inventory-'))return route.kind;
 if(route.name.startsWith('feed-'))return 'feed';
 return 'home';
}
module.exports={entries,selected,accessibleFarms,allowedOrgs,mayShowBar};
