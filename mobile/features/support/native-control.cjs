'use strict';
const day=86400000, validInt=n=>Number.isSafeInteger(n)&&n>=0;
const safeId=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x);
const clean=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[\u0000-\u001f\u007f]/.test(x);
const int=x=>typeof x?.integerValue==='string'&&/^\d+$/.test(x.integerValue)?Number(x.integerValue):typeof x?.integerValue==='number'?x.integerValue:NaN;
const str=x=>x?.stringValue;
const arr=x=>x?.arrayValue?.values??[];
const fields=x=>x?.mapValue?.fields;
const need=v=>{if(!v)throw Error('Projection administrative invalide.');};
function list(d,key){
 const f=d?.fields;
 if(f?.certified?.booleanValue!==true||!f[key])return {available:false,items:[]};
 const asOf=int(f.asOf);need(validInt(asOf)&&f[key].arrayValue);
 const values=arr(f[key]);need(Array.isArray(values)&&values.length<=500);
 const seen=new Set(),items=values.map(v=>{
  const r=fields(v),id=str(r?.id),name=str(r?.name);need(safeId(id)&&!seen.has(id)&&clean(name));seen.add(id);
  if(key==='users'){const status=str(r.status),lastSeen=int(r.lastSeen);need(['active','disabled','suspended','deletion-pending'].includes(status));return {id,name,status,...(validInt(lastSeen)?{lastSeen}:{})};}
  if(key==='organisations'){const archived=r.archived?.booleanValue;need(typeof archived==='boolean');return {id,name,archived};}
  const orgId=str(r.orgId),status=str(r.status);need(safeId(orgId)&&['open','blocked','closed'].includes(status));return {id,name,orgId,status};
 });
 return {available:true,asOf,count:items.length,items};
}
function usage(d,{from,to,step}){
 const gap={day,week:day*7,month:day*30,year:day*365}[step];
 need(gap&&validInt(from)&&validInt(to)&&from<to&&to-from<=day*366&&from%day===0&&to%day===0);
 const f=d?.fields,start=int(f?.from),end=int(f?.to);
 if(f?.certified?.booleanValue!==true||!validInt(start)||!validInt(end)||start>from||end<to)return {available:false,buckets:[]};
 need(f.days?.arrayValue);
 const values=arr(f.days);need(Array.isArray(values)&&values.length<=367);
 const map=new Map();
 for(const v of values){const r=fields(v),t=int(r?.day),eligible=int(r?.eligible),active=int(r?.active);need(validInt(t)&&t%day===0&&validInt(eligible)&&validInt(active)&&active<=eligible&&!map.has(t));map.set(t,{eligible,active});}
 const buckets=[];
 for(let a=from;a<to;a+=gap){
  const b=Math.min(a+gap,to);let active=0,eligible=0,available=true;
  for(let t=a;t<b;t+=day){const r=map.get(t);if(!r){available=false;break;}active+=r.active;eligible+=r.eligible;}
  buckets.push({from:a,to:b,available,percent:available&&eligible?Math.round(active*10000/eligible)/100:null});
 }
 return {available:buckets.every(x=>x.available),buckets};
}
function dateUTC(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Date invalide (AAAA-MM-JJ).');const n=Date.parse(value+'T00:00:00Z');if(!validInt(n)||new Date(n).toISOString().slice(0,10)!==value)throw Error('Date invalide.');return n;}
module.exports={list,usage,dateUTC};
