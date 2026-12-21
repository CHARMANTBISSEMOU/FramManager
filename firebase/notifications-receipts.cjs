'use strict';
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(v);
const DELAY=15*60*1000,MAX_AGE=24*60*60*1000;
function createReceiptService({db,fetchReceipts,revokeToken,now=Date.now}){
 async function record(ticket,{uid,installationId,token}){
  if(!id(ticket)||!id(uid)||!id(installationId)||typeof token!=='string'||token.length>200)throw Error('Ticket invalide.');
  await db.doc('pushTickets/'+ticket).set({uid,installationId,token,submittedAt:now(),checkAfter:now()+DELAY},{merge:false});
 }
 async function poll(){
  const t=now(),set=await db.collection('pushTickets').where('checkAfter','<=',t).orderBy('checkAfter').limit(100).get();
  const open=set.docs.filter(d=>id(d.id)&&d.data().submittedAt>=t-MAX_AGE);
  const response=open.length?await fetchReceipts(open.map(d=>d.id)):{};
  let invalid=0,delivered=0,expired=0;
  for(const d of set.docs){
   const x=d.data(),receipt=response[d.id];
   if(!id(d.id)||typeof x.submittedAt!=='number'||x.submittedAt<t-MAX_AGE){await d.ref.delete();expired++;continue;}
   if(receipt?.status==='ok'){await d.ref.delete();delivered++;continue;}
   if(receipt?.status==='error'){
    if(receipt.details?.error==='DeviceNotRegistered'&&id(x.uid)&&id(x.installationId)&&typeof x.token==='string') {
     // Revocation compares the expected token, to avoid removing a newer registration.
     await revokeToken(x.uid,x.installationId,x.token);invalid++;
    }
    await d.ref.delete();continue;
   }
   await d.ref.update({checkAfter:t+DELAY});
  }
  return {delivered,invalid,expired};
 }
 return {record,poll};
}
function expoReceiptTransport({fetchImpl=fetch,accessToken}){
 if(!accessToken)throw Error('Accès Expo serveur non configuré.');
 return async ids=>{
  const r=await fetchImpl('https://exp.host/--/api/v2/push/getReceipts',{method:'POST',
   headers:{Authorization:'Bearer '+accessToken,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({ids})});
  if(!r.ok)throw Error('Reçus Expo indisponibles.');
  const data=(await r.json()).data;
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Réponse de reçus invalide.');
  return data;
 };
}
module.exports={createReceiptService,expoReceiptTransport,DELAY,MAX_AGE};
