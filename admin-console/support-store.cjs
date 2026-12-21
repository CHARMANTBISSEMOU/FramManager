'use strict';

const {createHash}=require('node:crypto');
const collections=Object.freeze({tickets:'frammanagerSupportTickets',grants:'frammanagerAdminGrants',audit:'frammanagerSupportAudit'});
const SAFE_UID=/^[A-Za-z0-9_-]{1,128}$/;
const SAFE_ID=/^[a-f0-9]{32}$/;
const SAFE_REQUEST=/^[A-Za-z0-9_-]{16,128}$/;
const SAFE_AUDIT=/^[a-f0-9]{64}$/;
const STATES=new Set(['open','resolved']);
const CONTEXT_ALL=new Set(['code','operation','route','version']);
function time(value) {
  const v=typeof value?.toMillis==='function'?value.toMillis():value instanceof Date?value.getTime():undefined;
  return Number.isSafeInteger(v)&&v>=0?v:undefined;
}
function supportContext(d) {
  if(!d||typeof d!=='object'||Object.keys(d).length!==4||!Object.keys(d).every(k=>CONTEXT_ALL.has(k))||
    !['guide','parametres'].includes(d.route)||typeof d.version!=='string'||!/^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/.test(d.version)||
    d.operation!=='signalement'||d.code!=='non_classe')return undefined;
  return {route:d.route,version:d.version,operation:d.operation,code:d.code};
}
function smallText(value,min,max){return typeof value==='string'&&value.trim().length>=min&&Array.from(value).length<=max;}
const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,' '):value;
function ticket(snap) {
  const d=snap?.data(), t=time(d?.createdAt), u=time(d?.updatedAt);
  if(!d||!SAFE_ID.test(snap.id)||typeof d.ownerUid!=='string'||!SAFE_UID.test(d.ownerUid)||
    !smallText(clean(d.subject),3,120)||!STATES.has(d.status)||t===undefined)return null;
  return {id:snap.id,subject:clean(d.subject),status:d.status,createdAt:t,...(u===undefined?{}:{updatedAt:u})};
}
function message(snap) {
  const d=snap?.data(), t=time(d?.createdAt);
  if(!d||!SAFE_ID.test(snap.id)||!['user','support'].includes(d.author)||!smallText(clean(d.text),1,2000)||t===undefined)return null;
  return {id:snap.id,author:d.author,text:clean(d.text),createdAt:t};
}
function key(adminUid,requestId) {
  return createHash('sha256').update(JSON.stringify([adminUid,requestId]),'utf8').digest('hex');
}
function bounded(limit){return Number.isInteger(limit)&&limit>0&&limit<=100;}
function grantActive(snap, uid, capability, now) {
  const d=snap?.data();
  return Boolean(d&&d.uid===uid&&d.role==='super-admin'&&d.active===true&&time(d.expiresAt)>now&&
    Array.isArray(d.capabilities)&&d.capabilities.includes(capability));
}
function createSupportStore(db,{clock=Date.now,queueReply}={}) {
  if(typeof db?.collection!=='function'||typeof db?.runTransaction!=='function')throw new TypeError('Support Firestore indisponible.');
  const ticketCollection=db.collection(collections.tickets),auditCollection=db.collection(collections.audit);
  const access=(uid,scope)=>db.collection(collections.grants).doc(uid).get().then(s=>grantActive(s,uid,scope,clock()));
  async function list({adminUid,status,limit=25,cursor}) {
    if(!SAFE_UID.test(adminUid??'')||!bounded(limit)||!['all','open','resolved'].includes(status)||cursor&&!SAFE_ID.test(cursor))throw new Error('Requête de support invalide.');
    if(!await access(adminUid,'tickets'))throw new Error('Accès aux tickets indisponible.');
    let q=ticketCollection.orderBy('createdAt','desc');
    if(status!=='all')q=q.where('status','==',status);
    if(cursor){const snap=await ticketCollection.doc(cursor).get();const current=ticket(snap);if(!current||status!=='all'&&current.status!==status)return {tickets:[],nextCursor:null};q=q.startAfter(snap);}
    const snapshot=await q.limit(limit+1).get(), page=snapshot.docs.slice(0,limit);
    return {tickets:page.map(ticket).filter(Boolean),nextCursor:snapshot.docs.length>limit?page.at(-1).id:null};
  }
  async function detail({adminUid,ticketId}) {
    if(!SAFE_UID.test(adminUid??'')||!SAFE_ID.test(ticketId??'')||!await access(adminUid,'tickets'))return null;
    const ref=ticketCollection.doc(ticketId),snap=await ref.get(), d=ticket(snap);
    if(!d)return null;
    const msgs=await ref.collection('messages').orderBy('createdAt','desc').limit(101).get();
    const context=supportContext(snap.data().context);
    return {...d,...(context?{context}:{}),messages:msgs.docs.slice(0,100).map(message).filter(Boolean).reverse(),messagesTruncated:msgs.docs.length>100};
  }
  async function mutate({adminUid,ticketId,text,requestId,status},action) {
    if(!SAFE_UID.test(adminUid??'')||!SAFE_ID.test(ticketId??'')||!SAFE_REQUEST.test(requestId??'')||
       (action==='reply'?(!smallText(text,1,2000)||text!==clean(text)):!STATES.has(status)))return {kind:'denied'};
    const capability=action==='reply'?'tickets.reply':'tickets.manage';
    const id=key(adminUid,requestId),tr=ticketCollection.doc(ticketId),ar=auditCollection.doc(id);
    const mr=tr.collection('messages').doc(id.slice(0,32));
    return db.runTransaction(async tx=>{
      const now=clock(), when=new Date(now);
      const grant=await tx.get(db.collection(collections.grants).doc(adminUid));
      if(!grantActive(grant,adminUid,capability,now))return {kind:'denied'};
      const ts=await tx.get(tr), existing=ticket(ts);
      if(!existing)return {kind:'not-found'};
      const already=(await tx.get(ar)).data();
      if(already){
        if(already.actorUid!==adminUid||already.ticketId!==ticketId||already.action!==action)return {kind:'conflict'};
        if(action!=='reply')return already.status===status?{kind:'duplicate',ticket:existing}:{kind:'conflict'};
        const previous=message(await tx.get(mr));
        return previous?.text===text?{kind:'duplicate',message:previous}:{kind:'conflict'};
      }
      if(action==='reply'){
        if(existing.status!=='open'||(await tx.get(mr)).exists)return {kind:'conflict'};
        tx.create(mr,{author:'support',text,createdAt:when});
        if(queueReply&&ts.data().ownerUid!==adminUid)
         queueReply(tx,db,{kind:'support-reply',recipientUid:ts.data().ownerUid,ticketId,eventId:mr.id,now});
        tx.update(tr,{updatedAt:when});
      } else {
        tx.update(tr,{status,updatedAt:when});
      }
      tx.create(ar,{actorUid:adminUid,ticketId,action,createdAt:when,...(action==='reply'?{}:{status})});
      return action==='reply'?{kind:'created',message:{id:mr.id,author:'support',text,createdAt:now}}:
        {kind:'updated',ticket:{...existing,status,updatedAt:now}};
    });
  }
  async function listAudit({adminUid,limit=25,cursor}) {
    if(!SAFE_UID.test(adminUid??'')||!bounded(limit)||cursor&&!SAFE_AUDIT.test(cursor)||!await access(adminUid,'audit'))throw new Error('Accès au journal indisponible.');
    let q=auditCollection.orderBy('createdAt','desc');
    if(cursor){const d=await auditCollection.doc(cursor).get();if(!d.exists)return {events:[],nextCursor:null};q=q.startAfter(d);}
    const snapshot=await q.limit(limit+1).get(), page=snapshot.docs.slice(0,limit);
    const events=page.flatMap(s=>{
      const d=s.data(), createdAt=time(d?.createdAt);
      if(createdAt===undefined||typeof d.ticketId!=='string'||!SAFE_ID.test(d.ticketId)||
         !['reply','status'].includes(d.action))return [];
      return [{id:s.id,createdAt,result:'success',action:d.action==='reply'?'ticket.reply':d.status==='open'?'ticket.reopen':'ticket.resolve'}];
    });
    return {events,nextCursor:snapshot.docs.length>limit?page.at(-1).id:null};
  }
  return {list,detail,reply:input=>mutate(input,'reply'),setStatus:input=>mutate(input,'status'),listAudit};
}
module.exports={createSupportStore};
