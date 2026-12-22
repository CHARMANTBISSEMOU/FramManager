'use strict';
const {moduleLinkServer,firestoreWorkspaceStore,queue,requestPath}=require('../firebase/module-link-server.cjs');
function createModuleLinkRuntime({db,auth,env,clock=Date.now}){
 if(env?.FRAM_WORKSPACE_LINKS!=='on')return null;
 const server=moduleLinkServer({store:firestoreWorkspaceStore(db),now:clock});
 return async request=>{
  const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  const url=new URL(request.url),bearer=/^Bearer ([A-Za-z0-9_.-]{1,8192})$/.exec(request.headers.get('authorization')??'');
  if(!bearer)return reply(401,{error:'Connexion requise.'});
  let identity;try{identity=await auth.verifyIdToken(bearer[1],true);}catch{return reply(401,{error:'Connexion requise.'});}
  if(identity?.email_verified!==true)return reply(403,{error:'Adresse non confirmée.'});
  if(url.search)return reply(400,{error:'Demande non valide.'});
  let body={};
  if(request.method==='POST')try{
   if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))throw Error();
   const reader=request.body?.getReader();if(!reader)throw Error();const chunks=[];let n=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>2048)throw Error();chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  }catch{return reply(400,{error:'Demande non valide.'});}
  try{return reply(200,await server.handle({uid:identity.uid,method:request.method,route:url.pathname,body,key:request.headers.get('idempotency-key')}));}
  catch(e){return reply([400,403,404,409].includes(e?.status)?e.status:503,{error:'Liaison indisponible.'});}
 };
}
function createModuleLinkPushWorker({db,notifications,clock=Date.now}){
 return {async poll(){
  const page=await db.collection(queue).orderBy('createdAt').limit(30).get(),result={accepted:0,skipped:0,unconfirmed:0,expired:0};
  for(const row of page.docs){
   const item=row.data();
   if(!Number.isSafeInteger(item?.createdAt)||clock()-item.createdAt>86400000){await row.ref.delete();result.expired++;continue;}
   const link=(await db.doc(requestPath(item.orgId,item.requestId)).get()).data();
   if(link?.status!=='pending'||link.recipientUid!==item.recipientUid||link.alertId!==row.id){await row.ref.delete();result.skipped++;continue;}
   const sent=await notifications.dispatchAlert(row.id);
   for(const key of ['accepted','skipped','unconfirmed'])result[key]+=sent[key]??0;
   await row.ref.delete();
  }
  return result;
 }};
}
module.exports={createModuleLinkRuntime,createModuleLinkPushWorker};
