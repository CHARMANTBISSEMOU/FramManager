'use strict';
const c=require('./context.cjs');
const UID=/^[A-Za-z0-9_-]{1,128}$/;
const sf=stringValue=>({stringValue});
const str=(d,k)=>d?.fields?.[k]?.stringValue;
function createContextChat({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof fetchImpl!=='function')throw Error('Chat contextuel non configuré.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw Error('Émulateur invalide.');
 const root='projects/'+projectId+'/databases/(default)/documents',url=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+root;
 const parent=value=>{const s=c.scope(value);return '/frammanagerSharedWorkspacesV1/'+s.orgId+'/farms/'+s.farmId+'/bands/'+s.bandId;};
 const collection=s=>c.scope(s).kind==='report'?'reportChat':'saleChat';
 const rateCollection=s=>c.scope(s).kind==='report'?'reportChatRate':'saleChatRate';
 const path=(s,id)=>{if(!c.validMessageId(id))throw Error('Message invalide.');return parent(s)+'/'+collection(s)+'/'+id;};
 const ratePath=(s,uid)=>parent(s)+'/'+rateCollection(s)+'/'+uid;
 async function identity(expectedUid){
  const user=auth?.getCurrentUser?.(),epoch=auth?.getSessionVersion?.();
  const alive=()=>{if(auth.getCurrentUser()?.uid!==user.uid||auth.getCurrentUser()?.emailVerified!==true||auth.getSessionVersion?.()!==epoch)throw Error('Le compte Firebase a changé.');};
  if(!user?.emailVerified||!UID.test(user.uid??'')||(expectedUid&&user.uid!==expectedUid))throw Error('Connectez un compte Firebase dont l’adresse est vérifiée.');
  const token=await auth.getIdToken();alive();if(!token)throw Error('Connexion Firebase requise.');return {uid:user.uid,token,alive};
 }
 async function call(s,p,method='GET',body,missing=false){
  s.alive();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),emulatorOrigin?60000:15000);
  let res,data;try{res=await fetchImpl(url+p,{method,redirect:'error',signal:controller.signal,headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});data=await res.json();}
  catch{throw Error('Connexion indisponible. Le brouillon reste conservé.');}finally{clearTimeout(timer);}
  s.alive();if(missing&&res.status===404)return null;
  if(!res.ok)throw Object.assign(Error(res.status===403?'Accès au chat refusé. Vérifiez les droits ou réessayez dans quelques secondes.':'Message non confirmé. Réessayez sans modifier le brouillon.'),{status:res.status});return data;
 }
 function parse(doc,value){
  if(!doc)return null;const s=c.scope(value),id=doc.name?.split('/').at(-1),writerUid=str(doc,'writerUid'),writerLabel=str(doc,'writerLabel'),at=doc.fields?.createdAt?.timestampValue;
  if(!c.validMessageId(id)||doc.name!==root+path(s,id)||!UID.test(writerUid??'')||typeof writerLabel!=='string'||writerLabel.length<1||writerLabel.length>70||!Number.isFinite(Date.parse(at)))throw Error('Message distant illisible.');
  const context=c.anchor({...s,date:str(doc,'date')}),message=c.text(str(doc,'text'));
  return {id,context,writerUid,writerLabel,at,text:message};
 }
 async function list(value,uid,limit=20){
  if(!Number.isInteger(limit)||limit<1||limit>20)throw Error('Limite de discussion invalide.');
  const s=await identity(uid),scope=c.scope(value);
  const raw=await call(s,parent(scope)+':runQuery','POST',{structuredQuery:{from:[{collectionId:collection(scope)}],orderBy:[{field:{fieldPath:'createdAt'},direction:'DESCENDING'},{field:{fieldPath:'__name__'},direction:'DESCENDING'}],limit}});
  if(!Array.isArray(raw))throw Error('Conversation indisponible.');
  return raw.flatMap(x=>x.document?[parse(x.document,scope)]:[]).reverse();
 }
 async function send(value,id,body,writerLabel,expectedUid){
  const context=c.anchor(value),message=c.text(body),s=await identity(expectedUid),p=path(context,id);
  if(typeof writerLabel!=='string'||writerLabel.length<1||writerLabel.length>70)throw Error('Identité du membre indisponible.');
  const same=row=>row?.id===id&&row.writerUid===s.uid&&row.writerLabel===writerLabel&&row.text===message&&c.anchorId(row.context)===c.anchorId(context);
  const prior=parse(await call(s,p,'GET',undefined,true),context);if(prior){if(same(prior))return prior;throw Error('Identifiant de message déjà utilisé.');}
  const writes=[{update:{name:root+p,fields:{writerUid:sf(s.uid),writerLabel:sf(writerLabel),text:sf(message),date:sf(context.date)}},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]},
   {update:{name:root+ratePath(context,s.uid),fields:{messageId:sf(id)}},updateTransforms:[{fieldPath:'sentAt',setToServerValue:'REQUEST_TIME'}]}];
  try{await call(s,':commit','POST',{writes});}catch(e){const saved=parse(await call(s,p,'GET',undefined,true).catch(()=>null),context);if(!same(saved))throw e;return saved;}
  const saved=parse(await call(s,p,'GET',undefined,true),context);if(!same(saved))throw Error('Envoi non confirmé.');return saved;
 }
 return {list,send};
}
module.exports={createContextChat};
