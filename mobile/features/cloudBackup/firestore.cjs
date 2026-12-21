'use strict';
const m=require('./model.cjs');
const str=x=>({stringValue:x}), num=x=>({integerValue:String(x)});
const message=(code)=>({
 offline:'Internet est nécessaire. Vos données locales sont conservées.',
 auth:'Reconnectez-vous avec votre adresse confirmée pour accéder à la sauvegarde.',
 conflict:'Une autre sauvegarde existe ou a changé. Rien n’a été remplacé.',
 invalid:'Sauvegarde inaccessible ou incomplète. Vos données locales sont conservées.',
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
  const token=await auth.getIdToken();
  if(!token||auth.getCurrentUser()?.uid!==user.uid)throw failure('auth');
  return {uid:user.uid,token,path:'/backupVaults/'+encodeURIComponent(user.uid)};
 }
 function alive(s){if(auth.getCurrentUser()?.uid!==s.uid)throw failure('auth');}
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
 async function status(){const s=await who(),h=await head(s);return h?{uid:s.uid,...h}:null;}
 async function save(state,expectedRevision,expectedUid){
  const s=await who(expectedUid), next=m.pack(state), h=await head(s);
  if((h?.revision??null)!==expectedRevision)throw failure('conflict');
  const revision=(h?.revision??0)+1, savedAt=now();
  if(!Number.isSafeInteger(revision)||!Number.isFinite(Date.parse(savedAt)))throw failure('invalid');
  const writes=[doc(s,'',{format:num(next.format),revision:num(revision),count:num(next.parts.length),
     localFiles:num(next.localFiles),savedAt:str(savedAt)},h?{updateTime:h.updateTime}:{exists:false})];
  next.parts.forEach((value,i)=>writes.push(doc(s,slot(i),{revision:num(revision),index:num(i),body:str(value)})));
  for(let i=next.parts.length;i<(h?.count??0);i++)writes.push({delete:db+'/documents'+s.path+slot(i)});
  await request(s,':commit','POST',{writes});
  return {uid:s.uid,revision,savedAt,localFiles:next.localFiles};
 }
 async function read(){
  const s=await who(), h=await head(s);
  if(!h)return null;
  const parts=await Promise.all(Array.from({length:h.count},(_,i)=>request(s,s.path+slot(i),'GET',null,true).then(doc=>{
   const f=doc?.fields;
   if(integer(f?.revision)!==h.revision||integer(f?.index)!==i||typeof string(f?.body)!=='string')throw failure('conflict');
   return string(f.body);
  })));
  const check=await head(s);
  if(check?.updateTime!==h.updateTime)throw failure('conflict');
  return {state:m.unpack(h,parts),meta:{uid:s.uid,revision:h.revision,savedAt:h.savedAt,localFiles:h.localFiles}};
 }
 return {status,save,read};
}
module.exports={createFirestoreBackup};
