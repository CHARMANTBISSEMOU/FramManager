'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {workspaceClient}=require('./workspace-client.cjs');
const account={uid:'alice',generation:1,authorization:'mock'};
test('unauthenticated and changed session never dispatch a queued mutation',async()=>{
 let active=null,calls=0;
 const w=workspaceClient({session:()=>active,transport:async()=>{calls++;}});
 assert.throws(()=>w.listAlerts(),/Connexion/);
 active=account;
 const promise=w.sendMessage('org','chat',{text:'Bonjour',operationId:'op-1'});
 active={...account,generation:2};
 await assert.rejects(promise,/Session modifiée/);
 assert.equal(calls,0);
});
test('session change after dispatch drops protected result',async()=>{
 let active=account,complete;
 const w=workspaceClient({session:()=>active,transport:()=>new Promise(resolve=>{complete=resolve;})});
 const pending=w.readPDF('org','pdf');
 await Promise.resolve();
 active=null;
 complete(Buffer.from('protected'));
 await assert.rejects(pending,/Session modifiée/);
});
test('idempotency key stable on explicit retry; scoped PDF validates before sending',async()=>{
 const calls=[];
 const w=workspaceClient({session:()=>account,transport:async a=>{calls.push(a);}});
 const file={type:'application/pdf',size:4,name:'bilan.pdf',body:Buffer.from('%PDF')};
 assert.throws(()=>w.uploadPDF('org',{file:{...file,name:'../bilan.pdf'},operationId:'pdf-op'}),/PDF/);
 await w.uploadPDF('org',{conversationId:'chat',file,operationId:'pdf-op'});
 await w.uploadPDF('org',{conversationId:'chat',file,operationId:'pdf-op'});
 assert.deepEqual(calls[0],calls[1]);
 assert.equal(calls[0].headers['Idempotency-Key'],'pdf-op');
 assert.deepEqual(calls[0].body,{scope:'conversation',conversationId:'chat'});
 await w.markAlertRead('alert','read-op');
 assert.equal(calls.at(-1).url,'/v1/me/alerts/alert/read');
 assert.throws(()=>w.sendMessage('org','chat',{text:'x'}),/Identifiant/);
});
