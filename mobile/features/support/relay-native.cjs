'use strict';
const {seal,checkedPublic}=require('./relay-envelope.cjs');
function nativeRandom(n){return require('expo-crypto').getRandomBytesAsync(n);}
function createRelayClient({pem,projectId,random=nativeRandom,call,session}){
 const {kid}=checkedPublic(pem),base='/frammanagerAdminAiRelay/';
 const sf=stringValue=>({stringValue});
 async function submit(payload){
  const s=session();if(!s)throw Error('Reconnectez-vous à l’administration.');
  const bytes=await random(16);
  if(!(bytes instanceof Uint8Array)||bytes.length!==16)throw Error('Chiffrement sécurisé indisponible.');
  const id=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const box=await seal({pem,projectId,uid:s.uid,requestId:id,payload,random});
  if(session()!==s)throw Error('Session fermée.');
  const path='projects/'+projectId+'/databases/(default)/documents'+base+s.uid+'/aiRelayRequests/'+id;
  const fields={v:{integerValue:'1'},kid:sf(kid),wrapped:sf(box.wrapped),iv:sf(box.iv),tag:sf(box.tag),data:sf(box.data)};
  const receipt='projects/'+projectId+'/databases/(default)/documents'+base+s.uid+'/receipts/'+id;
  const create=(name,fields)=>({update:{name,fields},currentDocument:{exists:false},updateTransforms:[{fieldPath:'requestedAt',setToServerValue:'REQUEST_TIME'}]});
  await call(':commit',{writes:[create(path,fields),create(receipt,{status:sf('pending')})]});
  if(session()!==s)throw Error('Session fermée.');
  return id; // submitted only, never a completed provider operation
 }
 return {submit};
}
module.exports={createRelayClient};
