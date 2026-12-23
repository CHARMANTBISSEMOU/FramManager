'use strict';
const {idOk}=require('./ai-keys.cjs');
const ID=/^[a-f0-9]{32}$/;
const group='aiRelayRequests';
const root='frammanagerAdminAiRelay';
const projection='frammanagerAdminAiRelayProjection/current';
const MS=86400000;
const validUid=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{1,128}$/.test(x);
const allowedGrant=(g,uid,now)=>g?.uid===uid&&g.active===true&&g.role==='super-admin'&&g.expiresAt?.toMillis?.()>now&&['tickets','ai.keys','ai.keys.write'].every(k=>g.capabilities?.includes(k));
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const invalid=()=>Object.assign(Error('Commande invalide.'),{status:400});
async function execute(keys,command,uid){
 if(!exact(command,['operation','params']))throw invalid();
 const p=command.params;
 if(command.operation==='add'&&exact(p,['provider','label','apiKey'])){const out=await keys.add(p,uid);return {keyId:out.key.id};}
 if(!p||!idOk(p.id))throw invalid();
 if(command.operation==='test'&&exact(p,['id']))return {keyId:p.id,models:(await keys.test(p.id,uid)).models.map(x=>x.id)};
 if(command.operation==='model'&&exact(p,['id','model'])){await keys.selectModel(p.id,p.model,uid);return {keyId:p.id};}
 if(command.operation==='activation'&&exact(p,['id','active'])){await keys.activate(p.id,p.active,uid);return {keyId:p.id};}
 if(command.operation==='purpose'&&exact(p,['id','purpose'])){await keys.assignPurpose(p.id,p.purpose,uid);return {keyId:p.id};}
 if(command.operation==='delete'&&exact(p,['id'])){await keys.remove(p.id,uid);return {keyId:p.id};}
 throw invalid();
}
const receiptMessage=status=>({400:'Commande invalide.',403:'Accès retiré.',404:'Clé introuvable.',409:'Test ou modèle requis.',429:'Temporisé.',502:'Fournisseur non confirmé.'}[status]??'Opération non confirmée.');
function createRelayWorker({db,keys,decryptor,now=Date.now,enabled=false}){
 if(!enabled)return null;
 if(!db||!keys||!decryptor)throw Error('Relais non configuré.');
 async function publish(){
  const data=await keys.list();
  await db.doc(projection).set({version:1,keys:data.keys,purposes:data.purposes??{},updatedAt:new Date(now())});
 }
 async function run(){
  const page=await db.collectionGroup(group).orderBy('requestedAt','asc').limit(10).get();
  let processed=0;
  for(const item of page.docs){
   const m=new RegExp('^'+root+'/([-_A-Za-z0-9]{1,128})/'+group+'/([a-f0-9]{32})$').exec(item.ref.path);
   if(!m||!validUid(m[1])||!ID.test(m[2]))continue;
   const [,uid,id]=m,receipt=db.doc(root+'/'+uid+'/receipts/'+id),grant=db.doc('frammanagerAdminGrants/'+uid);
   const claim=await db.runTransaction(async tx=>{
    const ticket=(await tx.get(item.ref)).data(),old=(await tx.get(receipt)).data(),g=(await tx.get(grant)).data();
    if(!ticket)return null;
    const at=ticket.requestedAt?.toMillis?.();
    if(old&&old.status!=='pending'){tx.delete(item.ref);return null;}
    const writeReceipt=value=>old?tx.set(receipt,value):tx.create(receipt,value);
    if(!allowedGrant(g,uid,now())||!Number.isFinite(at)||at>now()||now()-at>MS||ticket.kid!==decryptor.kid){
     writeReceipt({status:'refuse',message:'Accès retiré, commande expirée ou clé de relais changée.',requestedAt:ticket.requestedAt??new Date(now())});tx.delete(item.ref);return null;
    }
    // Claim before performing any external call. If a worker dies after claiming,
    // the receipt remains explicitly unconfirmed; never repeat blindly.
    writeReceipt({status:'en-cours',requestedAt:ticket.requestedAt});tx.delete(item.ref);
    return ticket;
   });
   if(!claim)continue;
   try{
    const result=await execute(keys,decryptor.open(claim,uid,id),uid);
    await receipt.update({status:'termine',...result,completedAt:new Date(now())});
   }catch(e){await receipt.update({status:'echec',message:receiptMessage(e?.status),completedAt:new Date(now())});}
   processed++;
  }
  await publish();return {processed};
 }
 return {run};
}
module.exports={createRelayWorker,execute,root,group,projection};
