'use strict';
const {parseCard,idOK}=require('./model.cjs');
const {validPhotoB64}=require('./photo.cjs');
const COLLECTION='frammanagerPublicDirectoryV1',CLAIMS='frammanagerDirectoryOwnersV1',LIMIT=30;
const str=stringValue=>({stringValue});
function createPublicDirectory({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof fetchImpl!=='function')throw Error('Annuaire non configuré.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw Error('Émulateur invalide.');
 const root='projects/'+projectId+'/databases/(default)/documents',url=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+root;
 async function call(path,{method='GET',body,token,missing=false}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),emulatorOrigin?60000:15000);
  let res,data;
  try{res=await fetchImpl(url+path,{method,signal:controller.signal,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});data=await res.json();}
  catch{throw Error('Annuaire momentanément inaccessible. Vérifiez votre connexion.');}
  finally{clearTimeout(timer);}
  if(missing&&res.status===404)return null;
  if(!res.ok)throw Object.assign(Error(res.status===401||res.status===403?'Accès à l’annuaire refusé. Vérifiez le compte ou réessayez ultérieurement.':'Annuaire momentanément indisponible.'),{status:res.status});
  return data;
 }
 function safeId(id){if(!idOK(id))throw Error('Fiche invalide.');return id;}
 function path(collection,id){return '/'+collection+'/'+safeId(id);}
 function fromDoc(doc){
  const id=doc?.name?.split('/').at(-1);
  return parseCard(id,doc?.fields);
 }
 async function get(id){return fromDoc(await call(path(COLLECTION,id),{missing:true}));}
 async function list(after=null,limit=LIMIT){
  if(!Number.isSafeInteger(limit)||limit<1||limit>LIMIT)throw Error('Limite de l’annuaire invalide.');
  const query={from:[{collectionId:COLLECTION}],where:{fieldFilter:{field:{fieldPath:'published'},op:'EQUAL',value:{booleanValue:true}}},orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit};
  if(after)query.startAt={values:[{referenceValue:root+path(COLLECTION,after)}],before:false};
  const data=await call(':runQuery',{method:'POST',body:{structuredQuery:query}});
  if(!Array.isArray(data))throw Error('Réponse de l’annuaire invalide.');
  const docs=data.flatMap(row=>row.document?[row.document]:[]);
  const cards=docs.map(fromDoc).filter(Boolean);
  return {cards,next:docs.length===limit?docs.at(-1).name.split('/').at(-1):null};
 }
 async function identity(){
  const user=auth?.getCurrentUser?.(),epoch=auth?.getSessionVersion?.();
  if(!user?.emailVerified||!user.uid)throw Error('Adresse Firebase vérifiée requise.');
  const alive=()=>{if(auth.getCurrentUser()?.uid!==user.uid||auth.getSessionVersion?.()!==epoch)throw Error('Le compte Firebase a changé. Réessayez.');};
  const token=await auth.getIdToken();alive();
  if(!token)throw Error('Reconnectez-vous à Firebase.');
  return {uid:user.uid,token,alive};
 }
 async function claim(id,s){const c=await call(path(CLAIMS,id),{token:s.token,missing:true});s.alive();return c;}
 async function publish(card,expectedUid){
  const {id,name,description,registered,photoB64}=card;
  if(photoB64!==undefined&&!validPhotoB64(photoB64))throw Error('Photo publique invalide.');
  if(!parseCard(id,{name:str(name),description:str(description),registered:str(registered),published:{booleanValue:true}}))throw Error('Fiche invalide.');
  const s=await identity();if(expectedUid!==s.uid)throw Error('Le compte Firebase a changé.');
  const old=await claim(id,s);
  if(old&&old.fields?.ownerUid?.stringValue!==s.uid)throw Error('Cette fiche appartient à un autre compte.');
  const writes=[];
  if(!old)writes.push({update:{name:root+path(CLAIMS,id),fields:{ownerUid:str(s.uid)}},currentDocument:{exists:false}});
  writes.push({update:{name:root+path(COLLECTION,id),fields:{name:str(name),description:str(description),registered:str(registered),published:{booleanValue:true},...(photoB64?{photoB64:str(photoB64)}:{})}}});
  await call(':commit',{method:'POST',body:{writes},token:s.token});s.alive();
  const stored=await get(id);s.alive();
  if(!stored||stored.name!==name||stored.description!==description||stored.registered!==registered||stored.photoB64!==photoB64)throw Error('Publication non confirmée. Actualisez la fiche.');
  return stored;
 }
 async function remove(id,expectedUid){
  const s=await identity();if(expectedUid!==s.uid)throw Error('Le compte Firebase a changé.');
  const owner=await claim(id,s);
  if(!owner)return false;
  if(owner.fields?.ownerUid?.stringValue!==s.uid)throw Error('Cette fiche appartient à un autre compte.');
  let existing=await get(id);s.alive();
  if(existing)await call(path(COLLECTION,id),{method:'DELETE',token:s.token});s.alive();
  if(await get(id))throw Error('Le retrait n’a pas été confirmé.');
  s.alive();return true;
 }
 async function updatePhoto(id,photoB64,expectedUid){
  if(photoB64!==undefined&&!validPhotoB64(photoB64))throw Error('Photo publique invalide.');
  const s=await identity();if(expectedUid!==s.uid)throw Error('Le compte Firebase a changé.');
  const owner=await claim(id,s);
  if(!owner||owner.fields?.ownerUid?.stringValue!==s.uid)throw Error('Cette fiche appartient à un autre compte.');
  const before=await call(path(COLLECTION,id),{missing:true});s.alive();
  const card=fromDoc(before);
  if(!card)throw Error('La fiche n’est plus publiée.');
  if(card.photoB64===photoB64)return card;
  const write={update:{name:before.name,fields:photoB64?{photoB64:str(photoB64)}:{}},updateMask:{fieldPaths:['photoB64']},currentDocument:{updateTime:before.updateTime}};
  await call(':commit',{method:'POST',body:{writes:[write]},token:s.token});s.alive();
  const stored=await get(id);s.alive();
  if(!stored||stored.photoB64!==photoB64)throw Error('La mise à jour de la photo n’a pas été confirmée.');
  return stored;
 }
 // Owner-only status; a denied claim is never interpreted as unpublished.
 async function ownerStatus(id,expectedUid){const s=await identity();if(s.uid!==expectedUid)throw Error('Le compte Firebase a changé.');const value=await claim(id,s);const card=value?await get(id):null;s.alive();return {owned:!!value,card};}
 return {list,get,publish,remove,ownerStatus,updatePhoto};
}
module.exports={createPublicDirectory,COLLECTION,CLAIMS,LIMIT};
