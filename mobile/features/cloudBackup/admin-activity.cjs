'use strict';
const dayKey=(n=Date.now())=>{const d=new Date(n);return [d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate()].join('-');};
const sf=stringValue=>({stringValue}),iv=n=>({integerValue:String(n)});
const clamp=n=>Math.max(0,Math.min(10000,Number.isSafeInteger(n)?n:0));
function counters(state){
 const owned=(state?.organisations??[]).filter(o=>o.owner===state.session);
 const farms=owned.flatMap(o=>o.farms??[]),bands=farms.flatMap(f=>f.bands??[]);
 return {name:String(state?.localProfile?.name??'').trim().slice(0,70),companies:clamp(owned.length),farms:clamp(farms.length),bands:clamp(bands.length),activeBands:clamp(bands.filter(b=>!b.archived).length)};
}
function createActivityReporting({auth,projectId,fetchImpl=globalThis.fetch,now=Date.now}){
 const doc='projects/'+projectId+'/databases/(default)/documents',root='https://firestore.googleapis.com/v1/'+doc;
 let epoch=0,current=null,enabled=false,pending=null,last=null,loaded=false;
 const watchers=new Set(),notify=()=>{for(const f of watchers)try{f();}catch{}};
 const who=()=>{const u=auth.getCurrentUser();return u?.emailVerified?{uid:u.uid,email:u.email,generation:auth.getSessionVersion()}:null;};
 const matches=(e,u)=>e===epoch&&current?.uid===u.uid&&who()?.generation===u.generation;
 async function request(path,body,u,e,missing=false){
  if(!matches(e,u))throw Error('Compte modifié.');
  const token=await auth.getIdToken();if(!matches(e,u))throw Error('Compte modifié.');
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
  try{const r=await fetchImpl(root+path,{method:body?'POST':'GET',signal:ctl.signal,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(!matches(e,u))throw Error('Compte modifié.');
   if(missing&&r.status===404)return null;
   if(!r.ok)throw Error('Indicateurs de supervision non confirmés.');
   return r.json();
  }finally{clearTimeout(timer);}
 }
 const path=u=>'/frammanagerActivityProfiles/'+u.uid;
 function refresh(){
  const u=who();if(u?.uid===current?.uid&&u?.generation===current?.generation)return;
  current=u;const e=++epoch;enabled=false;loaded=false;last=null;notify();
  if(u)void request(path(u),null,u,e,true).then(r=>{if(matches(e,u)){enabled=r?.fields?.enabled?.booleanValue===true;loaded=true;notify();}}).catch(()=>{if(matches(e,u)){loaded=true;notify();}});
 }
 const snapshot=()=>{refresh();return {enabled,loaded};};
 const subscribe=f=>{watchers.add(f);return ()=>watchers.delete(f);};
 function values(state,u,on){
  const c=on?counters(state):{name:'',companies:0,farms:0,bands:0,activeBands:0};
  return {enabled:{booleanValue:on},name:sf(c.name),email:sf(on?u.email:''),companies:iv(c.companies),farms:iv(c.farms),bands:iv(c.bands),activeBands:iv(c.activeBands)};
 }
 const write=(name,fields,time)=>({update:{name:doc+name,fields},updateTransforms:[{fieldPath:time,setToServerValue:'REQUEST_TIME'}]});
 async function setEnabled(on,state){
  refresh();if(!current)throw Error('Compte Firebase non confirmé.');
  const u=current,e=++epoch;enabled=false;last=null;notify();
  if(pending)await pending;
  await request(':commit',{writes:[write(path(u),values(state,u,on),'observedAt')]},u,e);
  if(!matches(e,u))throw Error('Compte modifié.');
  const proof=await request(path(u),null,u,e);
  if(proof?.fields?.enabled?.booleanValue!==on)throw Error('Accord non confirmé.');
  enabled=on;loaded=true;notify();if(on)await ping(state);
 }
 async function ping(state){
  refresh();if(!current||!enabled||pending)return false;
  const u=current,e=epoch,c=counters(state),key=dayKey(now()),hash=JSON.stringify([key,c]);
  if(last===hash)return false;
  const daily=path(u)+'/days/'+key;
  pending=(async()=>{try{
   const old=await request(daily,null,u,e,true);
   const fields=values(state,u,true);delete fields.enabled;
   const writes=[{...write(path(u),fields,'observedAt'),updateMask:{fieldPaths:Object.keys(fields)},currentDocument:{exists:true}}];
   if(!old)writes.push({...write(daily,{},'observedAt'),currentDocument:{exists:false}});
   await request(':commit',{writes},u,e);
   if(matches(e,u)&&enabled)last=hash;return true;
  }catch{return false;}finally{pending=null;}})();
  return pending;
 }
 return {refresh,snapshot,subscribe,setEnabled,ping};
}
module.exports={createActivityReporting,counters,dayKey};
