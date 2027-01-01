'use strict';
// The shared workspace is a private per-Firebase-UID cache, never an
// authentication credential. Firebase remains authoritative for every upload.
const {validateGrant,hasRight}=require('./grant.cjs');
const {normalize,rightFor,equivalentPayload}=require('./records.cjs');
const {normalizeMovement}=require('./stock-command.cjs');
const {normalizeTariffRequest}=require('./tariffs.cjs');
const {collectPages}=require('../publicDirectory/alerts.cjs');
const periods=require('./period.cjs');
const keyPart=x=>encodeURIComponent(String(x??''));
const validUid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const transient=e=>!e?.status||e.status===408||e.status===429||e.status>=500;
const sameScope=(a,b)=>a.orgId===b.orgId&&a.farmId===b.farmId&&a.bandId===b.bandId;
const failure=message=>Object.assign(Error(message),{status:403});
// History is a background convenience, not the upload permission check. A
// screen explicitly opened online always fetches current data.
const HISTORY_WARM_MS=15*60*1000, HISTORY_BACKOFF_MS=5*60*1000;

function createOfflineWorkspace({storage,auth,join,records,namespace='v1',now=Date.now}){
 const prefix='frammanager.member.offline.'+namespace+'.';
 const root=uid=>prefix+keyPart(uid)+'.';
 const current=()=>auth.getOfflineUid?.()??(auth.getCurrentUser()?.emailVerified?auth.getCurrentUser().uid:null);
 const check=uid=>{if(!validUid(uid)||current()!==uid)throw failure('Compte local indisponible.');};
 const online=uid=>auth.getCurrentUser()?.uid===uid&&auth.getCurrentUser()?.emailVerified===true;
 const read=async(key,fallback)=>{const raw=await storage.getItem(key);return raw==null?fallback:JSON.parse(raw);};
 const write=(key,value)=>storage.setItem(key,JSON.stringify(value));
 const mkey=uid=>root(uid)+'memberships';
 let serial=Promise.resolve(),refreshing=new Map(),flushing=new Map(),priming=new Map(),primedAt=new Map(),reconnectEpoch=new Map(),offlineSeen=new Set(),primeSignature=new Map();
 const lifetime=String(now())+"-"+Math.random().toString(36).slice(2);let reconnectSequence=0;
 const exclusive=fn=>{const task=serial.catch(()=>{}).then(fn);serial=task.catch(()=>{});return task;};
 function validateRow(row,uid){if(!row||row.requesterUid!==uid||!row.orgId)throw failure('Adhésion locale invalide.');if(row.status==='accepted')validateGrant(row.grant);return row;}
 async function membershipRows(uid){check(uid);const rows=await read(mkey(uid),[]);check(uid);return rows.map(r=>validateRow(r,uid));}
 async function refreshMemberships(uid){
  check(uid);if(!online(uid)){offlineSeen.add(uid);return {rows:await membershipRows(uid),offline:true};}
  if(refreshing.has(uid))return refreshing.get(uid);
  const p=(async()=>{
   try{const rows=(await collectPages(cursor=>join.listMine(cursor))).map(r=>validateRow(r,uid));check(uid);await exclusive(()=>write(mkey(uid),rows));if(offlineSeen.delete(uid)){reconnectEpoch.set(uid,lifetime+'-'+(++reconnectSequence));primedAt.delete(uid);}return {rows,offline:false};}
   catch(e){check(uid);if(!transient(e)){await exclusive(()=>write(mkey(uid),[]));throw e;}offlineSeen.add(uid);return {rows:await membershipRows(uid),offline:true};}
  })();refreshing.set(uid,p);try{return await p;}finally{if(refreshing.get(uid)===p)refreshing.delete(uid);}
 }
 async function mine(orgId,uid){
  check(uid);if(!online(uid))return (await membershipRows(uid)).find(r=>r.orgId===orgId)??null;
  try{
   const row=await join.mine(orgId);check(uid);if(row)validateRow(row,uid);
   await exclusive(async()=>{const rows=await membershipRows(uid);await write(mkey(uid),[...rows.filter(r=>r.orgId!==orgId),...(row?[row]:[])]);});
   return row;
  }catch(e){check(uid);if(!transient(e)){await exclusive(async()=>write(mkey(uid),(await membershipRows(uid)).filter(r=>r.orgId!==orgId)));throw e;}return (await membershipRows(uid)).find(r=>r.orgId===orgId)??null;}
 }
 async function grantFor(uid,scope,right){
  const row=(await membershipRows(uid)).find(r=>r.orgId===scope.orgId&&r.status==='accepted');
  const g=row?.grant;
  if(!g||!g.farms?.[scope.farmId]||scope.bandId&&!g.farms[scope.farmId].bands?.[scope.bandId]||right&&!g.rights.includes(right))throw failure('Accès retiré ou non autorisé.');
  return g;
 }
 const scopeKey=(uid,scope,method,args=[])=>root(uid)+'data.'+[scope.orgId,scope.farmId,scope.bandId,method,...args].map(keyPart).join('.');
 async function cached(method,scope,uid,args,right,fallback,strictNetwork=false){
  check(uid);await grantFor(uid,scope,right);const key=scopeKey(uid,scope,method,args);
  if(online(uid)){
   try{const result=await records[method](scope,...args,uid);check(uid);await grantFor(uid,scope,right);await write(key,result);if(method==='list')for(const row of result.items??[]){const rk=scopeKey(uid,scope,'get',[args[0],row.date]);await exclusive(async()=>{const prior=await read(rk,null);if(!prior||prior.revision<=row.revision)await write(rk,row);});}return result;}
   catch(e){check(uid);if(!transient(e)){await storage.removeItem(key);throw e;}if(strictNetwork)throw e;}
  }
  if(strictNetwork)throw Error('Réseau indisponible pour préparer le cache.');
  const r=await read(key,undefined);check(uid);await grantFor(uid,scope,right);
  if(r!==undefined)return r;
  if(fallback!==undefined)return fallback;
  throw Error('Données non téléchargées. Connectez-vous une fois pour les récupérer.');
 }
 const getBandStatus=(s,u)=>cached('getBandStatus',s,u,[],null);
 const getCachedStatus=(s,u)=>read(scopeKey(u,s,'getBandStatus'),null);
 const queueKey=uid=>root(uid)+'outbox';
 const queue=uid=>read(queueKey(uid),[]);
 const pending=async uid=>{check(uid);return queue(uid);};
 const localRecord=(op,confirmed=null)=>({kind:op.kind,date:op.date,revision:confirmed?.revision??op.baseRevision,mutationId:op.id,writerUid:op.uid,payload:op.payload,localPending:true,blocked:op.blocked??null});
 const command=(op)=>({id:op.id,writerUid:op.uid,payload:op.normalized,status:'local',message:op.blocked??'Enregistré sur cet appareil, en attente de synchronisation.'});
 async function get(s,k,d,u){
  const row=await cached('get',s,u,[k,d],rightFor(k),null);
  const op=(await pending(u)).filter(q=>q.type==='record'&&sameScope(q.scope,s)&&q.kind===k&&q.date===d).at(-1);
  return op?localRecord(op,row):row;
 }
 async function list(s,k,after,u){
  const page=await cached('list',s,u,[k,after],rightFor(k),{items:[],invalid:[{error:'Historique non téléchargé'}],next:null});
  const ops=(await pending(u)).filter(q=>q.type==='record'&&sameScope(q.scope,s)&&q.kind===k);
  const items=new Map(page.items.map(r=>[r.date,r]));
  for(const op of ops)if(items.has(op.date)||!page.next&&(!after||op.date>after))items.set(op.date,localRecord(op,items.get(op.date)));
  return {...page,items:[...items.values()].sort((a,b)=>a.date.localeCompare(b.date))};
 }
 async function assertWrite(uid,scope,right){
  await grantFor(uid,scope,right);
  if(scope.bandId&&await getCachedStatus(scope,uid)!=='active')throw failure('Bande non active ou statut non téléchargé.');
 }
 async function enqueue(op){
  check(op.uid);await assertWrite(op.uid,op.scope,op.right);
  return exclusive(async()=>{check(op.uid);const rows=await queue(op.uid),old=rows.find(x=>x.id===op.id);
   if(old){if(JSON.stringify(old.payload)!==JSON.stringify(op.payload)||!sameScope(old.scope,op.scope)||old.type!==op.type)throw Error('Identifiant local déjà utilisé.');return old;}
   // Identical consecutive declarations are one operation; different versions
   // stay separate and transmit in the original order.
   const prior=rows.filter(x=>x.type===op.type&&sameScope(x.scope,op.scope)&&x.kind===op.kind&&x.date===op.date).at(-1);
   if(op.type==='record'&&prior&&equivalentPayload(op.kind,op.date,prior.payload,op.payload))return prior;
   if(rows.length>=2000)throw Error('File de synchronisation pleine. Reconnectez Internet avant de continuer.');
   await write(queueKey(op.uid),[...rows,op]);return op;
  });
 }
 async function remove(uid,id){return exclusive(async()=>write(queueKey(uid),(await queue(uid)).filter(x=>x.id!==id)));}
 async function block(uid,id,message){return exclusive(async()=>write(queueKey(uid),(await queue(uid)).map(x=>x.id===id?{...x,blocked:message}:x)));}
 async function deliver(op){
  const u=op.uid;check(u);
  const member=await join.mine(op.scope.orgId);check(u);
  if(!member||member.requesterUid!==u||member.status!=='accepted'||!member.grant?.rights?.includes(op.right)||!member.grant?.farms?.[op.scope.farmId]||op.scope.bandId&&!member.grant.farms[op.scope.farmId].bands?.[op.scope.bandId])throw failure('Droits retirés : saisie conservée sur cet appareil.');
  if(op.scope.bandId&&await records.getBandStatus(op.scope,u)!=='active')throw failure('Bande fermée : saisie conservée sur cet appareil.');
  if(op.type==='record'){
   const key=periods.dateKey(periods.draftPrefix(u,op.scope,op.kind),op.date);
   const options=await periods.employeeSaveOptions(storage,key);
   const row=await records.save(op.scope,op.kind,op.date,op.payload,op.id,op.baseRevision,u,{...op.options,...options});
   check(u);if(row.reviewPending)await periods.rememberReview(storage,key,row.proposal);
   await write(scopeKey(u,op.scope,'get',[op.kind,op.date]),row);
   return row;
  }
  const method=op.type==='stock'?'submitStockCommand':'submitTariffCommand';
  const row=await records[method](op.scope,op.id,op.payload,u);check(u);
  await write(scopeKey(u,op.scope,op.type==='stock'?'getStockCommand':'getTariffCommand',[op.id]),row);
  return row;
 }
 async function flush(uid){
  check(uid);if(!online(uid))return new Map();
  if(flushing.has(uid))return flushing.get(uid);
  const task=(async()=>{const results=new Map();for(const op of await queue(uid)){
   if(current()!==uid||!online(uid))break;
   try{const row=await deliver(op);await remove(uid,op.id);results.set(op.id,row);}
   catch(e){if(current()!==uid)break;if(transient(e)&&e.code!=='conflict')break;await block(uid,op.id,e.message);}
  }return results;})();flushing.set(uid,task);try{return await task;}finally{if(flushing.get(uid)===task)flushing.delete(uid);}
 }
 async function submit(op){const queued=await enqueue(op);let row;try{row=(await flush(op.uid)).get(queued.id);}catch{}return row??(queued.type==='record'?localRecord(queued):command(queued));}
 async function save(s,k,d,p,id,base,u,options){normalize(k,d,p);return submit({type:'record',scope:s,kind:k,date:d,payload:p,id,baseRevision:base,uid:u,right:rightFor(k)+'.write',options});}
 async function submitStockCommand(s,id,p,u){return submit({type:'stock',scope:s,id,payload:p,normalized:normalizeMovement(p),uid:u,right:'farm.inventory.manage'});}
 async function submitTariffCommand(s,id,p,u){return submit({type:'tariff',scope:s,id,payload:p,normalized:normalizeTariffRequest(p),uid:u,right:'band.expenses.write'});}
 async function lookupCommand(type,s,id,u){
  const op=(await pending(u)).find(x=>x.type===type&&x.id===id&&sameScope(x.scope,s));if(op)return command(op);
  return cached(type==='stock'?'getStockCommand':'getTariffCommand',s,u,[id],type==='stock'?'farm.inventory.manage':'band.expenses.write',null);
 }
 async function listStockCommands(s,u,options={}){
  // Underlying API places UID before options; cache per cursor separately.
  const right='farm.inventory.manage';await grantFor(u,s,right);const k=scopeKey(u,s,'listStockCommands',[JSON.stringify(options)]);let page;
  if(online(u))try{page=await records.listStockCommands(s,u,options);check(u);await write(k,page);}catch(e){if(!transient(e))throw e;}
  page??=await read(k,{items:[],invalid:[],next:null});check(u);await grantFor(u,s,right);
  const items=new Map(page.items.map(x=>[x.id,x]));if(!options.after)for(const op of await pending(u))if(op.type==='stock'&&sameScope(s,op.scope))items.set(op.id,command(op));
  return {...page,items:[...items.values()]};
 }
 async function prime(uid,rows){
  check(uid);if(!online(uid)||priming.has(uid))return;
  const signature=JSON.stringify(rows.filter(r=>r.status==='accepted').map(r=>[r.orgId,r.updatedAt??'',r.grant]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
  if(primeSignature.get(uid)===signature&&primedAt.has(uid)&&now()-primedAt.get(uid)<120000)return;
  const backoffKey=root(uid)+'historyWarmBackoff';
  if(await read(backoffKey,0)>now())return;
  if(priming.has(uid)||!online(uid))return;
  const task=primeImpl(uid,rows);priming.set(uid,task);
  try{await task;primedAt.set(uid,now());primeSignature.set(uid,signature);}
  catch(e){if(e?.status===429){check(uid);await write(backoffKey,now()+HISTORY_BACKOFF_MS);}else throw e;}
  finally{priming.delete(uid);}
 }
 async function primeImpl(uid,rows){
  // Prepare status for each assigned band before loss of connectivity. Avoid
  // repeatedly downloading histories; accessed records are cached on read.
  if(!online(uid))return;
  for(const row of rows.filter(x=>x.status==='accepted')){
   for(const [fid,f] of Object.entries(row.grant.farms)){
    const farm={orgId:row.orgId,farmId:fid};
    if(row.grant.rights.includes('farm.inventory.view'))try{await cached('getFarmStock',farm,uid,[],'farm.inventory.view',undefined,true);}catch(e){if(e?.status===429)throw e;}
    for(const bid of Object.keys(f.bands)){
     if(current()!==uid)return;
     const s={...farm,bandId:bid};
     try{const st=await cached('getBandStatus',s,uid,[],null,undefined,true);if(!st||st==='removed')continue;}catch(e){if(e?.status===429)throw e;continue;}
     // History warm-up is separate from foreground reads and outbox replay.
     // Persist only a successfully completed pass; do not mistake a fallback
     // page or interrupted scan for a fresh history. New grants/reconnects
     // get a fresh pass, and a large history resumes its bounded cursor.
     for(const kind of ['report','sale','expense'])if(row.grant.rights.includes(rightFor(kind))){
      const marker=scopeKey(uid,s,'historyWarm',[kind]);
      const grantRevision=String(row.updatedAt??'');
      const epoch=reconnectEpoch.get(uid)??0;
      let state=await read(marker,{});
      // A process restart by itself does not invalidate a completed download.
      // An observed network interruption forces a fresh pass once.
      const matches=state.grantRevision===grantRevision;
      const currentEpoch=epoch===0||state.epoch===epoch;
      const fresh=matches&&currentEpoch&&state.complete===true&&now()-state.at<HISTORY_WARM_MS&&now()>=state.at;
      if(fresh||matches&&currentEpoch&&state.retryAt>now())continue;
      let cursor=matches&&currentEpoch&&!state.complete?state.cursor??null:null;
      try{
       for(let i=0;i<20;i++){
        const page=await cached('list',s,uid,[kind,cursor],rightFor(kind),undefined,true);
        if(page.next&&page.next===cursor)throw Error('Pagination de l’historique invalide.');
        cursor=page.next??null;
        check(uid);
        const complete=cursor===null;
        state={grantRevision,epoch,at:now(),cursor,complete};
        await write(marker,state);
        if(complete)break;
       }
      }catch(e){
       check(uid);
       await write(marker,{grantRevision,epoch,at:now(),cursor,complete:false,retryAt:now()+HISTORY_BACKOFF_MS});
       // Do not spend the remaining history/metadata quota on a 429.
       if(e?.status===429)throw e;
      }
     }
     for(const [method,right] of [['getCatalog','band.reports'],['getResult','band.result'],['getBandCosts','band.expenses'],['getTariffs','band.expenses.write']])if(row.grant.rights.includes(right))try{await cached(method,s,uid,[],right,undefined,true);}catch(e){if(e?.status===429)throw e;}

    }
   }
  }
 }
 return {current,membershipRows,refreshMemberships,mine,pending,flush,prime,records:{get,list,save,getBandStatus,submitStockCommand,submitTariffCommand,listStockCommands,getStockCommand:(s,id,u)=>lookupCommand('stock',s,id,u),getTariffCommand:(s,id,u)=>lookupCommand('tariff',s,id,u),getCatalog:(s,u)=>cached('getCatalog',s,u,[],'band.reports',[]),getFarmStock:(s,u)=>cached('getFarmStock',s,u,[],'farm.inventory.view'),getResult:(s,u)=>cached('getResult',s,u,[],'band.result'),getBandCosts:(s,u)=>cached('getBandCosts',s,u,[],'band.expenses'),getTariffs:(s,u)=>cached('getTariffs',s,u,[],'band.expenses.write'),getProposal:(s,k,id,u)=>cached('getProposal',s,u,[k,id],rightFor(k),null),getPhoto:(s,d,id,u)=>cached('getPhoto',s,u,[d,id],'band.reports',null)}};
}
module.exports={createOfflineWorkspace};
