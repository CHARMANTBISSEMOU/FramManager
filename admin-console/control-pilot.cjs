'use strict';
const {randomUUID}=require('node:crypto');
const day=86400000;
const scopes=['control.directory','control.usage','control.bands','accounts.sessions.revoke','accounts.suspend','accounts.reactivate','accounts.delete','control.bands.write'];
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const validDate=v=>Number.isSafeInteger(v)&&v>=0;
const cleanText=(v,n=160)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const deny=(status=403)=>Object.assign(Error('Demande refusée.'),{status});
const check=(v,status=400)=>{if(!v)throw deny(status);};
const actionScope={revoke:'accounts.sessions.revoke',suspend:'accounts.suspend',reactivate:'accounts.reactivate',delete:'accounts.delete'};
function routeControl(path){
 if(path==='/api/admin/control/directory')return {type:'directory',method:'GET',scope:'control.directory'};
 if(path==='/api/admin/control/usage')return {type:'usage',method:'GET',scope:'control.usage'};
 if(path==='/api/admin/control/bands')return {type:'bands',method:'GET',scope:'control.bands'};
 const a=/^\/api\/admin\/control\/accounts\/([\w-]{1,128})\/(revoke|suspend|reactivate|delete|prepare-delete)$/.exec(path);
 if(a)return {type:'account',method:'POST',id:a[1],action:a[2],scope:actionScope[a[2]==='prepare-delete'?'delete':a[2]]};
 const b=/^\/api\/admin\/control\/bands\/([\w-]{1,128})\/(block|unblock|close)$/.exec(path);
 if(b)return {type:'band',method:'POST',id:b[1],action:b[2],scope:'control.bands.write'};
 return null;
}
// A producer must certify completeness and population before percentages can be calculated.
function usageProjection(source,{from,to,step}){
 const size={day,week:7*day,month:30*day,year:365*day}[step];
 check(size&&validDate(from)&&validDate(to)&&from<to&&to-from<=366*day&&from%day===0&&to%day===0);
 if(!source||source.certified!==true||!validDate(source.from)||!validDate(source.to)||source.from>from||source.to<to)return {available:false,buckets:[]};
 const rows=source.days;
 check(Array.isArray(rows)&&rows.length<=367,503);
 const map=new Map();
 for(const r of rows){check(validDate(r.day)&&r.day%day===0&&Number.isSafeInteger(r.eligible)&&r.eligible>=0&&Number.isSafeInteger(r.active)&&r.active>=0&&r.active<=r.eligible&&!map.has(r.day),503);map.set(r.day,r);}
 const buckets=[];
 for(let a=from;a<to;a+=size){
  const end=Math.min(a+size,to);let active=0,eligible=0,covered=true;
  for(let t=a;t<end;t+=day){const r=map.get(t);if(!r){covered=false;break;}active+=r.active;eligible+=r.eligible;}
  buckets.push({from:a,to:end,available:covered,percent:covered&&eligible?Math.round(active*10000/eligible)/100:null});
 }
 return {available:buckets.every(r=>r.available),buckets,measure:'part des comptes actifs par jour (comptes-jours)'};
}
function listProjection(source,key){
 if(source?.certified!==true||!validDate(source.asOf)||!Array.isArray(source[key]))return {available:false,items:[]};
 check(source[key].length<=500,503);
 const seen=new Set();
 const items=source[key].map(r=>{
  check(validId(r.id)&&!seen.has(r.id)&&cleanText(r.name),503);seen.add(r.id);
  if(key==='users'){check(['active','disabled','suspended','deletion-pending'].includes(r.status),503);return {id:r.id,name:r.name,status:r.status,...(validDate(r.lastSeen)?{lastSeen:r.lastSeen}:{})};}
  if(key==='organisations'){check(typeof r.archived==='boolean',503);return {id:r.id,name:r.name,archived:r.archived};}
  check(validId(r.orgId)&&['open','blocked','closed'].includes(r.status),503);return {id:r.id,name:r.name,orgId:r.orgId,status:r.status};
 });
 return {available:true,asOf:source.asOf,count:items.length,items};
}
function bandService({store,now=Date.now,newId=randomUUID}){
 return {async execute(auth,id,action,{operationId,confirmationPhrase}){
  check(validId(id)&&validId(operationId)&&confirmationPhrase===action.toUpperCase(),400);
  return store.transaction(async tx=>{
   check(await tx.authorize(auth.uid,'control.bands.write'),403);
   const band=await tx.getBand(id);check(band?.authoritative===true&&validId(band.orgId),404);
   const old=await tx.getOperation(auth.uid,operationId);
   if(old){check(old.id===id&&old.action===action,409);return old.result;}
   const target={block:'blocked',unblock:'open',close:'closed'}[action];
   check(target&&band.status!=='closed'&&(action==='close'||(action==='block'?band.status==='open':band.status==='blocked')),409);
   const result={status:target,sync:'pending'};
   tx.updateBand(id,{status:target,restrictionOnly:true,changedAt:now()});
   tx.appendAudit({id:newId(),actorUid:auth.uid, action:'band.'+action,targetId:id,at:now(),previousStatus:band.status,newStatus:target});
   tx.writeOperation(auth.uid,operationId,{id,action,result});
   return result;
  });
 }};
}
function createControlPilot({projectionStore,lifecycle,bands,now=Date.now}={}){
 const available=scopes.filter(s=>s==='control.directory'||s==='control.usage'||s==='control.bands'?!!projectionStore:s==='control.bands.write'?!!bands:!!lifecycle);
 return {available,async run({route,request,url,session,verify,origin}){
  function authorized(s){return s&&s.uid===session.uid&&s.has(route.scope)&&available.includes(route.scope);}
  check(authorized(session),403);
  if(route.method==='GET'){
   check(request.method==='GET',405);
   let result;
   if(route.type==='directory'){const s=await projectionStore.read('directory');result={users:listProjection(s,'users'),organisations:listProjection(s,'organisations')};}
   else if(route.type==='bands'){result=listProjection(await projectionStore.read('bands'),'bands');}
   else {const q=url.searchParams;check(q.size===3&&['from','to','step'].every(k=>q.getAll(k).length===1));result=usageProjection(await projectionStore.read('usage'),{from:Number(q.get('from')),to:Number(q.get('to')),step:q.get('step')});}
   check(authorized(await verify(request)),403);return result;
  }
  check(request.method==='POST'&&origin&&request.headers.get('origin')===origin&&url.origin===origin,403);
  check(Number.isSafeInteger(session.authAt)&&now()-session.authAt>=0&&now()-session.authAt<=300000,403);
  check(request.headers.get('content-type')?.split(';')[0]==='application/json',400);
  const reader=request.body?.getReader();check(reader,400);
  let length=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;check(length<=4096,413);parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
  let body;try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw deny(400);}
  check(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).every(k=>['operationId','confirmationId','confirmationPhrase'].includes(k)),400);
  const fresh=await verify(request);check(authorized(fresh)&&Number.isSafeInteger(fresh.authAt)&&now()-fresh.authAt>=0&&now()-fresh.authAt<=300000,403);
  check(validId(fresh.sessionId)&&fresh.sessionId===session.sessionId,403);
  const auth={uid:fresh.uid,sessionId:fresh.sessionId,audience:'admin-console',mfaAt:fresh.authAt,scopes:[route.scope]};
  if(route.type==='band')return bands.execute(auth,route.id,route.action,body);
  if(route.action==='prepare-delete')return lifecycle.prepareDeletion(auth,route.id);
  check(body.confirmationPhrase===({revoke:'DECONNECTER',suspend:'SUSPENDRE',reactivate:'REACTIVER',delete:'SUPPRIMER'}[route.action]),400);
  return lifecycle.execute(auth,route.action,route.id,body);
 }};
}
function firestoreProjectionStore(db){return {async read(key){return (await db.collection('frammanagerAdminControlProjections').doc(key).get()).data();}};}
module.exports={routeControl,createControlPilot,firestoreProjectionStore,bandService,usageProjection,listProjection,scopes};
