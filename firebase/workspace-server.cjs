'use strict';
const {createHash}=require('node:crypto');
const stableId=(prefix,parts)=>prefix+'_'+createHash('sha256').update(JSON.stringify(parts)).digest('hex');
// Ne monter qu'après vérification serveur du jeton par verifyIdToken.
// Interface store : transaction(async tx => ...), tx.get(path), tx.create(path,data),
// tx.update(path,patch), tx.messages(collection,{cursor,limit}), tx.alerts(collection,{cursor,limit}).
// Les deux méthodes de listing sont des requêtes transactionnelles paginées, projections stables.
class ApiError extends Error { constructor(status){ super(status===401?'Authentification requise.':status===400?'Requête invalide.':status===409?'Conflit.':'Ressource indisponible.'); this.status=status; } }
const assert=(ok,status=404)=>{if(!ok)throw new ApiError(status);};
const id=v=>{assert(typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v),400);return v;};
const orgPath=o=>'organisations/'+id(o);
const alertsPath=u=>'users/'+id(u)+'/alerts';
const keyOf=(identity,action,k)=>'workspaceOperations/'+id(identity)+'/keys/'+action+'_'+id(k);
async function member(tx,o,u){return (await tx.get(o+'/members/'+id(u)))?.active===true;}
async function thread(tx,o,c,u){
 assert(await member(tx,o,u));
 const p=o+'/conversations/'+id(c),t=await tx.get(p);
 assert(t?.scope==='organisation');
 return p;
}
async function alertAccess(tx,uid,row){
 if(!row||row.recipientUid!==uid||typeof row.orgId!=='string')return false;
 const o=orgPath(row.orgId), org=await tx.get(o);
 return org?.ownerUid===uid&&await member(tx,o,uid);
}
const validOperation=({uid,action,key,payload})=>({path:keyOf(uid,action,key),payload:JSON.stringify(payload)});
async function previous(tx,operation){
 const old=await tx.get(operation.path);
 if(old)assert(old.payload===operation.payload,409);
 return old?.result;
}
function workspaceServer({store,verifyIdToken,now=()=>new Date().toISOString()}){
 async function handle({method,url,authorization,body={},headers={}}){
  const bearer=typeof authorization==='string'&&authorization.match(/^Bearer ([^\s]+)$/);
  assert(bearer,401);
  let auth; try{auth=await verifyIdToken(bearer[1]);}catch{throw new ApiError(401);}
  assert(auth?.uid,401);
  const uid=id(auth.uid), [route,query='']=url.split('?');
  const params=new URLSearchParams(query),cursor=params.has('cursor')?id(params.get('cursor')):null;
  const k=headers['Idempotency-Key']??headers['idempotency-key'];
  const chat=route.match(/^\/v1\/organisations\/([^/]+)\/conversations\/([^/]+)\/messages$/);
  if(chat){
   const o=orgPath(chat[1]), c=id(chat[2]);
   if(method==='GET')return store.transaction(async tx=>tx.messages((await thread(tx,o,c,uid))+'/messages',{cursor,limit:30}));
   if(method==='POST'){
    const text=typeof body.text==='string'?body.text.trim():null;
    assert(text!==null&&text.length>0&&text.length<=4000&&!Object.hasOwn(body,'fileId'),400);
    const op=validOperation({uid,action:'send',key:k,payload:{o,c,text}});
    return store.transaction(async tx=>{
     const p=(await thread(tx,o,c,uid))+'/messages';
     const prior=await previous(tx,op); if(prior)return prior;
     const messageId=stableId('m',[uid,k]);
     const message={id:messageId,senderUid:uid,text,createdAt:now()};
     const result={message};
     tx.create(p+'/'+messageId,message); tx.create(op.path,{payload:op.payload,result});
     return result;
    });
   }
  }
  if(method==='GET'&&route==='/v1/me/alerts')return store.transaction(async tx=>{
   const page=await tx.alerts(alertsPath(uid),{cursor,limit:30}),items=[];
   for(const row of page.items)if(await alertAccess(tx,uid,row))items.push({id:row.id,orgId:row.orgId,kind:row.kind,createdAt:row.createdAt,readAt:row.readAt??null});
   return {items,nextCursor:page.nextCursor??null};
  });
  const read=route.match(/^\/v1\/me\/alerts\/([^/]+)\/read$/);
  if(method==='POST'&&read){
   const alertId=id(read[1]),p=alertsPath(uid)+'/'+alertId,op=validOperation({uid,action:'alertRead',key:k,payload:{alertId}});
   return store.transaction(async tx=>{
    const row=await tx.get(p); assert(await alertAccess(tx,uid,row));
    const prior=await previous(tx,op); if(prior)return prior;
    const result={readAt:row.readAt??now()};
    if(!row.readAt)tx.update(p,result);
    tx.create(op.path,{payload:op.payload,result});
    return result;
   });
  }
  throw new ApiError(404);
 }
 // Internal only; never mounted on the client endpoint. Event ID must come from committed source.
 async function createPdgAlert({orgId,eventId,kind}){
  const o=orgPath(orgId); id(eventId); assert(kind==='module-link-request',400);
  return store.transaction(async tx=>{
   const u=(await tx.get(o))?.ownerUid;
   assert(u&&await member(tx,o,u)); id(u);
   const alertId=stableId('a',[orgId,eventId]), p=alertsPath(u)+'/'+alertId;
   const eventPath='workspaceAlertEvents/'+alertId, prior=await tx.get(eventPath);
   if(prior)return {id:alertId,created:false};
   tx.create(p,{id:alertId,orgId,recipientUid:u,kind,createdAt:now(),readAt:null});
   tx.create(eventPath,{recipientUid:u,orgId,kind});
   return {id:alertId,created:true};
  });
 }
 return {handle,createPdgAlert};
}
module.exports={workspaceServer,ApiError};
