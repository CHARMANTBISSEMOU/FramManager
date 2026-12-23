'use strict';
const {createPrivateKey,createPublicKey,createHash,privateDecrypt,createDecipheriv,constants}=require('node:crypto');
const err=()=>Error('Enveloppe du relais invalide.');
function createRelayDecryptor({privatePem,projectId}){
 if(!/^[-a-z0-9]{5,30}$/.test(projectId??''))throw err();
 let privateKey;try{privateKey=createPrivateKey(privatePem);}catch{throw err();}
 if(privateKey.asymmetricKeyType!=='rsa'||privateKey.asymmetricKeyDetails.modulusLength<2048||privateKey.asymmetricKeyDetails.modulusLength>4096)throw err();
 const der=createPublicKey(privateKey).export({type:'spki',format:'der'}),kid=createHash('sha256').update(der).digest('hex');
 const length=privateKey.asymmetricKeyDetails.modulusLength/8;
 const bytes=(value,max,expected)=>{
  if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw err();
  const b=Buffer.from(value,'base64');if(!b.length||b.length>max||expected&&b.length!==expected||b.toString('base64')!==value)throw err();return b;
 };
 return {kid,open(box,uid,requestId){
  try{
   if(!box||box.v!==1||box.kid!==kid||!/^[-_a-zA-Z0-9]{1,128}$/.test(uid??'')||!/^[a-f0-9]{32}$/.test(requestId??''))throw err();
   const key=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},bytes(box.wrapped,length,length));
   if(key.length!==32)throw err();
   const decipher=createDecipheriv('aes-256-gcm',key,bytes(box.iv,12,12));decipher.setAAD(Buffer.from(JSON.stringify([1,kid,projectId,uid,requestId])));decipher.setAuthTag(bytes(box.tag,16,16));
   const clear=Buffer.concat([decipher.update(bytes(box.data,4096)),decipher.final()]);
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(clear));
  }catch{throw err();}
 }};
}
module.exports={createRelayDecryptor};
