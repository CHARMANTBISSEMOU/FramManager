'use strict';

// A trusted producer certifies a *closed* UTC hour. No raw free-text logs,
// identifiers, network bodies, credentials or device data may be stored here.
const {createHash}=require('node:crypto');
const {summarize,exportPdf}=require('./diagnostics.cjs');
const HOUR=3600000, MAX_HOURS=168, MAX_EVENTS=10000;
const collections=Object.freeze({control:'frammanagerReviewControl',hours:'frammanagerReviewHours',runs:'frammanagerReviewRuns',projection:'frammanagerNativeReviewProjection'});
const fail=()=>{throw new TypeError('Revue périodique : donnée invalide.');};
function exact(value,keys){
 if(!value||typeof value!=='object'||Array.isArray(value))return fail();
 const d=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(d).length!==keys.length||!keys.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],'value')))return fail();
 return Object.fromEntries(keys.map(k=>[k,d[k].value]));
}
function hour(value){
 if(!Number.isSafeInteger(value)||value<0||value%HOUR)return fail();
 return value;
}
function hours(value){
 if(!Number.isInteger(value)||value<1||value>MAX_HOURS)return fail();
 return value;
}
function timestamp(value){
 if(!Number.isSafeInteger(value)||value<0)return fail();
 return value;
}
const floorHour=value=>Math.floor(timestamp(value)/HOUR)*HOUR;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function certifyHour(input,now){
 const x=exact(input,['hour','events']);
 hour(x.hour);
 if(x.hour+HOUR>floorHour(now)||!Array.isArray(x.events)||x.events.length>300)return fail();
 const dedupe=new Map();
 for(const raw of x.events){
  const e=exact(raw,['id','event','surface','release']);
  // An ID is an opaque technical operation fingerprint, NEVER a UID, email,
  // pathname, message, ticket ID, or a business record identifier.
  if(!/^[a-f0-9]{64}$/.test(e.id??''))return fail();
  const row={event:e.event,surface:e.surface,release:e.release};
  summarize([row]);
  if(dedupe.has(e.id)&&JSON.stringify(dedupe.get(e.id))!==JSON.stringify(row))return fail();
  dedupe.set(e.id,row);
 }
 const events=[...dedupe.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([id,v])=>({id,...v}));
 return {hour:x.hour,events,hash:digest(events)};
}
function readHour(value,at,now){
 const row=exact(value,['hour','events','hash']);
 const data=certifyHour({hour:row.hour,events:row.events},now);
 if(at!==row.hour||data.hash!==row.hash)return fail();
 return data;
}
function frozenConfig(raw){
 const config=exact(raw,['intervalHours','cursor','revision']);
 hours(config.intervalHours);hour(config.cursor);
 if(!Number.isSafeInteger(config.revision)||config.revision<1)return fail();
 return config;
}
// Store interface: runTransaction(tx =>...), tx.get(kind,id) and tx.set(...).
// Only this server/runner may certify hours; no mobile client can self-certify.
function createIntervalReview({store,now=Date.now,receivedOnly=false}){
 if(typeof store?.runTransaction!=='function')return fail();
 return {
  // This method is not itself an auth boundary. Route wrapper below enforces
  // server-verified identity, role, fresh MFA and explicit write capability.
  async configure(input){
   const {intervalHours}=exact(input,['intervalHours']);hours(intervalHours);
   const start=floorHour(now());
   return store.runTransaction(async tx=>{
    const prior=await tx.get('control','settings');
    const old=prior?frozenConfig(prior):null;
    const next={intervalHours,cursor:old?.cursor??start,revision:(old?.revision??0)+1};
    tx.set('control','settings',next);
    tx.set('projection','settings',{intervalHours:next.intervalHours,configured:true});
    return next;
   });
  },
  async ensureDefault(){
   const start=floorHour(now());
   return store.runTransaction(async tx=>{
    const prior=await tx.get('control','settings');
    if(prior)return frozenConfig(prior);
    const next={intervalHours:168,cursor:start,revision:1};
    tx.set('control','settings',next);
    tx.set('projection','settings',{intervalHours:168,configured:true});
    return next;
   });
  },
  async getSettings(){
   return store.runTransaction(async tx=>{
    const raw=await tx.get('control','settings');
    return raw?frozenConfig(raw):null;
   });
  },
  async certify(input){
   const row=certifyHour(input,now());
   return store.runTransaction(async tx=>{
    const id=String(row.hour),old=await tx.get('hours',id);
    if(old){
     if(readHour(old,row.hour,now()).hash!==row.hash)throw Error('Cette heure a déjà été certifiée différemment.');
     return false;
    }
    tx.set('hours',id,row);return true;
   });
  },
  async run({expectedRevision,expectedCursor,unavailableHours=[]}={}){
   const time=timestamp(now()),closed=floorHour(time);
   return store.runTransaction(async tx=>{
    const raw=await tx.get('control','settings');
    if(!raw)return {status:'non-configure'};
    const config=frozenConfig(raw),start=config.cursor,end=start+config.intervalHours*HOUR;
    if(!Number.isSafeInteger(end)||end>closed)return {status:'pas-encore',nextAt:end};
    if((expectedRevision!==undefined&&expectedRevision!==config.revision)||(expectedCursor!==undefined&&expectedCursor!==config.cursor))return {status:'configuration-modifiee'};
    if(!Array.isArray(unavailableHours)||unavailableHours.length>MAX_HOURS||unavailableHours.some(at=>!Number.isSafeInteger(at)||at<start||at>=end||at%HOUR))return fail();
    const missing=new Set(unavailableHours);
    const id=String(start)+'-'+String(end);
    const old=await tx.get('runs',id);
    if(old?.complete===true)throw Error('Curseur incohérent.');
    const all=await Promise.all(Array.from({length:config.intervalHours},(_,i)=>tx.get('hours',String(start+i*HOUR))));
    let present=0;
    const unique=new Map();
    let overflow=false;
    for(let i=0;i<all.length;i++){
     if(!all[i]||missing.has(start+i*HOUR))continue;
     present++;
     const {events}=readHour(all[i],start+i*HOUR,time);
     for(const {id,...row} of events){
      const old=unique.get(id);
      if(old&&JSON.stringify(old)!==JSON.stringify(row))throw Error('Classification contradictoire.');
      if(!old&&unique.size>=MAX_EVENTS){overflow=true;continue;}
      unique.set(id,row);
     }
    }
    const complete=present===config.intervalHours&&!overflow;
    const summary=summarize([...unique.values()]);
    const result={version:1,id,start,end,expectedHours:config.intervalHours,coveredHours:present,complete,
     status:!complete?'couverture-incomplete':summary.total?'signaux-a-verifier':'aucun-probleme-detecte',
     summary,generatedAt:time,source:receivedOnly?'received-sync-events':'certified-pilot'};
    // Same interval, one stable report/alert id. A missing hour is retryable.
    tx.set('runs',id,result);
    tx.set('control','latest',{id});
    tx.set('projection','latest',{version:1,start,end,expectedHours:result.expectedHours,coveredHours:result.coveredHours,complete:result.complete,status:result.status,total:summary.total,groups:summary.groups,generatedAt:time,source:result.source});
    if(complete)tx.set('control','settings',{...config,cursor:end});
    return result;
   });
  },
  async latest(){
   return store.runTransaction(async tx=>{const marker=await tx.get('control','latest');return marker?await tx.get('runs',marker.id):null;});
  },
  async getRun(id){
   if(!/^\d{1,16}-\d{1,16}$/.test(id??''))return fail();
   return store.runTransaction(async tx=>await tx.get('runs',id)??null);
  }
 };
}
function firestoreReviewStore(db,{receivedOnly=false}={}){
 const name=kind=>receivedOnly&&kind==='hours'?'frammanagerReceivedReviewHours':collections[kind];
 return {runTransaction:fn=>db.runTransaction(tx=>fn({
  async get(kind,id){return (await tx.get(db.collection(name(kind)).doc(id))).data();},
  set(kind,id,data){tx.set(db.collection(name(kind)).doc(id),data);}
 }))};
}
function reportPdf(report){
 if(!report||report.version!==1||!Number.isSafeInteger(report.start)||!Number.isSafeInteger(report.end)||!Number.isInteger(report.coveredHours)||!Number.isInteger(report.expectedHours))return fail();
 const rows=[];
 for(const group of report.summary.groups){
  if(!Number.isInteger(group.count)||group.count<1||rows.length+group.count>MAX_EVENTS)return fail();
  const {event,surface,release}=group;
  for(let i=0;i<group.count;i++)rows.push({event,surface,release});
 }
 if(summarize(rows).total!==report.summary.total)return fail();
 return exportPdf(rows,[],[
  'Periode UTC : '+new Date(report.start).toISOString()+' au '+new Date(report.end).toISOString(),
  'Couverture : '+report.coveredHours+'/'+report.expectedHours+' heures.',
  report.complete===true?'Lecture complete des donnees accessibles pour cette periode.':'Couverture incomplete : impossible de conclure.',
  'Les evenements non recus, appareils hors ligne et refus de collecte ne sont pas observes.',
  'Analyse automatique IA non executee par cette revue.'
 ]);
}
module.exports={createIntervalReview,firestoreReviewStore,reportPdf,certifyHour,HOUR,MAX_HOURS};
