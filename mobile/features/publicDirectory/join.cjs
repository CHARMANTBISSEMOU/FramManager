'use strict';
const {idOK}=require('./model.cjs');
const {validateGrant,grantFromField,encode}=require('../sharedWorkspace/grant.cjs');
const {MAX_REMOTE,addedBandGrant}=require('../access/band-members.cjs');
const COLLECTION='frammanagerPublicJoinRequestsV1',LIMIT=30;
const str=stringValue=>({stringValue});
const uidOK=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const keyFor=(orgId,uid)=>{if(!idOK(orgId)||!uidOK(uid))throw Error('Demande invalide.');return orgId+'~'+uid;};
const keyOK=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}~[a-zA-Z0-9_-]{1,128}$/.test(v);
const value=(f,k)=>f?.[k]?.stringValue;
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
function parse(doc){
 if(!doc)return null;
 const f=doc.fields,id=doc.name?.split('/').at(-1),orgId=value(f,'orgId'),requesterUid=value(f,'requesterUid');
 const companyName=value(f,'companyName'),name=value(f,'name'),message=value(f,'message'),status=value(f,'status'),answer=value(f,'answer');
 if(!keyOK(id)||!idOK(orgId)||!uidOK(requesterUid)||id!==keyFor(orgId,requesterUid)||
  typeof companyName!=='string'||typeof name!=='string'||typeof message!=='string'||typeof answer!=='string'||!['pending','accepted','refused','revoked'].includes(status))throw Error('Demande en ligne illisible.');
 return {id,orgId,requesterUid,companyName,name,message,status,answer,createdAt:f.createdAt?.timestampValue,updatedAt:f.updatedAt?.timestampValue,grant:grantFromField(f.grant)};
}
function createJoinRequests({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof fetchImpl!=='function')throw Error('Demandes non configurées.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw Error('Émulateur invalide.');
 const root='projects/'+projectId+'/databases/(default)/documents',url=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+root;
 const path=id=>{if(!keyOK(id))throw Error('Demande invalide.');return '/'+COLLECTION+'/'+id;};
 async function identity(expectedUid){
  const user=auth?.getCurrentUser?.(),epoch=auth?.getSessionVersion?.();
  if(!user?.emailVerified||!uidOK(user.uid)||(expectedUid&&expectedUid!==user.uid))throw Error('Connectez un compte Firebase dont l’adresse est vérifiée.');
  const alive=()=>{if(auth.getCurrentUser()?.uid!==user.uid||auth.getSessionVersion?.()!==epoch)throw Error('Le compte Firebase a changé.');};
  const token=await auth.getIdToken();alive();if(!token)throw Error('Connexion Firebase requise.');
  return {uid:user.uid,token,alive};
 }
 async function call(s,p,method='GET',body,missing=false){
  s.alive();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),emulatorOrigin?60000:15000);
  let res,data;try{res=await fetchImpl(url+p,{method,signal:controller.signal,headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});data=await res.json();}
  catch{throw Error('Connexion indisponible. Réessayez avant de considérer la demande envoyée.');}
  finally{clearTimeout(timer);}
  s.alive();if(missing&&res.status===404)return null;
  if(!res.ok)throw Object.assign(Error(res.status===403?'Vous n’avez pas accès à ces demandes.':res.status===409||res.status===412?'La demande a déjà changé. Actualisez.':'Demande en ligne non confirmée.'),{status:res.status});return data;
 }
 async function doc(s,id){return call(s,path(id),'GET',undefined,true);}
 async function mine(orgId){const s=await identity();return parse(await doc(s,keyFor(orgId,s.uid)));}
 async function get(id){const s=await identity();return parse(await doc(s,id));}
 async function list(field,value,after=null){
  const s=await identity(),lookup=field==='requesterUid'?s.uid:value;
  if(field==='orgId'&&!idOK(lookup))throw Error('Entreprise invalide.');
  const query={from:[{collectionId:COLLECTION}],where:{fieldFilter:{field:{fieldPath:field},op:'EQUAL',value:str(lookup)}},orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT};
  if(after){if(!keyOK(after))throw Error('Curseur invalide.');query.startAt={values:[{referenceValue:root+path(after)}],before:false};}
  const rows=await call(s,':runQuery','POST',{structuredQuery:query});
  if(!Array.isArray(rows))throw Error('Réponse des demandes invalide.');
  const docs=rows.flatMap(x=>x.document?[x.document]:[]);
  return {items:docs.map(parse),next:docs.length===LIMIT?docs.at(-1).name.split('/').at(-1):null};
 }
 async function send({orgId,companyName,name,message},expectedUid){
  name=String(name??'').trim();message=String(message??'').trim();
  if(!idOK(orgId)||typeof companyName!=='string'||companyName.length<2||companyName.length>70||name.length<2||name.length>70||message.length<2||message.length>500)throw Error('Indiquez votre nom et votre demande (2 à 500 caractères).');
  const s=await identity(expectedUid),id=keyFor(orgId,s.uid),old=await doc(s,id);
  if(old)return parse(old); // One durable request per account and organisation; a retry cannot duplicate it.
  const fields={orgId:str(orgId),requesterUid:str(s.uid),companyName:str(companyName),name:str(name),message:str(message),status:str('pending'),answer:str('')};
  const write={update:{name:root+path(id),fields},currentDocument:{exists:false},updateTransforms:['createdAt','updatedAt'].map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))};
  try{await call(s,':commit','POST',{writes:[write]});}catch(e){const confirmed=await doc(s,id).catch(()=>null);if(!confirmed)throw e;}
  const saved=parse(await doc(s,id));if(!saved||saved.requesterUid!==s.uid||saved.orgId!==orgId)throw Error('Envoi non confirmé.');return saved;
 }
 async function respond(id,decision,answer,expectedUid,grant,expectedUpdatedAt){
  answer=String(answer??'').trim();
  if(!['accepted','refused','revoked'].includes(decision)||answer.length>500)throw Error('Réponse invalide.');
  if(decision==='accepted')validateGrant(grant);
  const s=await identity(expectedUid),old=await doc(s,id),before=parse(old);
  if(!before)throw Error('Demande introuvable.');
  const matches=row=>row?.status===decision&&row.answer===answer&&(decision!=='accepted'||JSON.stringify(stable(row.grant))===JSON.stringify(stable(grant)));
  if(matches(before))return before;
  if(expectedUpdatedAt!==undefined&&before.updatedAt!==expectedUpdatedAt)throw Error('Cette demande a changé sur un autre appareil. Revenez puis rouvrez-la avant de modifier.');
  if(!(before.status==='pending'&&['accepted','refused'].includes(decision)||before.status==='accepted'&&['accepted','revoked'].includes(decision)))throw Error('Cette demande a déjà reçu une réponse.');
  const fields={status:str(decision),answer:str(answer),...(decision==='accepted'?{grant:encode(grant)}:{})};
  const write={update:{name:old.name,fields},updateMask:{fieldPaths:['status','answer','grant']},currentDocument:{updateTime:old.updateTime},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]};
  try{await call(s,':commit','POST',{writes:[write]});}catch(e){const confirmed=parse(await doc(s,id).catch(()=>null));if(!matches(confirmed))throw e;}
  const saved=parse(await doc(s,id));if(!matches(saved))throw Error('Réponse non confirmée.');return saved;
 }
 // Les droits de chaque membre sont lus à nouveau, puis le lot validé en une seule transaction CAS.
 // Aucun poste, droit d’action ni autre accès ne peut être modifié par cette opération.
 async function grantBand({orgId,farmId,band,selected},expectedUid){
  if(!idOK(orgId)||!idOK(farmId)||!idOK(band?.id)||!Array.isArray(selected)||!selected.length||selected.length>MAX_REMOTE||new Set(selected.map(x=>x.id)).size!==selected.length||selected.some(x=>!keyOK(x.id)||!x.id.startsWith(orgId+'~')||typeof x.updatedAt!=='string'))throw Error('Sélection des accès invalide.');
  const s=await identity(expectedUid),writes=[];
  const current=await Promise.all(selected.map(x=>doc(s,x.id)));
  for(let i=0;i<current.length;i++){
   const raw=current[i],row=parse(raw),selection=selected[i];
   if(!row||row.orgId!==orgId||row.status!=='accepted'||!row.grant)throw Error('Un membre n’a plus accès à l’entreprise. Actualisez les accès.');
   // Si le serveur a déjà confirmé le lot lors d’un précédent essai, aucun nouvel enregistrement.
   if(row.grant.farms?.[farmId]?.bands?.[band.id])continue;
   if(row.updatedAt!==selection.updatedAt)throw Error('Les droits de '+row.name+' ont changé. Actualisez puis vérifiez votre sélection.');
   const grant=addedBandGrant(row,orgId,farmId,band);
   writes.push({update:{name:raw.name,fields:{grant:encode(grant)}},updateMask:{fieldPaths:['grant']},currentDocument:{updateTime:raw.updateTime},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]});
  }
  async function confirmed(){
   const rows=await Promise.all(selected.map(x=>doc(s,x.id).then(parse)));
   return rows.every(r=>r?.orgId===orgId&&r.status==='accepted'&&r.grant?.farms?.[farmId]?.bands?.[band.id]);
  }
  if(writes.length){try{await call(s,':commit','POST',{writes});}catch(e){if(!await confirmed().catch(()=>false))throw e;}}
  if(!await confirmed())throw Error('Attribution non confirmée. Vérifiez les accès avant de réessayer.');
  return true;
 }
 return {grantBand,mine,get,listMine:after=>list('requesterUid',null,after),listReceived:(orgId,after)=>list('orgId',orgId,after),send,respond};
}
module.exports={createJoinRequests,COLLECTION,LIMIT,keyFor,parse};
