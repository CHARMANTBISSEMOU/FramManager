'use strict';
const a=require('../access/model.cjs'), inv=require('../inventory/model.cjs');
const destinations=[{kind:'feed',label:'Magasin'},{kind:'vet',label:'Pharmacie'}];
const root={name:'home'};
const screens=new Set(['home','directory','settings','company','company-evolution','company-modules','farm','band',
 'reports','sales','sales-summary','expenses','expense-heating','expense-feed','expense-vet','result','archives','band-settings',
 'module-hub','module-links','company-chat','alerts','inventory-list','feed-stores','feed-store','feed-price-history']);
const mayShowBar=route=>screens.has(route.name);
function allowedOrgs(state,route,kind){
 return a.companies(state).filter(o=>(!route.orgId||o.id===route.orgId)&&inv.enabled(o,kind)&&
  (inv.isOwner(o,state.session)||o.farms.some(f=>inv.canRead(state,o.id,f.id,kind))));
}
function accessibleFarms(state,route,kind){
 return allowedOrgs(state,route,kind).flatMap(o=>o.farms.filter(f=>inv.canRead(state,o.id,f.id,kind)).map(f=>
  ({orgId:o.id,orgName:o.name,farmId:f.id,farmName:f.name,route:{name:'inventory-list',orgId:o.id,farmId:f.id,kind}})));
}
const pharmacyActions=Object.freeze([
 {id:'purchase',label:'Nouvel achat',route:'inventory-choose',subject:'purchase'},
 {id:'count',label:'Faire un inventaire',route:'inventory-choose',subject:'count'},
 {id:'forecast',label:'Prévisions de stock',route:'vet-forecast-home'},
]);
function pharmacyRoute(farm,action){
 return {...farm.route,name:action.route,...(action.subject?{subject:action.subject}:{})};
}
function entries(state,route){
 return [{kind:'home',label:'Accueil',route:root},
  ...destinations.filter(b=>b.kind==='feed'?!!state.session:allowedOrgs(state,root,b.kind).length>0)
   .map(b=>({...b,route:{name:'module-hub',kind:b.kind}})),
  {kind:'chat',label:'Chat',route:{name:'company-chat'}},
  {kind:'alerts',label:'Alertes',route:{name:'alerts'}},
  {kind:'settings',label:'Paramètres',route:{name:'settings'}}];
}
function selected(route){
 if(route.name==='settings')return 'settings';
 if(route.name.startsWith('company-chat'))return 'chat';
 if(route.name==='alerts'||route.name==='module-links'||route.name==='requests')return 'alerts';
 if(route.name==='module-hub'||route.name.startsWith('inventory-')||route.name==='module-link-create')return route.kind;
 if(route.name.startsWith('vet-forecast-'))return 'vet';
 if(route.name.startsWith('feed-')||route.name.startsWith('store-ops-'))return 'feed';
 return 'home';
}
function tabColumns(width,count,scale=1){
 if(count<=1)return 1;
 const fit=Math.max(2,Math.floor(width/Math.max(52,56*scale)));
 return fit>=count?count:Math.min(fit,Math.ceil(count/2));
}
module.exports={pharmacyActions,pharmacyRoute,tabColumns,entries,selected,accessibleFarms,allowedOrgs,mayShowBar};
