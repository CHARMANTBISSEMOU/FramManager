'use strict';
const {safeKey}=require('./ai-providers.cjs');
const ID=/^[a-f0-9]{32}$/;
const PUBLIC_ERROR=()=>new Error('Coffre serveur indisponible.');
function createSecretVault({projectId,getAccessToken,fetchImpl=globalThis.fetch}={}){
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??'')||typeof getAccessToken!=='function')throw PUBLIC_ERROR();
 const root='https://secretmanager.googleapis.com/v1/projects/'+projectId+'/secrets';
 function path(id){if(typeof id!=='string'||!ID.test(id))throw PUBLIC_ERROR();return '/frammanager-ai-'+id;}
 async function request(method,url,body,{missing=false}={}){
  try{
   const supplied=await getAccessToken();
   const token=typeof supplied==='string'?supplied:supplied?.access_token;
   if(typeof token!=='string'||!token||/[\s]/.test(token))throw PUBLIC_ERROR();
   const r=await fetchImpl(url,{method,redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(missing&&r.status===404){void r.body?.cancel().catch(()=>{});return null;}
   if(!r.ok){void r.body?.cancel().catch(()=>{});throw PUBLIC_ERROR();}
   if(method==='GET'){
    if(Number(r.headers.get('content-length'))>12000)throw PUBLIC_ERROR();
    const data=await r.text();if(data.length>12000)throw PUBLIC_ERROR();
    return JSON.parse(data);
   }
   void r.body?.cancel().catch(()=>{});
   return true;
  }catch{throw PUBLIC_ERROR();}
 }
 return {
  async put(id,key){
   if(!safeKey(key))throw PUBLIC_ERROR();
   const suffix=path(id);
   await request('POST',root+'?'+new URLSearchParams({secretId:suffix.slice(1)}),{replication:{automatic:{}}});
   try{
    await request('POST',root+suffix+':addVersion',{payload:{data:Buffer.from(key,'utf8').toString('base64')}});
   }catch{await request('DELETE',root+suffix,undefined,{missing:true}).catch(()=>{});throw PUBLIC_ERROR();}
  },
  async read(id){
   const r=await request('GET',root+path(id)+'/versions/latest:access');
   const data=r?.payload?.data;
   if(typeof data!=='string'||data.length>1400||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw PUBLIC_ERROR();
   const key=Buffer.from(data,'base64').toString('utf8');
   if(!safeKey(key))throw PUBLIC_ERROR();
   return key;
  },
  remove:id=>request('DELETE',root+path(id),undefined,{missing:true}),
 };
}
module.exports={createSecretVault};
