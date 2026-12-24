'use strict';
const {newId}=require('../support/support.cjs');
const allowed=new Set(['sync-verification-failed','sync-conflict','storage-write-failed']);
const validUid=v=>/^[A-Za-z0-9_-]{1,128}$/.test(v??'');
const validId=v=>/^[a-f0-9]{32}$/.test(v??'');
const codeOk=v=>allowed.has(v);
const sf=v=>({stringValue:v});
const error=()=>Error('Envoi des diagnostics indisponible. Aucun rapport de sauvegarde n’a été remplacé.');
function createDiagnosticsTransport({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||!auth||typeof fetchImpl!=='function')throw error();
 if(emulatorOrigin&&!/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw error();
 const root='projects/'+projectId+'/databases/(default)/documents',url=(emulatorOrigin||'https://firestore.googleapis.com')+'/v1/'+root;
 const active=(uid,generation)=>validUid(uid)&&auth.getCurrentUser()?.uid===uid&&auth.getCurrentUser()?.emailVerified===true&&auth.getSessionVersion?.()===generation;
 async function session(uid,generation){
  if(!active(uid,generation))throw error();
  const token=await auth.getIdToken();if(!token||!active(uid,generation))throw error();
  return {uid,generation,token};
 }
 async function request(s,path,body,permitMissing=false){
  if(!active(s.uid,s.generation))throw error();
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
  try{
   const reply=await fetchImpl(url+path,{method:body?'POST':'GET',signal:ctl.signal,
    headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
   if(!active(s.uid,s.generation))throw error();
   if(reply.status===404&&permitMissing)return null;
   if(!reply.ok)throw error();
   return await reply.json();
  }finally{clearTimeout(timer);}
 }
 const consent=uid=>'/frammanagerSyncDiagnosticConsent/'+uid;
 const rate=uid=>'/frammanagerSyncDiagnosticRate/'+uid;
 const event=(uid,id)=>'/frammanagerSyncDiagnosticOwners/'+uid+'/syncDiagnosticEvents/'+id;
 const write=(path,fields,time,create=false)=>({update:{name:root+path,fields},
   updateTransforms:[{fieldPath:time,setToServerValue:'REQUEST_TIME'}],...(create?{currentDocument:{exists:false}}:{})});
 async function getConsent(uid,generation){const s=await session(uid,generation);return (await request(s,consent(uid),null,true))?.fields?.enabled?.booleanValue===true;}
 async function setConsent(uid,generation,enabled){
  const s=await session(uid,generation);
  await request(s,':commit',{writes:[write(consent(uid),{enabled:{booleanValue:enabled===true}},'updatedAt')]});
  const confirmed=await request(s,consent(uid));
  if(!active(uid,generation)||confirmed?.fields?.enabled?.booleanValue!==(enabled===true))throw error();
  return true;
 }
 async function send(uid,generation,row,stillAllowed=()=>true){
  if(!stillAllowed()||!validId(row?.id)||!codeOk(row?.event))throw error();
  const s=await session(uid,generation), path=event(uid,row.id);
  const fields={event:sf(row.event),surface:sf('mobile'),release:sf('unknown')};
  const matches=d=>d?.fields?.event?.stringValue===row.event&&d?.fields?.surface?.stringValue==='mobile'&&
   d?.fields?.release?.stringValue==='unknown'&&Number.isFinite(Date.parse(d?.fields?.createdAt?.timestampValue));
  // Reuse the same opaque ID after ambiguous commit; read acknowledgement first.
  if(matches(await request(s,path,null,true)))return true;
  const permission=await request(s,consent(uid),null,true);
  if(permission?.fields?.enabled?.booleanValue!==true||!stillAllowed())throw error();
  try{await request(s,':commit',{writes:[
    write(rate(uid),{eventId:sf(row.id)},'sentAt'),
    write(path,fields,'createdAt',true)
  ]});}catch{/* commit may have arrived; verify exactly the same immutable event */}
  if(!active(uid,generation)||!matches(await request(s,path,null,true)))throw error();
  return true;
 }
 return {getConsent,setConsent,send};
}
function createDiagnosticDelivery({auth,transport,makeId=newId,now=Date.now}){
 let current=null,queue=[],enabled=false,busy=null,lastAttempt=-Infinity,lastEvent=null,epoch=0;
 const watchers=new Set(),notify=()=>{for(const f of watchers)try{f();}catch{}};
 const identity=()=>{const user=auth.getCurrentUser();return user?.emailVerified===true?{uid:user.uid,generation:auth.getSessionVersion?.()}:null;};
 function refresh(){
  const next=identity();
  if(next?.uid===current?.uid&&next?.generation===current?.generation)return;
  current=next;const e=++epoch;enabled=false;queue=[];lastEvent=null;lastAttempt=-Infinity;notify();
  if(next&&transport.getConsent)void transport.getConsent(next.uid,next.generation).then(v=>{if(active(e)){enabled=v===true;notify();}}).catch(()=>{});
 }
 const active=e=>{refresh();return e===epoch&&!!current;};
 function snapshot(){refresh();return {enabled,pending:queue.length,busy:!!busy};}
 function subscribe(fn){watchers.add(fn);return()=>watchers.delete(fn);}
 async function setEnabled(next){
  refresh();if(!current)throw error();
  // Disable locally immediately, including unresolved network writes; no new
  // sends after this moment. A previously transmitted request cannot be recalled.
  const e=++epoch;enabled=false;queue=[];lastEvent=null;notify();
  const {uid,generation}=current;
  await transport.setConsent(uid,generation,next===true);
  if(!active(e))throw error();
  enabled=next===true;lastAttempt=-Infinity;notify();
 }
 function add(row){
  refresh();if(!enabled||!codeOk(row?.event))return false;
  // The same unresolved passive failure is not multiplied on every retry.
  if(lastEvent===row.event)return false;
  const id=makeId();if(!validId(id))return false;
  lastEvent=row.event;queue.push({id,event:row.event});if(queue.length>40)queue.shift();notify();
  return true;
 }
 function resolved(){lastEvent=null;}
 function flush(){
  refresh();if(!enabled||!queue.length||busy||now()-lastAttempt<60000)return Promise.resolve(false);
  const e=epoch,{uid,generation}=current,row=queue[0];lastAttempt=now();
  busy=(async()=>{
   try{if(await transport.send(uid,generation,row,()=>active(e)&&enabled)!==true||!active(e)||!enabled)return false;
    queue=queue.filter(x=>x.id!==row.id);return true;
   }catch{return false;}
   finally{busy=null;notify();}
  })();notify();return busy;
 }
 return {refresh,snapshot,subscribe,setEnabled,add,resolved,flush};
}
module.exports={createDiagnosticsTransport,createDiagnosticDelivery};
