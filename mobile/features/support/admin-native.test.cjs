'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createNativeAdmin}=require('./admin-native.cjs');
const id='a'.repeat(32),mid='b'.repeat(32);
function fixture({claim=true,mfa=true}={}){
 let now=1000;const calls=[];const str=stringValue=>({stringValue});
 const fetchImpl=async (url,req)=>{
  const body=req.body&&JSON.parse(req.body);calls.push({url,body,authorization:req.headers.Authorization});
  const ends=s=>url.includes(s);
  let out,ok=true;
  if(ends('signInWithPassword'))out=mfa?{mfaPendingCredential:'pending',mfaInfo:[{totpInfo:{},mfaEnrollmentId:'a'}]}:{idToken:'normal'};
  else if(ends('mfaSignIn:finalize'))out={idToken:'signed'};
  else if(ends('accounts:lookup'))out={users:[{localId:'test',emailVerified:true}]};
  else if(ends('frammanagerAdminGrants')){ok=claim;out={fields:{role:str('super-admin')}};}
  else if(ends(':runQuery'))out=[{document:{name:'tickets/'+id,fields:{subject:str('Sujet'),status:str('open'),createdAt:{timestampValue:'2026-12-22T08:00:00Z'},author:str('user'),text:str('Message')}}}];
  else if(ends(':commit'))out={};
  else out={fields:{subject:str('Sujet'),status:str('open')}};
  return {ok,json:async()=>out};
 };
 return {api:createNativeAdmin({projectId:'demo-frammanager',apiKey:'emulator-only',now:()=>now,fetchImpl}),calls,advance:()=>{now+=241000;}};
}
test('MFA → live grant → inbox → thread → atomic response with audit',async()=>{
 const {api,calls,advance}=fixture();
 assert.deepEqual(await api.begin('foo@example.invalid','pass'),[{id:'a',label:'Authentificateur'}]);
 await api.finish('a','123456');
 assert.equal(calls[1].body.totpVerificationInfo.verificationCode,'123456');
 assert.equal((await api.list())[0].subject,'Sujet');
 assert.equal((await api.thread(id)).messages[0].text,'Message');
 await api.reply(id,mid,'Réponse');
 const writes=calls.at(-1).body.writes;
 assert.equal(writes.length,2);
 assert.equal(writes[0].update.fields.author.stringValue,'support');
 assert.equal(writes[1].update.fields.actorUid.stringValue,'test');
 assert.equal(writes[1].update.name.split('/').at(-1),id+mid);
 assert.ok(writes.every(w=>w.currentDocument.exists===false));
 advance();await assert.rejects(api.list(),/Reconnectez/);
});
test('Password-only and ungranted account denied; no inbox query',async()=>{
 const ordinary=fixture({mfa:false});await assert.rejects(ordinary.api.begin('foo@example.invalid','pass'),/authentificateur/);
 const noGrant=fixture({claim:false});await noGrant.api.begin('foo@example.invalid','pass');await assert.rejects(noGrant.api.finish('a','123456'));await assert.rejects(noGrant.api.list(),/Reconnectez/);
 assert.ok(noGrant.calls.every(x=>!x.url.includes(':runQuery')));
});
test('A closed admin session cannot read or reply',async()=>{
 const {api}=fixture();await api.begin('foo@example.invalid','pass');await api.finish('a','123456');api.close();
 await assert.rejects(api.list());await assert.rejects(api.reply(id,mid,'Réponse'));
});
