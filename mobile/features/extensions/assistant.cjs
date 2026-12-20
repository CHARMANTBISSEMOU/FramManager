'use strict';
const {registry}=require('./registry.cjs');
// Do not surface navigation shortcuts from forms: some edits live only on screen.
const entryScreens=new Set(['home','directory','account','settings','company','company-evolution',
 'company-invitations','company-modules','farm','archives','farm-access','band','reports',
 'sales','sales-summary','expenses','expense-feed','expense-vet','expense-journal',
 'result','result-people','band-settings','inventory-list','feed-stores','feed-store']);
const available=route=>entryScreens.has(route?.name);
const scope=r=>[r.name,r.orgId,r.farmId,r.bandId,r.kind,r.subject];
const key=r=>JSON.stringify(r);
const same=(a,b)=>key(scope(a))===key(scope(b));
function destination(id,s,r){
 if(!available(r))return null;
 const target=registry.destination(id,s,r);
 return target&&!same(target,r)?target:null;
}
function choose(id,s,r){
 const target=destination(id,s,r);
 const cmd=target&&registry.choices(s,r).find(x=>x.id===id);
 if(!cmd)return null;
 const org=s.organisations.find(o=>o.id===target.orgId);
 const farm=org?.farms.find(f=>f.id===target.farmId);
 const band=farm?.bands.find(b=>b.id===target.bandId);
 const detail=target.resume?'Ouvrez d’abord votre espace local.':
  [org?.name,farm?.name,band?.name].filter(Boolean).join(' › ');
 return {...cmd,detail,context:key([s.session,scope(r),target])};
}
function confirm(preview,s,r){
 if(!preview)return null;
 const fresh=choose(preview.id,s,r);
 return fresh&&fresh.context===preview.context?destination(preview.id,s,r):null;
}
function suggest(query,s,r){
 if(!available(r))return {reason:'unavailable'};
 const match=registry.interpret(query,s,r);
 if(!match.id)return match;
 const preview=choose(match.id,s,r);
 return preview??{reason:'same'};
}
const choices=(s,r)=>available(r)?registry.choices(s,r).filter(x=>!!destination(x.id,s,r)):[];
module.exports={available,choose,confirm,suggest,choices};
