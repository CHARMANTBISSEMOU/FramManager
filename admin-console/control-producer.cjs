'use strict';
const {createHash}=require('node:crypto');
const {listProjection,usageProjection}=require('./control-pilot.cjs');
const day=86400000, demoProjects=new Set(['demo-frammanager','demo-frammanager-native-admin']);
const allowedProject=(id,approved)=>demoProjects.has(id)||(typeof id==='string'&&/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)&&typeof approved==='string'&&id===approved);
const safeId=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x);
const scopeMap={directory:'control.directory',bands:'control.bands',usage:'control.usage'};
const collection='frammanagerAdminControlSources',projection='frammanagerAdminControlProjections';
const maxAge=day,max=500;
const saneInt=x=>Number.isSafeInteger(x)&&x>=0;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const unknown=()=>({certified:false});
function config(env){
 if(env?.FRAM_CONTROL_PRODUCER!=='on')return null;
 const projectId=env.FRAM_ADMIN_FIREBASE_PROJECT_ID,uid=env.FRAM_CONTROL_PRODUCER_OPERATOR_UID;
 const approvedProjectId=env.FRAM_CONTROL_APPROVED_PROJECT_ID;
 if(!allowedProject(projectId,approvedProjectId)||!safeId(uid))throw Error('Projet ou habilitation opérateur indisponible.');
 return {projectId,uid,publish:env.FRAM_CONTROL_PROJECTION_PUBLISH==='on',...(!demoProjects.has(projectId)?{approvedProjectId}:{})};
}
function scopeOK(grant,uid,scope,now){
 const expires=grant?.expiresAt?.toMillis?.();
 return grant?.uid===uid&&grant.role==='super-admin'&&grant.active===true&&saneInt(expires)&&expires>now&&Array.isArray(grant.capabilities)&&grant.capabilities.includes(scope);
}
function profile(u){
 if(!safeId(u?.uid)||typeof u.disabled!=='boolean')throw Error('Annuaire non certifiable.');
 const candidate=typeof u.displayName==='string'?u.displayName.trim():'';
 const name=candidate&&candidate.length<=160&&!/[\u0000-\u001f\u007f]/.test(candidate)?candidate:'Compte sans nom de profil valide';
 // enabled/disabled is account state, never connected/online. Omit last sign-in, email, providers and claims.
 return {id:u.uid,name,status:u.disabled?'disabled':'active'};
}
async function scan(auth){
 const users=[],ids=new Set(),tokens=new Set();
 let cursor;
 do{
  const page=await auth.listUsers(100,cursor);
  if(!Array.isArray(page?.users)||page.users.length>100)throw Error('Annuaire non certifiable.');
  for(const u of page.users){const p=profile(u);if(ids.has(p.id)||users.length>=max)throw Error('Annuaire incomplet : seuil de 500 ou doublon.');ids.add(p.id);users.push(p);}
  cursor=page.pageToken;
  if(cursor!==undefined){if(typeof cursor!=='string'||!cursor||tokens.has(cursor)||!page.users.length||users.length>=max)throw Error('Annuaire non certifiable.');tokens.add(cursor);}
 }while(cursor!==undefined);
 return users.sort((a,b)=>a.id.localeCompare(b.id));
}
async function stableDirectory(auth){
 const first=await scan(auth),second=await scan(auth);
 if(digest(first)!==digest(second))throw Error('Annuaire modifié pendant la lecture.');
 return second;
}
const fresh=(d,now)=>d?.certified===true&&saneInt(d.asOf)&&d.asOf<=now&&d.asOf>=now-maxAge;
function workspaceList(source,key,now){
 if(!fresh(source,now))return null;
 const list=listProjection(source,key);
 return list.available?{asOf:list.asOf,items:list.items}:null;
}
function usageSource(source,now){
 if(!fresh(source,now))return unknown();
 const {from,to}=source;
 if(!saneInt(from)||!saneInt(to)||from>=to||from%day!==0||to%day!==0||to>Math.floor(now/day)*day||to-from>366*day)return unknown();
 const checked=usageProjection(source,{from,to,step:'day'});
 if(!checked.available||checked.buckets.length!==(to-from)/day)return unknown();
 // Do not carry through arbitrary log fields from the trusted source.
 const days=source.days.filter(x=>x.day>=from&&x.day<to).map(({day,eligible,active})=>({day,eligible,active}));
 return {certified:true,asOf:source.asOf,from,to,days};
}
async function produce({auth,store,settings,now=Date.now}){
 if(!settings)return null;
 const {projectId,uid,publish,approvedProjectId}=settings;
 if(!allowedProject(projectId,approvedProjectId)||!safeId(uid))throw Error('Projet non autorisé.');
 const operator=await auth.getUser(uid);
 if(operator.uid!==uid||operator.disabled!==false||operator.emailVerified!==true||operator.customClaims?.frammanagerGlobalAdmin!==true)throw Error('Opérateur non habilité.');
 const grant=await store.grant(uid),at=now(), permitted=Object.keys(scopeMap).filter(k=>scopeOK(grant,uid,scopeMap[k],at));
 if(!permitted.length)throw Error('Aucune projection autorisée.');
 const result={};
 for(const key of permitted){
  if(key==='directory'){
   let users=null;try{users=await stableDirectory(auth);}catch{}
   let orgs=null;try{orgs=workspaceList(await store.source('organisations'),'organisations',now());}catch{}
   const observedAt=now();
   // If Auth is unavailable, keep orgs independently available or both unknown.
   result.directory=users!==null||orgs?{certified:true,asOf:orgs?Math.min(observedAt,orgs.asOf):observedAt,...(users!==null?{users}:{}),...(orgs?{organisations:orgs.items}:{})}:unknown();
  }else if(key==='bands'){
   let rows=null;try{rows=workspaceList(await store.source('bands'),'bands',now());}catch{}
   result.bands=rows?{certified:true,asOf:rows.asOf,bands:rows.items}:unknown();
  }else{
   try{result.usage=usageSource(await store.source('usage'),now());}catch{result.usage=unknown();}
  }
 }
 if(publish){
  const current=await auth.getUser(uid);
  if(current.uid!==uid||current.disabled!==false||current.emailVerified!==true||current.customClaims?.frammanagerGlobalAdmin!==true)throw Error('Opérateur révoqué.');
  await store.publish(uid,result,now());
 }
 return result;
}
function firestoreStore(db){
 return {
  grant:async uid=>(await db.collection('frammanagerAdminGrants').doc(uid).get()).data(),
  source:async key=>{
   if(!['organisations','bands','usage'].includes(key))throw Error('Source non autorisée.');
   return (await db.collection(collection).doc(key).get()).data();
  },
  publish:(uid,results,at)=>db.runTransaction(async tx=>{
   const grant=(await tx.get(db.collection('frammanagerAdminGrants').doc(uid))).data();
   if(!Object.keys(results).every(k=>scopeMap[k]&&scopeOK(grant,uid,scopeMap[k],at)))throw Error('Accès révoqué.');
   for(const [k,value] of Object.entries(results))tx.set(db.collection(projection).doc(k),value);
  })
 };
}
module.exports={config,produce,firestoreStore,stableDirectory,usageSource,scopeOK};
