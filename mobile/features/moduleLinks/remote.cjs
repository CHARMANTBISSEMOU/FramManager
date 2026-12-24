'use strict';
const okId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const statuses=['pending','accepted','refused','cancelled'];
const directions=['incoming','outgoing','both'];
const id=value=>{if(!okId(value))throw Error('Identifiant de liaison invalide.');return value;};
const unavailable='Les liaisons en ligne sont indisponibles. Aucune demande n’a été confirmée.';
function target(value){
 if(!value||!okId(value.orgId)||value.farmId!=null&&!okId(value.farmId))throw Error('Destination invalide.');
 return {orgId:value.orgId,...(value.farmId?{farmId:value.farmId}:{})};
}
function linkSource(kind,value){
 if(kind==='feed')return {storeId:id(value?.storeId)};
 if(kind==='vet')return {orgId:id(value?.orgId),farmId:id(value?.farmId)};
 throw Error('Type de liaison invalide.');
}
function createRemoteLinks({origin,auth,fetchImpl=globalThis.fetch}){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error(unavailable);
 const identity=()=>{
  const user=auth?.getCurrentUser();
  return user?.emailVerified===true&&okId(user.uid)?{uid:user.uid,version:auth.getSessionVersion()}:null;
 };
 const same=x=>{const now=identity();return !!now&&now.uid===x.uid&&now.version===x.version;};
 async function call(method,route,body,operationId){
  const current=identity();if(!current)throw Error('Connectez-vous avec une adresse Firebase confirmée.');
  const token=await auth.getIdToken({force:method==='POST'});
  if(!token||!same(current))throw Error('Le compte Firebase a changé.');
  let response,result;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   response=await fetchImpl(url.origin+route,{method,redirect:'error',signal:controller.signal,
    headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json','Idempotency-Key':id(operationId)}:{})},
    ...(method==='POST'?{body:JSON.stringify(body)}:{})});
   result=await response.json();
  }catch{throw Error(unavailable);}finally{clearTimeout(timer);}
  if(!same(current))throw Error('Le compte Firebase a changé.');
  if(!response.ok)throw Error(response.status===409?'Une demande existe déjà ou son état a changé. Actualisez la liste.':response.status===404||response.status===403?'Source, destination ou demande non autorisée sur le serveur.':unavailable);
  return result;
 }
 const base='/v1/module-link-requests';
 const detail=(org,r)=>'/v1/organisations/'+id(org)+'/module-link-requests/'+id(r);
 const receipt=(result,r=null,status=null)=>{
  if(!okId(result?.requestId)||r&&result.requestId!==r||!statuses.includes(result.status)||status&&result.status!==status)throw Error(unavailable);
  return {requestId:result.requestId,status:result.status};
 };
 const safeName=(n,f)=>typeof n==='string'&&n.trim()?n.trim().slice(0,100):f;
 return {
  identity,
  async list(){
   const x=await call('GET',base);
   if(!Array.isArray(x?.requests)||x.requests.length>40)throw Error(unavailable);
   return x.requests.map(r=>{
    if(!okId(r?.id)||!statuses.includes(r.status)||!directions.includes(r.direction))throw Error(unavailable);
    return {id:r.id,kind:r.kind,source:linkSource(r.kind,r.source),target:target(r.target),status:r.status,direction:r.direction,
     sourceLabel:safeName(r.sourceLabel,r.kind==='feed'?'Magasin':'Pharmacie'),targetLabel:safeName(r.targetLabel,r.target.orgId),createdAt:typeof r.createdAt==='string'?r.createdAt.slice(0,30):'',resolvedAt:typeof r.resolvedAt==='string'?r.resolvedAt.slice(0,30):null};
   });
  },
  async destinations(){
   const x=await call('GET',base+'/destinations');
   if(!Array.isArray(x?.organisations)||x.organisations.length>60)throw Error(unavailable);
   return x.organisations.map(o=>({id:id(o.id),name:safeName(o.name,o.id),member:o.member===true,vetEnabled:o.vetEnabled===true}));
  },
  async farms(org){
   const x=await call('GET',detail(org,'destinations'));
   if(!Array.isArray(x?.farms)||x.farms.length>30)throw Error(unavailable);
   return x.farms.map(f=>({id:id(f.id),name:safeName(f.name,f.id)}));
  },
  async create({kind,source,target:destination},key){
   return receipt(await call('POST',base,{kind,source:linkSource(kind,source),target:target(destination)},key),null,'pending');
  },
  async decide(org,r,status,key){
   if(!['accepted','refused','cancelled'].includes(status))throw Error('Décision invalide.');
   return receipt(await call('POST',detail(org,r)+'/'+status,{},key),r,status);
  }
 };
}
module.exports={createRemoteLinks};
