'use strict';
const m=require('./model.cjs');
const {equal}=require('./conflict.cjs');
const str=x=>({stringValue:x}), num=x=>({integerValue:String(x)});
const message=(code)=>({
 offline:'Internet est nécessaire. Vos données locales sont conservées.',
 auth:'Reconnectez-vous avec votre adresse confirmée pour accéder à la sauvegarde.',
 conflict:'Une autre sauvegarde existe ou a changé. Rien n’a été remplacé.',
 invalid:'Sauvegarde inaccessible ou incomplète. Vos données locales sont conservées.',
 unconfirmed:'Sauvegarde non confirmée par Firebase. Vos données locales sont conservées. Vérifiez la copie en ligne avant de réessayer.',
}[code]??'Sauvegarde indisponible.');
function failure(code){return Object.assign(new Error(message(code)),{code});}
const integer=f=>/^[0-9]+$/.test(f?.integerValue??'')?Number(f.integerValue):NaN;
const string=f=>f?.stringValue;
function createFirestoreBackup({projectId,auth,fetchImpl=globalThis.fetch,now=()=>new Date().toISOString(),emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof auth?.getIdToken!=='function'||typeof auth?.getCurrentUser!=='function')throw Error('Configuration Firebase incomplète.');
 if(emulatorOrigin!=null&&!/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw Error('Hôte de test local uniquement.');
 const db='projects/'+projectId+'/databases/(default)', url=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+db+'/documents';
 async function who(expectedUid){
  const user=auth.getCurrentUser();
  if(!user||typeof user.uid!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(user.uid)||user.emailVerified!==true||(expectedUid!=null&&user.uid!==expectedUid))throw failure('auth');
  const generation=auth.getSessionVersion?.();
  let token;try{token=await auth.getIdToken();}catch{throw failure('offline');}
  if(!token||auth.getCurrentUser()?.uid!==user.uid||auth.getSessionVersion?.()!==generation)throw failure('auth');
  return {uid:user.uid,generation,token,path:'/backupVaults/'+encodeURIComponent(user.uid)};
 }
 function alive(s){if(auth.getCurrentUser()?.uid!==s.uid||auth.getSessionVersion?.()!==s.generation)throw failure('auth');}
 async function request(s,path,method='GET',body,allowMissing=false){
  alive(s); let reply, payload;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  try{
   reply=await fetchImpl(url+path,{method,signal:controller.signal,headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   payload=await reply.json();
  }catch{throw failure('offline');}
  finally{clearTimeout(timeout);}
  alive(s);
  if(allowMissing&&reply.status===404)return null;
  if(reply.status===401||reply.status===403)throw failure('auth');
  if(reply.status===409||reply.status===412||['ABORTED','FAILED_PRECONDITION','ALREADY_EXISTS'].includes(payload?.error?.status))throw failure('conflict');
  if(!reply.ok)throw failure(reply.status>=500?'offline':'invalid');
  return payload;
 }
 async function head(s){
  const doc=await request(s,s.path,'GET',null,true);
  if(!doc)return null;
  const {fields:f,updateTime}=doc;
  if(!f||typeof updateTime!=='string')throw failure('invalid');
  const revision=integer(f.revision), count=integer(f.count), format=integer(f.format), localFiles=integer(f.localFiles), savedAt=string(f.savedAt);
  if(format!==1||!Number.isSafeInteger(revision)||revision<1||!Number.isInteger(count)||count<1||count>m.maxPieces||
     !Number.isSafeInteger(localFiles)||localFiles<0||typeof savedAt!=='string'||!Number.isFinite(Date.parse(savedAt)))throw failure('invalid');
  return {revision,count,format,localFiles,savedAt,updateTime};
 }
 const doc=(s,path,fields,currentDocument)=>({update:{name:db+'/documents'+s.path+path,fields},...(currentDocument?{currentDocument}:{})});
 const slot=i=>'/pieces/p'+String(i).padStart(2,'0');
 async function status(expectedUid){const s=await who(expectedUid),h=await head(s);return h?{uid:s.uid,...h}:null;}
 async function save(state,expectedRevision,expectedUid){
  const s=await who(expectedUid), next=m.pack(state), h=await head(s);
  if((h?.revision??null)!==expectedRevision)throw failure('conflict');
  const revision=(h?.revision??0)+1, savedAt=now();
  if(!Number.isSafeInteger(revision)||!Number.isFinite(Date.parse(savedAt)))throw failure('invalid');
  const writes=[doc(s,'',{format:num(next.format),revision:num(revision),count:num(next.parts.length),
     localFiles:num(next.localFiles),savedAt:str(savedAt)},h?{updateTime:h.updateTime}:{exists:false})];
  next.parts.forEach((value,i)=>writes.push(doc(s,slot(i),{revision:num(revision),index:num(i),body:str(value)})));
  for(let i=next.parts.length;i<(h?.count??0);i++)writes.push({delete:db+'/documents'+s.path+slot(i)});
  try{await request(s,':commit','POST',{writes});}
  catch(e){
   // The server may have committed before the connection dropped. Only an
   // identical complete remote revision can resolve that ambiguity.
   if(e.code!=='offline')throw e;
  }
  let verified;
  try{verified=await readSnapshot(s);}
  catch(e){if(e.code==='auth')throw e;throw failure('unconfirmed');}
  if(!verified||verified.meta.revision!==revision||verified.meta.savedAt!==savedAt||
     verified.meta.localFiles!==next.localFiles||!sameParts(verified.parts,next.parts))
    throw failure('unconfirmed');
  return verified.meta;
 }
 const sameParts=(a,b)=>a.length===b.length&&a.every((part,i)=>part===b[i]);
 async function readSnapshot(s){
  const h=await head(s);
  if(!h)return null;
  const parts=await Promise.all(Array.from({length:h.count},(_,i)=>request(s,s.path+slot(i),'GET',null,true).then(doc=>{
   const f=doc?.fields;
   if(integer(f?.revision)!==h.revision||integer(f?.index)!==i||typeof string(f?.body)!=='string')throw failure('conflict');
   return string(f.body);
  })));
  const check=await head(s);
  if(check?.updateTime!==h.updateTime)throw failure('conflict');
  let snapshot;try{snapshot=m.unpack(h,parts);}catch{throw failure('invalid');}
  return {state:snapshot,parts,meta:{uid:s.uid,revision:h.revision,savedAt:h.savedAt,localFiles:h.localFiles,verifiedAt:now()}};
 }
 async function read(expectedUid){const snapshot=await readSnapshot(await who(expectedUid));if(!snapshot)return null;return {state:snapshot.state,meta:snapshot.meta};}
 async function verify(state,expectedUid){
  const s=await who(expectedUid),local=m.pack(state),remote=await readSnapshot(s);
  if(!remote)return {matched:false,reason:'missing'};
  if(!sameParts(remote.parts,local.parts)&&!equal(remote.state,m.unpack({format:local.format,count:local.parts.length},local.parts)))return {matched:false,reason:'different',revision:remote.meta.revision};
  return {matched:true,meta:remote.meta};
 }
 async function clearWorkspace(blank,expectedRevision,expectedUid){
  if(!expectedUid||blank.organisations?.length!==0||blank.requests?.length!==0||
    (blank.feedStores?.length??0)!==0||(blank.moduleLinkRequests?.length??0)!==0||m.pack(blank).parts.length!==1)throw failure('invalid');
  const receipt=await save(blank,expectedRevision,expectedUid),s=await who(expectedUid);
  // Confirm absence of all legacy secondary slots and exact blank payload.
  const leftovers=await Promise.all(Array.from({length:m.maxPieces-1},(_,i)=>request(s,s.path+slot(i+1),'GET',null,true)));
  if(leftovers.some(Boolean))throw failure('unconfirmed');
  const remote=await readSnapshot(s),local=m.pack(blank);
  if(!remote||remote.meta.revision!==receipt.revision||remote.meta.savedAt!==receipt.savedAt||!sameParts(remote.parts,local.parts))throw failure('unconfirmed');
  return remote.meta;
 }
 return {status,save,read,verify,clearWorkspace};
}
module.exports={createFirestoreBackup};
