'use strict';
const COL='frammanagerSupportTickets', RATE='frammanagerSupportRate';
const UID=/^[-_a-zA-Z0-9]{1,128}$/, ID=/^[a-f0-9]{32}$/;
const SEMVER=/^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/;
const pageSize=40;
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const sf=x=>({stringValue:x}), str=x=>x?.stringValue;
const idOf=d=>typeof d?.name==='string'?d.name.split('/').at(-1):null;
const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?x:null;
const messages={
 auth:'Reconnectez-vous à votre compte Firebase avec une adresse confirmée.',
 offline:'Impossible de joindre le support. Votre texte est toujours ici. Réessayez quand vous aurez Internet.',
 denied:'Le support n’a pas accepté l’envoi ou n’est pas encore disponible. Attendez quelques secondes avant de réessayer.',
 rate:'Le support reçoit trop de demandes. Réessayez dans un instant.',
 missing:'Ce signalement n’est pas disponible.',
 closed:'Cette conversation est terminée.',
 no_data:'Impossible de lire cette conversation pour le moment.',
 conflict:'Cet envoi existe peut-être déjà. Actualisez la conversation avant de réessayer.',
 input:'Renseignez un sujet de 3 à 120 caractères et un message de 1 à 2 000 caractères.'
};
function err(code){return Object.assign(Error(messages[code]??messages.no_data),{code});}
function technicalContext(route,version){
 if(!['guide','parametres'].includes(route)||typeof version!=='string'||!SEMVER.test(version))return null;
 return {route,version,operation:'signalement',code:'non_classe'};
}
function permittedContext(value){
 if(!plain(value)||Object.keys(value).length!==4||value.operation!=='signalement'||value.code!=='non_classe')return null;
 return technicalContext(value.route,value.version);
}
function readContext(field){
 const fields=field?.mapValue?.fields;
 if(!plain(fields))return null;
 return permittedContext(Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,str(v)])));
}
function normalized(value,min,max){
 const s=typeof value==='string'?value.trim():'';
 if(s.length<min||s.length>max)throw err('input');
 return s;
}
// IDs are collision-avoidance keys, never bearer credentials. Firestore's
// create precondition prevents overwrites even if a stale retry reuses an ID.
function newId(){
 const secure=globalThis.crypto;
 if(typeof secure?.getRandomValues==='function'){
  try{return Array.from(secure.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}catch{}
 }
 const time=Date.now().toString(16).slice(-12).padStart(12,'0');
 return time+Array.from({length:20},()=>Math.floor(Math.random()*16).toString(16)).join('');
}
function requireId(id){if(typeof id!=='string'||!ID.test(id))throw err('missing');return id;}
function parseTicket(document,uid){
 const id=idOf(document), f=document?.fields;
 if(!ID.test(id??'')||str(f?.ownerUid)!==uid||!date(f?.createdAt?.timestampValue))return null;
 return {id,subject:typeof str(f.subject)==='string'?str(f.subject).slice(0,120):'',status:['open','resolved'].includes(str(f.status))?str(f.status):'unknown',
  createdAt:f.createdAt.timestampValue,context:readContext(f.context)};
}
function parseMessage(document){
 const id=idOf(document), f=document?.fields;
 if(!ID.test(id??'')||!['user','support'].includes(str(f?.author))||!date(f?.createdAt?.timestampValue)||typeof str(f.text)!=='string')return null;
 return {id,author:str(f.author),text:str(f.text).slice(0,2000),createdAt:f.createdAt.timestampValue};
}
const descending=(a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||b.id.localeCompare(a.id);

function createSupportApi({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof auth?.getIdToken!=='function'||typeof auth?.getCurrentUser!=='function'||typeof fetchImpl!=='function')throw err('no_data');
 if(emulatorOrigin!=null&&!/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw err('no_data');
 const db='projects/'+projectId+'/databases/(default)', root=db+'/documents';
 const origin=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+root;
 const ticketPath=id=>'/'+COL+'/'+requireId(id);
 const msgPath=(tid,id)=>ticketPath(tid)+'/messages/'+requireId(id);
 const active=uid=>{const current=auth.getCurrentUser();return current?.uid===uid&&current.emailVerified===true;};
 async function identity(expectedUid){
  if(!UID.test(expectedUid??'')||!active(expectedUid))throw err('auth');
  let token;
  try{token=await auth.getIdToken();}catch{if(!active(expectedUid))throw err('auth');throw err('offline');}
  if(!token||!active(expectedUid))throw err('auth');
  return {uid:expectedUid,token};
 }
 async function request(session,path,{method='GET',payload,mayMissing=false}={}){
  if(!active(session.uid))throw err('auth');
  let response,data;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  try{
   response=await fetchImpl(origin+path,{method,signal:controller.signal,
    headers:{Authorization:'Bearer '+session.token,...(payload?{'Content-Type':'application/json'}:{})},
    ...(payload?{body:JSON.stringify(payload)}:{})});
   data=await response.json();
  }catch{if(!active(session.uid))throw err('auth');throw err('offline');}
  finally{clearTimeout(timeout);}
  if(!active(session.uid))throw err('auth');
  if(response.ok)return data;
  if(response.status===404&&mayMissing)return null;
  if(response.status===401)throw err('auth');
  if(response.status===403)throw err('denied');
  if(response.status===404)throw err('missing');
  if(response.status===429)throw err('rate');
  if(response.status>=500)throw err('offline');
  if([409,412].includes(response.status)||['ABORTED','ALREADY_EXISTS','FAILED_PRECONDITION'].includes(data?.error?.status))throw err('conflict');
  throw err('no_data');
 }
 const write=(path,fields,timing,first=true)=>({update:{name:root+path,fields},
  updateTransforms:[{fieldPath:timing,setToServerValue:'REQUEST_TIME'}],...(first?{currentDocument:{exists:false}}:{})});
 const limit=(tid,id,uid)=>write('/'+RATE+'/'+uid,{ticketId:sf(tid),messageId:sf(id)},'sentAt',false);
 const message=(tid,id,text)=>write(msgPath(tid,id),{author:sf('user'),text:sf(text)},'createdAt');
 async function listTickets(uid,cursor=null){
  const session=await identity(uid);
  const query={from:[{collectionId:COL}],where:{fieldFilter:{field:{fieldPath:'ownerUid'},op:'EQUAL',value:sf(uid)}},
   orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:pageSize};
  if(cursor)query.startAt={values:[{referenceValue:root+ticketPath(cursor)}],before:false};
  const rows=await request(session,':runQuery',{method:'POST',payload:{structuredQuery:query}});
  if(!Array.isArray(rows))throw err('no_data');
  const docs=rows.map(r=>r?.document).filter(Boolean);
  const parsed=docs.map(d=>parseTicket(d,uid)).filter(Boolean).sort(descending);
  const last=docs.at(-1)?.name?.split('/').at(-1);
  return {tickets:parsed,cursor:docs.length===pageSize&&ID.test(last??'')?last:null};
 }
 async function readTicket(uid,tid,pageToken=null){
  const session=await identity(uid), path=ticketPath(tid);
  const ticket=parseTicket(await request(session,path),uid);
  if(!ticket)throw err('missing');
  const query={from:[{collectionId:'messages'}],orderBy:[{field:{fieldPath:'createdAt'},direction:'DESCENDING'},
    {field:{fieldPath:'__name__'},direction:'DESCENDING'}],limit:pageSize};
  if(pageToken&&date(pageToken.createdAt))query.startAt={values:[{timestampValue:pageToken.createdAt},
    {referenceValue:root+msgPath(tid,pageToken.id)}],before:false};
  const page=await request(session,path+':runQuery',{method:'POST',payload:{structuredQuery:query}});
  if(!Array.isArray(page))throw err('no_data');
  const docs=page.map(r=>r?.document).filter(Boolean), last=parseMessage(docs.at(-1));
  return {ticket,messages:docs.map(parseMessage).filter(Boolean).sort(descending),
    cursor:docs.length===pageSize&&last?{id:last.id,createdAt:last.createdAt}:null};
 }
 async function openTicket(uid,id,{subject,text,context}){
  const title=normalized(subject,3,120), body=normalized(text,1,2000), meta=permittedContext(context), path=ticketPath(id);
  const session=await identity(uid);
  const fields={ownerUid:sf(uid),subject:sf(title),status:sf('open'),
   ...(meta?{context:{mapValue:{fields:Object.fromEntries(Object.entries(meta).map(([k,v])=>[k,sf(v)]))}}}:{})};
  try{
   await request(session,':commit',{method:'POST',payload:{writes:[write(path,fields,'createdAt'),message(id,id,body),limit(id,id,uid)]}});
  }catch(error){
   if(!['conflict','denied','offline'].includes(error.code))throw error;
   const previous=await request(session,path,{mayMissing:true}).then(d=>parseTicket(d,uid)).catch(()=>null);
   if(!previous||previous.subject!==title)throw error;
   const first=await request(session,msgPath(id,id),{mayMissing:true}).then(parseMessage).catch(()=>null);
   if(!first||first.author!=='user'||first.text!==body)throw error;
  }
  return id;
 }
 async function sendMessage(uid,tid,id,value){
  const body=normalized(value,1,2000), path=msgPath(tid,id);
  const session=await identity(uid);
  try{
   await request(session,':commit',{method:'POST',payload:{writes:[message(tid,id,body),limit(tid,id,uid)]}});
  }catch(error){
   if(!['conflict','denied','offline'].includes(error.code))throw error;
   const previous=await request(session,path,{mayMissing:true}).then(parseMessage).catch(()=>null);
   if(!previous||previous.author!=='user'||previous.text!==body)throw error;
  }
  return id;
 }
 return {listTickets,readTicket,openTicket,sendMessage};
}
module.exports={createSupportApi,newId,technicalContext,permittedContext,descending};
