'use strict';
const {createHash}=require('node:crypto');
const uidOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const ticketOk=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const day=86400000;
const hash=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
const queue='frammanagerSupportPushQueue';
function queueSupportAlert(tx,db,{kind,recipientUid,ticketId,eventId,now}){
 if(!uidOk(recipientUid)||!ticketOk(ticketId)||!uidOk(eventId)||!['support-new','support-reply'].includes(kind)||!Number.isSafeInteger(now))throw Error('Événement de support invalide.');
 const alertId=hash([kind,recipientUid,ticketId,eventId]);
 tx.create(db.doc('users/'+recipientUid+'/alerts/'+alertId),{recipientUid,kind,ticketId});
 tx.create(db.doc('workspaceAlertEvents/'+alertId),{recipientUid});
 tx.create(db.collection(queue).doc(alertId),{createdAt:new Date(now)});
 return alertId;
}
function createSupportPushWorker({db,notifications,receiptService,documentId,adminUid,notBefore,clock=Date.now}){
 if(!uidOk(adminUid)||!Number.isSafeInteger(notBefore)||notBefore<1||!documentId)throw Error('Surveillance push non configurée.');
 const checkpoint=db.collection('frammanagerSupportPushControl').doc('cursor');
 const tickets=db.collection('frammanagerSupportTickets');
 const permission=db.collection('frammanagerAdminGrants').doc(adminUid);
 const active=(d,now)=>d?.uid===adminUid&&d.role==='super-admin'&&d.active===true&&d.expiresAt?.toMillis?.()>now&&d.capabilities?.includes('tickets');
 function validTicket(snap){const d=snap.data();const createdAt=d?.createdAt?.toMillis?.();return d&&ticketOk(snap.id)&&uidOk(d.ownerUid)&&Number.isSafeInteger(createdAt)?{id:snap.id,ownerUid:d.ownerUid,createdAt}:null;}
 async function discover(){
  const now=clock(), currentGrant=(await permission.get()).data();
  if(!active(currentGrant,now))return 0;
  const current=(await checkpoint.get()).data();
  let q=tickets.where('createdAt','>=',new Date(Math.max(now-day,notBefore))).orderBy('createdAt').orderBy(documentId);
  if(current&&current.adminUid===adminUid&&current.createdAt>=Math.max(now-day,notBefore)&&ticketOk(current.ticketId))
   q=q.startAfter(new Date(current.createdAt),current.ticketId);
  const page=await q.limit(30).get();
  let count=0;
  for(const snapshot of page.docs){
   const row=validTicket(snapshot);if(!row)continue;
   count+=await db.runTransaction(async tx=>{
    const grant=(await tx.get(permission)).data(), from=(await tx.get(checkpoint)).data();
    const present=validTicket(await tx.get(snapshot.ref));
    if(!active(grant,clock())||!present||present.createdAt!==row.createdAt||present.createdAt<notBefore)return 0;
    if(from?.adminUid&&from.adminUid!==adminUid)throw Error('Changement d’opérateur : curseur à réinitialiser hors application.');
    if(from&&(from.createdAt>row.createdAt||from.createdAt===row.createdAt&&from.ticketId>=row.id))return 0;
    if(row.ownerUid!==adminUid)queueSupportAlert(tx,db,{kind:'support-new',recipientUid:adminUid,ticketId:row.id,eventId:row.id,now:clock()});
    tx.set(checkpoint,{adminUid,createdAt:row.createdAt,ticketId:row.id});
    return Number(row.ownerUid!==adminUid);
   });
  }
  return count;
 }
 async function poll(){
  const created=await discover();
  const page=await db.collection(queue).orderBy('createdAt').limit(30).get();
  const result={queuedNew:created,accepted:0,skipped:0,unconfirmed:0,expired:0};
  for(const row of page.docs){
   const createdAt=row.data().createdAt?.toMillis?.();
   if(!uidOk(row.id)||!Number.isSafeInteger(createdAt)||clock()-createdAt>day){
    await row.ref.delete();result.expired++;continue;
   }
   // The existing notification server claims atomically per event and device.
   // A provider timeout is not retried by rotating credentials or devices.
   const sent=await notifications.dispatchAlert(row.id);
   for(const key of ['accepted','skipped','unconfirmed'])result[key]+=sent[key]??0;
   await row.ref.delete();
  }
  if(receiptService)result.receipts=await receiptService.poll();
  return result;
 }
 return {poll};
}
module.exports={queueSupportAlert,createSupportPushWorker};
