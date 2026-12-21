'use strict';

const identifier=/^[A-Za-z0-9_-]{1,128}$/;
const requestIdentifier=/^[A-Za-z0-9_-]{16,128}$/;
const cursorPattern=/^[A-Za-z0-9_-]{1,512}$/;
const mutations=new Set(['ticket-reply','ticket-status']);
const statuses=new Set(['open','resolved']);
const allowedAuditActions=new Set(['ticket.reply','ticket.status','ticket.resolve','ticket.reopen','account.suspend','account.restore']);
const allowedAuditResults=new Set(['success','denied','conflict']);
const maxJsonSize=12*1024;
function routeFor(path){
 if(path==='/api/admin/tickets')return {type:'ticket-list',method:'GET',scopes:['tickets']};
 if(path==='/api/admin/audit/events')return {type:'audit-list',method:'GET',scopes:['audit']};
 const m=/^\/api\/admin\/tickets\/([A-Za-z0-9_-]{1,128})(?:\/(replies|status))?$/.exec(path);
 if(!m)return null;
 if(m[2]==='replies')return {type:'ticket-reply',method:'POST',ticketId:m[1],scopes:['tickets','tickets.reply']};
 if(m[2]==='status')return {type:'ticket-status',method:'POST',ticketId:m[1],scopes:['tickets','tickets.manage']};
 return {type:'ticket-detail',method:'GET',ticketId:m[1],scopes:['tickets']};
}
const needsAdminBody=path=>mutations.has(routeFor(path)?.type);
const problem=(status,error)=>[status,{error}];
const denied=()=>problem(403,'Accès non autorisé.');
const malformed=()=>problem(400,'Demande non valide.');
const unavailable=()=>problem(503,'Fonction temporairement indisponible.');
const sameOrigin=origin=>{
 if(origin===undefined||origin===null)return null;
 let parsed;try{parsed=new URL(origin);}catch{}
 if(parsed?.protocol!=='https:'||parsed.origin!==origin)throw new TypeError('Origine HTTPS exacte requise pour les opérations privées.');
 return origin;
};
const safeId=x=>typeof x==='string'&&identifier.test(x);
const date=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const plain=(x,max)=>typeof x==='string'&&x.length>=1&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x);
function ticketSummary(x){
 if(!safeId(x?.id)||!plain(x?.subject,160)||!statuses.has(x?.status)||!date(x?.createdAt))throw Error();
 return {id:x.id,subject:x.subject,status:x.status,createdAt:x.createdAt,
  ...(date(x.updatedAt)?{updatedAt:x.updatedAt}:{})};
}
function ticketMessage(x){
 if(!safeId(x?.id)||!['user','support'].includes(x?.author)||!plain(x?.text,4000)||!date(x?.createdAt))throw Error();
 return {id:x.id,author:x.author,text:x.text,createdAt:x.createdAt};
}
const contextFields={route:/^(?:guide|parametres)$/,version:/^[0-9]{1,5}(?:\.[0-9]{1,5}){1,3}(?:-(?:alpha|beta|preview|rc)(?:\.[0-9]{1,5})?)?$/,
 operation:/^signalement$/,code:/^non_classe$/};
function projectContext(x){
 if(!isObject(x))return undefined;
 const fields=Object.fromEntries(Object.entries(contextFields).flatMap(([k,regex])=>typeof x[k]==='string'&&regex.test(x[k])?[[k,x[k]]]:[]));
 return Object.keys(fields).length?fields:undefined;
}
function ticketDetail(x,ticketId){
 const ticket=ticketSummary(x);
 if(ticket.id!==ticketId||!Array.isArray(x.messages)||x.messages.length>100)throw Error();
 const context=projectContext(x.context);
 return {...ticket,...(context?{context}:{}),messages:x.messages.map(ticketMessage),...(x.messagesTruncated===true?{messagesTruncated:true}:{})};
}
function auditEvent(x){
 if(!safeId(x?.id)||!allowedAuditActions.has(x?.action)||!allowedAuditResults.has(x?.result)||!date(x?.createdAt))throw Error();
 return {id:x.id,action:x.action,result:x.result,createdAt:x.createdAt};
}
function pagination(params,{fromTickets=false}={}){
 const allowed=fromTickets?['status','limit','cursor']:['limit','cursor'];
 if([...params.keys()].some(k=>!allowed.includes(k)||params.getAll(k).length!==1))return null;
 const limit=params.get('limit')??'25';
 const cursor=params.get('cursor');
 const status=params.get('status')??'all';
 if(!/^[1-9][0-9]?$/.test(limit)||Number(limit)>50||(cursor!==null&&!cursorPattern.test(cursor))||(fromTickets&&status!=='all'&&!statuses.has(status)))return null;
 return {limit:Number(limit),cursor,...(fromTickets?{status}:{})};
}
function projectPage(result,key,limit,project){
 if(!Array.isArray(result?.[key])||result[key].length>limit)throw Error();
 const nextCursor=result.nextCursor??null;
 if(nextCursor!==null&&(typeof nextCursor!=='string'||!cursorPattern.test(nextCursor)))throw Error();
 return {[key]:result[key].map(project),nextCursor};
}
async function readJson(request){
 const type=(request.headers.get('content-type')??'').trim();
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))return {error:problem(415,'Format JSON attendu.')};
 const length=request.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxJsonSize))return {error:problem(413,'Demande trop volumineuse.')};
 const reader=request.body?.getReader();
 if(!reader)return {error:malformed()};
 let lengthRead=0;const chunks=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   lengthRead+=value.byteLength;
   if(lengthRead>maxJsonSize)return {error:problem(413,'Demande trop volumineuse.')};
   chunks.push(Buffer.from(value.buffer,value.byteOffset,value.byteLength));
  }
  return {value:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,lengthRead)))};
 }catch{return {error:malformed()};}
 finally{reader.releaseLock();}
}
function writeResult(out,route){
 if(out?.kind==='not-found')return problem(404,'Ticket introuvable.');
 if(out?.kind==='conflict')return problem(409,'Conflit. Actualisez le ticket avant de réessayer.');
 if(out?.kind==='denied')return denied();
 const isReply=route.type==='ticket-reply';
 const successKind=isReply?'created':'updated';
 if(out?.kind!==successKind&&out?.kind!=='duplicate')throw Error();
 const status=isReply&&out.kind==='created'?201:200;
 if(isReply){
  const message=ticketMessage(out.message);
  if(message.author!=='support')throw Error();
  return [status,{message}];
 }
 const ticket=ticketSummary(out.ticket);
 if(ticket.id!==route.ticketId)throw Error();
 return [status,{ticket}];
}
function createPrivateOperations({ticketStore,auditStore,sessionOrigin,now=Date.now}={}){
 const origin=sameOrigin(sessionOrigin);
 const available=[];
 if(typeof ticketStore?.list==='function'&&typeof ticketStore?.detail==='function')available.push('tickets');
 if(available.includes('tickets')&&origin){
  if(typeof ticketStore.reply==='function')available.push('tickets.reply');
  if(typeof ticketStore.setStatus==='function')available.push('tickets.manage');
 }
 if(typeof auditStore?.list==='function')available.push('audit');
 const inform={available,run:async(request,url,route,identity)=>{
  if(!route.scopes.every(s=>identity.has(s)))return denied();
  if(!route.scopes.every(s=>available.includes(s)))return unavailable();
  const adminUid=identity.uid;
  if(route.type==='ticket-list'){
   const params=pagination(url.searchParams,{fromTickets:true});
   if(!params)return malformed();
   const page=await ticketStore.list({adminUid,...params});
   return [200,projectPage(page,'tickets',params.limit,ticketSummary)];
  }
  if(route.type==='audit-list'){
   const params=pagination(url.searchParams);
   if(!params)return malformed();
   const page=await auditStore.list({adminUid,...params});
   return [200,projectPage(page,'events',params.limit,auditEvent)];
  }
  if(url.search)return malformed();
  const ticketId=route.ticketId;
  if(route.type==='ticket-detail'){
   const ticket=await ticketStore.detail({adminUid,ticketId});
   return ticket?[200,{ticket:ticketDetail(ticket,ticketId)}]:problem(404,'Ticket introuvable.');
  }
  if(!origin||request.headers.get('origin')!==origin)return denied();
  const json=await readJson(request);
  if(json.error)return json.error;
  const body=json.value,isReply=route.type==='ticket-reply';
  const field=isReply?'text':'status';
  if(!isObject(body)||Object.keys(body).length!==2||!Object.hasOwn(body,field)||!Object.hasOwn(body,'requestId')||
    typeof body.requestId!=='string'||!requestIdentifier.test(body.requestId))return malformed();
  const text=isReply&&typeof body.text==='string'?body.text.replace(/\r\n?/g,'\n').trim():null;
  if(isReply?!plain(text,4000):!statuses.has(body.status))return malformed();
  const at=now();
  if(at>=identity.endsAt||!(await identity.stillAuthorized(route.scopes)))return denied();
  const args={adminUid,ticketId,requestId:body.requestId,now:at};
  const out=isReply?await ticketStore.reply({...args,text}):await ticketStore.setStatus({...args,status:body.status});
  return writeResult(out,route);
 }};
 return inform;
}
module.exports={createPrivateOperations,routeFor,needsAdminBody};
