'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createNativeChat}=require('./native-chat.cjs');
const mid='a'.repeat(32),sf=stringValue=>({stringValue});
function fixture(){
 let epoch=1,uid='alice',verified=true,posted=null,lose=false;
 const calls=[],auth={getCurrentUser:()=>({uid,emailVerified:verified}),getSessionVersion:()=>epoch,getIdToken:async()=>uid+'-signed'};
 const doc=(id,fields)=>({name:'root/'+id,fields});
 const msg=()=>doc(mid,{senderUid:sf('alice'),senderLabel:sf('Alice'),text:sf('Bonjour'),createdAt:{timestampValue:'2026-12-22T18:00:00Z'}});
 const fetchImpl=async(url,req)=>{
  const b=req.body&&JSON.parse(req.body),token=req.headers.Authorization;calls.push({url,b,token});
  let d,status=200;
  if(url.includes('users/alice:runQuery'))d=[{document:doc('enterprise',{})}];
  else if(url.endsWith('/conversations/company'))d=doc('company',{nativeChatTitle:sf('Ferme de test')});
  else if(url.endsWith('/members/alice'))d=doc('alice',{chatLabel:sf('Alice')});
  else if(url.endsWith(':commit')){if(posted){status=409;d={};}else{posted=b;d={};}}
  else if(url.endsWith('/messages/'+mid))d=msg();
  else if(url.includes('/company:runQuery')){d=[{document:msg()}];if(lose)epoch++;}
  else{status=403;d={};}
  return {ok:status===200,status,json:async()=>d};
 };
 const api=createNativeChat({projectId:'demo-frammanager',auth,fetchImpl});
 return {api,calls,posted:()=>posted,disconnect:()=>{epoch++;},lose:()=>{lose=true;},unverify:()=>{verified=false;}};
}
test('remote room discovery, reads and atomic idempotent messages use same authoritative account',async()=>{
 const f=fixture();assert.deepEqual(await f.api.rooms(),[{id:'enterprise',label:'Ferme de test'}]);
 assert.equal((await f.api.messages('enterprise'))[0].text,'Bonjour');
 await f.api.send('enterprise',mid,' Bonjour ');await f.api.send('enterprise',mid,'Bonjour');
 const w=f.posted().writes;
 assert.equal(w.length,2);assert.equal(w[0].update.fields.senderUid.stringValue,'alice');assert.equal(w[0].update.fields.senderLabel.stringValue,'Alice');
 assert.equal(w[0].currentDocument.exists,false);assert.equal(w[1].update.fields.messageId.stringValue,mid);
 await assert.rejects(f.api.send('enterprise',mid,'Différent'));
 assert.ok(f.calls.every(x=>x.token==='Bearer alice-signed'));
});
test('non verified account, path injection and session-generation race are rejected',async()=>{
 const f=fixture();await assert.rejects(f.api.messages('../other'));f.lose();await assert.rejects(f.api.messages('enterprise'),/Session fermée/);
 f.unverify();await assert.rejects(f.api.rooms(),/adresse confirmée/);
});
