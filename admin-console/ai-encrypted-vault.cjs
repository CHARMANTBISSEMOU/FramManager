'use strict';
// Optional encrypted document vault: encryption key exists only in protected
// server configuration, never Firebase client state, Git or the mobile APK.
const {createCipheriv,createDecipheriv,randomBytes}=require('node:crypto');
const {safeKey}=require('./ai-providers.cjs');
const COLLECTION='frammanagerAiEncryptedSecrets';
const ID=/^[a-f0-9]{32}$/;
const fail=()=>new Error('Coffre serveur indisponible.');
function createEncryptedVault({db,projectId,masterKey}={}){
 if(!db||!/^[-a-z0-9]{5,30}$/.test(projectId??'')||typeof masterKey!=='string'||! /^[A-Za-z0-9+/]{43}=$/.test(masterKey))throw fail();
 const key=Buffer.from(masterKey,'base64');
 if(key.length!==32||key.toString('base64')!==masterKey)throw fail();
 const ref=id=>{if(!ID.test(id??''))throw fail();return db.collection(COLLECTION).doc(id);};
 const aad=id=>Buffer.from(JSON.stringify(['frammanager-ai-vault',1,projectId,id]));
 return {
  async put(id,secret){
   try{
    if(!safeKey(secret))throw fail();
    const target=ref(id),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(aad(id));const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
    await target.create({v:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')});
   }catch{throw fail();}
  },
  async read(id){
   try{
    const row=(await ref(id).get()).data();
    if(row?.v!==1||typeof row.data!=='string'||row.data.length>1400||typeof row.iv!=='string'||typeof row.tag!=='string')throw fail();
    const iv=Buffer.from(row.iv,'base64'),tag=Buffer.from(row.tag,'base64'),data=Buffer.from(row.data,'base64');
    if(iv.length!==12||tag.length!==16||data.length>1024)throw fail();
    const cipher=createDecipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(id));cipher.setAuthTag(tag);
    const secret=Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8');
    if(!safeKey(secret))throw fail();return secret;
   }catch{throw fail();}
  },
  async remove(id){try{await ref(id).delete();}catch{throw fail();}}
 };
}
module.exports={createEncryptedVault,COLLECTION};
