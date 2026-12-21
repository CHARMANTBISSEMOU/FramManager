'use strict';
const {notificationServer,firestoreNotificationStore,expoTransport,firebaseDeviceSessionGuard}=require('../firebase/notifications-server.cjs');
const {createReceiptService,expoReceiptTransport}=require('../firebase/notifications-receipts.cjs');
const {createSupportPushWorker}=require('./support-push.cjs');
const route=/^\/v1\/me\/notification-(?:devices|alerts)\/[A-Za-z0-9_-]{1,128}$/;
const max=2048;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
async function read(request){
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))throw Error();
 const len=request.headers.get('content-length');
 if(len&&(!/^\d+$/.test(len)||Number(len)>max))throw Error();
 const reader=request.body?.getReader();if(!reader)throw Error();
 let size=0;const chunks=[];
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>max)throw Error();
   chunks.push(Buffer.from(value));
  }
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)));
  const keys=['token','platform','consent'];
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==keys.length||!keys.every(k=>Object.hasOwn(body,k)))throw Error();
  return body;
 }finally{reader.releaseLock();}
}
function createPushRuntime({db,auth,env,fetchImpl=globalThis.fetch}){
 if(env?.FRAM_SUPPORT_PUSH!=='on')return null;
 const accessToken=env.FRAM_EXPO_PUSH_ACCESS_TOKEN;
 if(typeof accessToken!=='string'||accessToken.length<12||accessToken.length>2048||/\s/.test(accessToken))throw Error('Accès de service aux notifications non configuré.');
 const protectedFetch=(url,options)=>fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
 const store=firestoreNotificationStore(db);
 let receipts;
 const server=notificationServer({enabled:true,store,verifyIdToken:auth.verifyIdToken.bind(auth),isSessionActive:firebaseDeviceSessionGuard(auth),
  send:expoTransport({fetchImpl:protectedFetch,accessToken}),recordReceipt:(...args)=>receipts.record(...args)});
 receipts=createReceiptService({db,fetchReceipts:expoReceiptTransport({fetchImpl:protectedFetch,accessToken}),revokeToken:server.revokeToken});
 return {server,receipts,handle:async request=>{
  const url=new URL(request.url);
  if(!route.test(url.pathname)||url.search)return reply(404,{error:'Action indisponible.'});
  const authorization=request.headers.get('authorization');
  if(!authorization||!/^Bearer [A-Za-z0-9_.-]{1,8192}$/.test(authorization))return reply(401,{error:'Connexion requise.'});
  let body;
  if(request.method==='PUT'){try{body=await read(request);}catch{return reply(400,{error:'Demande non valide.'});}}
  try{return reply(200,await server.handle({method:request.method,url:url.pathname,authorization,body}));}
  catch(e){return reply([400,401,403,404,409,429,503].includes(e?.status)?e.status:503,{error:'Notification indisponible.'});}
 }};
}
function supportPushJob({db,auth,env,documentId}){
 const runtime=createPushRuntime({db,auth,env});
 if(!runtime)return null;
 return createSupportPushWorker({db,notifications:runtime.server,receiptService:runtime.receipts,documentId,
  adminUid:env.FRAM_SUPPORT_PUSH_ADMIN_UID,notBefore:Date.parse(env.FRAM_SUPPORT_PUSH_NOT_BEFORE??'')});
}
module.exports={createPushRuntime,supportPushJob,route};
