'use strict';
// Calcul pur, destiné à un producteur serveur. Aucun accès réseau ou stockage.
const day=86400000;
const key=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x);
const timestamp=x=>Number.isSafeInteger(x)&&x>=0;
const version=x=>typeof x==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}(?:[-+][A-Za-z0-9.-]{1,40})?$/.test(x);
function assert(valid){if(!valid)throw new TypeError('Source de projection invalide.');}
function unique(rows,id){
 assert(Array.isArray(rows));
 const seen=new Set();
 for(const row of rows){assert(key(row?.[id])&&!seen.has(row[id]));seen.add(row[id]);}
 return rows;
}
function computeProjections({asOf,activity,inventory,accounts,devices}={}){
 assert(timestamp(asOf));
 const out={};
 if(activity!==undefined){
  assert(timestamp(activity.coveredFrom)&&activity.coveredFrom<=asOf&&Array.isArray(activity.events));
  const sets={active24h:new Set(),active7d:new Set(),active30d:new Set(),active365d:new Set()};
  const durations={active24h:1,active7d:7,active30d:30,active365d:365};
  const signIns=new Set();
  const eventPayload=new Map();
  for(const e of activity.events){
   assert(key(e?.uid)&&key(e.eventId)&&timestamp(e.at)&&e.at>=activity.coveredFrom&&e.at<=asOf&&['app_activity','sign_in'].includes(e.kind));
   const payload=JSON.stringify([e.uid,e.at,e.kind]);
   if(eventPayload.has(e.eventId)){assert(eventPayload.get(e.eventId)===payload);continue;}
   eventPayload.set(e.eventId,payload);
   if(e.kind==='sign_in'&&e.at>asOf-day)signIns.add(e.eventId);
   for(const [field,n] of Object.entries(durations))if(e.at>asOf-n*day)sets[field].add(e.uid);
  }
  const counts={};
  for(const [field,n] of Object.entries(durations))if(activity.coveredFrom<=asOf-n*day)counts[field]=sets[field].size;
  if(activity.coveredFrom<=asOf-day)counts.signIns24h=signIns.size;
  if(Object.keys(counts).length)out.activity=counts;
 }
 if(inventory!==undefined){
  const orgs=unique(inventory,'id'), counts={registered:orgs.length,functional:0,farms:0,activeFarms:0,bands:0,activeBands:0};
  for(const org of orgs){
   assert(typeof org.archived==='boolean');
   const farms=unique(org.farms,'id');
   if(!org.archived&&farms.some(f=>f.archived===false))counts.functional++;
   for(const f of farms){
    assert(typeof f.archived==='boolean');
    counts.farms++;if(!f.archived&&!org.archived)counts.activeFarms++;
    for(const b of unique(f.bands,'id')){
     assert(typeof b.archived==='boolean');
     counts.bands++;if(!b.archived&&!f.archived&&!org.archived)counts.activeBands++;
    }
   }
  }
  out.organisations=counts;
 }
 if(accounts!==undefined){
  const users=unique(accounts,'uid');let active=0,disabled=0;
  for(const u of users){assert(typeof u.enabled==='boolean');if(u.enabled)active++;else disabled++;}
  out.users={active,disabled};
 }
 if(devices!==undefined){
  assert(version(devices.currentVersion));
  const observations=unique(devices.observations,'installationId');let reportingDevices=0,upToDateDevices=0;
  for(const d of observations){
   assert(timestamp(d.observedAt)&&d.observedAt<=asOf&&version(d.version));
   if(d.observedAt<=asOf-30*day)continue;
   reportingDevices++;
   if(d.version===devices.currentVersion)upToDateDevices++;
  }
  out.versions={reportingDevices,upToDateDevices,otherVersionDevices:reportingDevices-upToDateDevices};
 }
 return out;
}
module.exports={computeProjections};
