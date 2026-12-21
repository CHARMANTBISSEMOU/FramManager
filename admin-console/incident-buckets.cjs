'use strict';

const {summarize}=require('./diagnostics.cjs');
const {events,surfaces,releases}=require('./incident-worker.cjs');
const hourMs=3600000, maxWindowHours=48, maxBucketRows=events.length*surfaces.length*releases.length*maxWindowHours, maxEvents=10000;
const fields=['hour','event','surface','release','count'];
const fail=()=>{throw TypeError('Compteurs horaires de diagnostic invalides.');};
function stamp(value){
 if(!value||typeof value!=='object')return fail();
 let date;
 try{date=Date.prototype.getTime.call(value);}catch{
  try{date=typeof value.toMillis==='function'?value.toMillis():NaN;}catch{return fail();}
 }
 if(!Number.isSafeInteger(date)||date<0||date%hourMs!==0)return fail();
 return date;
}
function read(row){
 if(!row||typeof row!=='object'||Array.isArray(row))return fail();
 let x;try{x=Object.getOwnPropertyDescriptors(row);}catch{return fail();}
 if(Reflect.ownKeys(x).length!==fields.length||!fields.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(x[k],'value')))return fail();
 const {event,surface,release,count,hour}=Object.fromEntries(fields.map(k=>[k,x[k].value]));
 if(!Number.isSafeInteger(count)||count<0||count>maxEvents)return fail();
 // Enforce the current diagnostic schema. Do not mirror arbitrary source fields.
 summarize([{event,surface,release}]);
 return {at:stamp(hour),event,surface,release,count};
}
function aggregateIncidentBuckets(buckets,{windowEnd,windowHours=24,toTimestamp}={}){
 if(!Array.isArray(buckets)||buckets.length>maxBucketRows||
    !Number.isSafeInteger(windowHours)||windowHours<1||windowHours>maxWindowHours||
    (toTimestamp!==undefined&&typeof toTimestamp!=='function'))return fail();
 const end=stamp(windowEnd),start=end-windowHours*hourMs;
 if(start<0)return fail();
 const seen=new Set(),groups=new Map();
 let total=0;
 for(const raw of buckets){
  const {at,event,surface,release,count}=read(raw);
  if(at<start||at>=end)continue; // exclude current, future, and older hours
  const triplet=[event,surface,release].join('/');
  const key=at+'/'+triplet;
  if(seen.has(key))return fail();
  seen.add(key);
  total+=count;
  if(total>maxEvents)return fail();
  if(!count)continue;
  const previous=groups.get(triplet);
  if(previous)previous.count+=count;
  else groups.set(triplet,{row:{event,surface,release},count});
 }
 const rows=[...groups.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).flatMap(([,x])=>
  Array.from({length:x.count},()=>({...x.row})));
 const generatedAt=toTimestamp?toTimestamp(end):new Date(end);
 if(stamp(generatedAt)!==end)return fail();
 return {generatedAt,rows};
}
module.exports={aggregateIncidentBuckets,hourMs,maxWindowHours,maxBucketRows,maxEvents};
