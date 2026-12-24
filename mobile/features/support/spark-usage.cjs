'use strict';
const day=86400000,uidOK=s=>/^[a-zA-Z0-9_-]{1,128}$/.test(s??'');
const parse=rows=>rows.map(x=>x.document).filter(Boolean);
const readInt=(f,k)=>Math.max(0,Math.min(10000,Number(f[k]?.integerValue)||0));
async function dashboard(call,from,to,step){
 if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||to-from>366*day||from%day||to%day||!['day','week','month','year'].includes(step))throw Error('Période invalide (366 jours maximum).');
 const docs=parse(await call(':runQuery',{structuredQuery:{from:[{collectionId:'frammanagerActivityProfiles'}],where:{fieldFilter:{field:{fieldPath:'enabled'},op:'EQUAL',value:{booleanValue:true}}},limit:100}}));
 let limited=docs.length===100;const rows=[],daily=new Map(),totals={companies:0,farms:0,bands:0,activeBands:0};
 for(const d of docs){
  const f=d.fields??{},uid=d.name?.split('/').at(-1);if(!uidOK(uid)||f.enabled?.booleanValue!==true){limited=true;continue;}
  const row={uid,name:f.name?.stringValue||'Profil sans nom',email:f.email?.stringValue,observedAt:Date.parse(f.observedAt?.timestampValue),companies:readInt(f,'companies'),farms:readInt(f,'farms'),bands:readInt(f,'bands'),activeBands:readInt(f,'activeBands')};
  rows.push(row);for(const k of Object.keys(totals))totals[k]+=row[k];
 }
 // Read bounded daily records of consented accounts. If a limit is reached,
 // the chart is explicitly partial rather than fabricating missing days.
 let scanned=0;
 for(const r of rows){
  if(scanned>=50){limited=true;break;}scanned++;
  let cursor=null;
  const days=new Set();
  for(let page=0;page<4;page++){
   const events=parse(await call('/frammanagerActivityProfiles/'+r.uid+':runQuery',{structuredQuery:{from:[{collectionId:'days'}],where:{compositeFilter:{op:'AND',filters:[
    {fieldFilter:{field:{fieldPath:'observedAt'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:new Date(from).toISOString()}}},
    {fieldFilter:{field:{fieldPath:'observedAt'},op:'LESS_THAN',value:{timestampValue:new Date(to).toISOString()}}}
   ]}},orderBy:[{field:{fieldPath:'observedAt'},direction:'DESCENDING'},{field:{fieldPath:'__name__'},direction:'DESCENDING'}],
    ...(cursor?{startAt:{values:cursor,before:false}}:{}),limit:100}}));
   for(const e of events){const t=Date.parse(e.fields?.observedAt?.timestampValue);if(Number.isFinite(t)&&t>=from&&t<to)days.add(Math.floor(t/day)*day);}
   if(events.length<100)break;
   const last=events.at(-1);cursor=[last.fields.observedAt,{referenceValue:last.name}];if(page===3)limited=true;
  }
  for(const t of days)daily.set(t,(daily.get(t)??0)+1);
 }
 const gap={day,week:7*day,month:30*day,year:365*day}[step],buckets=[];
 for(let a=from;a<to;a+=gap){const b=Math.min(a+gap,to);let count=0;for(let t=a;t<b;t+=day)count+=daily.get(t)??0;
  buckets.push({from:a,to:b,count,percent:!limited&&rows.length?Math.round(count*100/(rows.length*((b-a)/day))):null});}
 return {rows,totals,buckets,limited};
}
module.exports={dashboard};
