'use strict';
const {createHash}=require('node:crypto');
const hash=(parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const idOk=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x);
const need=(condition,status=404)=>{if(!condition)throw Object.assign(Error('Demande de liaison indisponible.'),{status});};
const id=x=>{need(idOk(x),400);return x;};
const orgPath=x=>'organisations/'+id(x);
const requestPath=(o,r)=>orgPath(o)+'/moduleLinkRequests/'+id(r);
const queue='workspaceModuleLinkPushQueue';
const member=(tx,o,u)=>tx.get(orgPath(o)+'/members/'+u);
const active=m=>m?.active===true;
function shape(x,keys){need(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k)),400);}
function input(body){
 shape(body,['kind','source','target']);
 need(['feed','vet'].includes(body.kind),400);
 const kind=body.kind;
 shape(body.source,kind==='feed'?['storeId']:['orgId','farmId']);
 const source=kind==='feed'?{storeId:id(body.source.storeId)}:{orgId:id(body.source.orgId),farmId:id(body.source.farmId)};
 shape(body.target,['orgId','farmId']);
 const target={orgId:id(body.target.orgId),farmId:body.target.farmId==null?null:id(body.target.farmId)};
 return {kind,source,target};
}
async function sourceAllowed(tx,uid,kind,source){
 if(kind==='feed'){
  const store=await tx.get('feedStores/'+source.storeId);
  return store?.ownerUid===uid&&store.active===true;
 }
 const o=await tx.get(orgPath(source.orgId)), m=await member(tx,source.orgId,uid);
 if(!o||o.active!==true||o.stockModules?.vet!==true||!active(m))return false;
 const base=orgPath(source.orgId)+'/farms/'+source.farmId;
 return (await tx.get(base))?.active===true&&
  (await tx.get(base+'/access/'+uid))?.active===true&&
  (o.ownerUid===uid||m.capabilities?.includes('farm.inventory.manage'));
}
async function recipientFor(tx,uid,{kind,source,target}){
 const o=await tx.get(orgPath(target.orgId));
 need(o?.active===true&&idOk(o.ownerUid));
 const mine=await member(tx,target.orgId,uid);
 const pub=await tx.get('publicOrganisations/'+target.orgId);
 need(active(mine)||(!target.farmId&&pub?.published===true));
 if(target.farmId){
  const p=orgPath(target.orgId)+'/farms/'+target.farmId;
  need((await tx.get(p))?.active===true&&(await tx.get(p+'/access/'+uid))?.active===true);
 }
 if(kind==='vet')need(o.stockModules?.vet===true&&!(source.orgId===target.orgId&&source.farmId===target.farmId));
 need(active(await member(tx,target.orgId,o.ownerUid)));
 return o.ownerUid;
}
function moduleLinkServer({store,now=Date.now}){
 async function create(uid,body,key){
  const data=input(body);id(key);
  const targetOrg=data.target.orgId, op='workspaceOperations/'+uid+'/keys/moduleLink_'+key;
  const index='workspaceModuleLinkKeys/'+hash([data.kind,data.source,data.target]);
  const requestId='l_'+hash([uid,key]), path=requestPath(targetOrg,requestId), alertId='a_'+hash([targetOrg,requestId]);
  return store.transaction(async tx=>{
   need(await sourceAllowed(tx,uid,data.kind,data.source));
   const recipientUid=await recipientFor(tx,uid,data);
   const previous=await tx.get(op);
   if(previous){need(previous.payload===JSON.stringify(data),409);return previous.result;}
   const occupied=await tx.get(index);need(!occupied||!['pending','accepted'].includes(occupied.status),409);
   const p=await tx.get(path);need(!p,409);
   const at=now(), row={id:requestId,...data,senderUid:uid,recipientUid,status:'pending',createdAt:new Date(at).toISOString(),index,alertId};
   const result={requestId,status:'pending'};
   tx.create(path,row);tx.set(index,{requestId,status:'pending'});
   tx.create('users/'+recipientUid+'/alerts/'+alertId,{id:alertId,orgId:targetOrg,recipientUid,requestId,kind:'module-link-request',createdAt:row.createdAt,readAt:null});
   tx.create('workspaceAlertEvents/'+alertId,{recipientUid,orgId:targetOrg,requestId,kind:'module-link-request'});
   tx.create(queue+'/'+alertId,{orgId:targetOrg,requestId,recipientUid,createdAt:at});
   tx.create(op,{payload:JSON.stringify(data),result});
   return result;
  });
 }
 async function read(uid,o,r){
  return store.transaction(async tx=>{
   const row=await tx.get(requestPath(o,r));need(row);
   const org=await tx.get(orgPath(o)), m=await member(tx,o,uid);
   const from=row.senderUid===uid&&await sourceAllowed(tx,uid,row.kind,row.source);
   const to=row.recipientUid===uid&&org?.active===true&&org.ownerUid===uid&&active(m);
   need(from||to);const {index,alertId,senderUid,recipientUid,resolvedBy,...safe}=row;return safe;
  });
 }
 async function decide(uid,o,r,status,key){
  id(key);need(['accepted','refused','cancelled'].includes(status),400);
  const op='workspaceOperations/'+uid+'/keys/moduleDecision_'+key;
  return store.transaction(async tx=>{
   const path=requestPath(o,r), row=await tx.get(path);need(row);
   const org=await tx.get(orgPath(o));
   if(status==='cancelled')need(row.senderUid===uid&&await sourceAllowed(tx,uid,row.kind,row.source));
   else need(row.recipientUid===uid&&org?.active===true&&org.ownerUid===uid&&active(await member(tx,o,uid)));
   const prior=await tx.get(op),payload=JSON.stringify([o,r,status]);
   if(prior){need(prior.payload===payload,409);return prior.result;}
   need(row.status==='pending',409);
   const index=await tx.get(row.index);need(index?.requestId===r&&index.status==='pending',409);
   if(status==='accepted'){need(await sourceAllowed(tx,row.senderUid,row.kind,row.source));need(await recipientFor(tx,row.senderUid,row)===uid);}
   const result={requestId:r,status};
   tx.update(path,{status,resolvedAt:new Date(now()).toISOString(),resolvedBy:uid});
   tx.set(row.index,{requestId:r,status});
   tx.create(op,{payload,result});
   return result;
  });
 }
 async function handle({uid,method,route,body,key}){
  id(uid);
  if(method==='POST'&&route==='/v1/module-link-requests')return create(uid,body,key);
  const match=/^\/v1\/organisations\/([\w-]{1,128})\/module-link-requests\/([\w-]{1,128})(?:\/(accepted|refused|cancelled))?$/.exec(route);
  need(match);
  if(method==='GET'&&!match[3])return read(uid,match[1],match[2]);
  if(method==='POST'&&match[3]){shape(body,[]);return decide(uid,match[1],match[2],match[3],key);}
  need(false);
 }
 return {handle};
}
function firestoreWorkspaceStore(db){
 return {transaction:work=>db.runTransaction(tx=>work({
  get:async p=>(await tx.get(db.doc(p))).data(),
  create:(p,v)=>tx.create(db.doc(p),v),update:(p,v)=>tx.update(db.doc(p),v),set:(p,v)=>tx.set(db.doc(p),v),
 }))};
}
module.exports={moduleLinkServer,requestPath,queue,firestoreWorkspaceStore};
