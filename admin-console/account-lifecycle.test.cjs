'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createAccountLifecycle,createSelfReset}=require('./account-lifecycle.cjs');
function setup(){
 let at=1_000_000,n=0,q=Promise.resolve();
 const data={accounts:{oper:{isOperator:true,status:'active',adminScopes:['accounts.sessions.revoke','accounts.suspend','accounts.reactivate','accounts.delete']},user:{protectionChecked:true,status:'active'},admin:{isAdmin:true,protectionChecked:true,status:'active'},owner:{ownedOrganisationCount:1,protectionChecked:true,status:'active'},unknown:{status:'active'}},confirm:{},ops:{},audit:[],outbox:[]};
 const store={transaction(fn){const task=q.then(async()=>{
  const x=structuredClone(data);
  const value=await fn({readAccount:async k=>x.accounts[k],readOperation:async(u,k)=>x.ops[u+'/'+k],readConfirmation:async k=>x.confirm[k],
   createConfirmation:c=>{x.confirm[c.id]=c;},useConfirmation:(k,at)=>{x.confirm[k].usedAt=at;},
   updateAccount:(k,a)=>{Object.assign(x.accounts[k],a);},appendAudit:a=>x.audit.push(a),createOutbox:e=>x.outbox.push(e),writeOperation:(u,k,v)=>{x.ops[u+'/'+k]=v;}});
  Object.assign(data,x);return value;});q=task.catch(()=>{});return task;}};
 const svc=createAccountLifecycle({store,now:()=>at,newId:()=>'event-'+(++n)});
 const auth={uid:'oper',sessionId:'valid',audience:'admin-console',mfaAt:at,scopes:['accounts.sessions.revoke','accounts.suspend','accounts.reactivate','accounts.delete']};
 return {data,svc,auth,advance:ms=>{at+=ms;}};
}
test('requires fresh scope, denies operator/admin/owner/unknown, keeps no side effects on denied operations',async()=>{
 const {data,svc,auth,advance}=setup();
 for(const target of ['oper','admin','owner','unknown'])await assert.rejects(svc.execute(auth,'suspend',target,{operationId:'a'}),{status:403});
 await assert.rejects(svc.execute({...auth,scopes:[]},'suspend','user',{operationId:'a'}),{status:403});
 advance(300001);
 await assert.rejects(svc.execute(auth,'suspend','user',{operationId:'a'}),{status:403});
 assert.equal(data.audit.length,0);
 assert.equal(data.outbox.length,0);
});
test('suspension, revocation and reactivation audit once per idempotency key; provider pending',async()=>{
 const {data,svc,auth}=setup();
 const results=await Promise.all([svc.execute(auth,'suspend','user',{operationId:'a'}),svc.execute(auth,'suspend','user',{operationId:'a'})]);
 assert.deepEqual(results[0],results[1]);
 assert.equal(results[0].providerSync,'pending');
 assert.equal(data.audit.length,1);
 assert.ok(data.accounts.user.sessionsRevokedAt);
 await assert.rejects(svc.execute(auth,'reactivate','user',{operationId:'a'}),{status:409});
 await svc.execute(auth,'reactivate','user',{operationId:'b'});
 await svc.execute(auth,'revoke','user',{operationId:'c'});
 assert.deepEqual(data.outbox.map(e=>e.kind),['account.suspend','account.reactivate','account.revoke']);
 assert.deepEqual(data.outbox.map(e=>e.revision),[1,2,3]);
});
test('deletion challenge bound to actor session/target, expires, requires explicit phrase and rechecks ownership',async()=>{
 const {data,svc,auth,advance}=setup();
 const expired=await svc.prepareDeletion(auth,'user');
 advance(120000);
 const cmd={operationId:'delete-1',confirmationId:expired.confirmationId,confirmationPhrase:'SUPPRIMER'};
 await assert.rejects(svc.execute(auth,'delete','user',cmd),{status:409});
 const challenge=await svc.prepareDeletion(auth,'user');
 cmd.confirmationId=challenge.confirmationId;
 await assert.rejects(svc.execute(auth,'delete','user',{...cmd,confirmationPhrase:'OK'}),{status:400});
 await assert.rejects(svc.execute({...auth,sessionId:'other'},'delete','user',cmd),{status:409});
 data.accounts.user.ownedOrganisationCount=1;
 await assert.rejects(svc.execute(auth,'delete','user',cmd),{status:403});
 data.accounts.user.ownedOrganisationCount=0;
 await svc.execute(auth,'delete','user',cmd);
 await svc.execute(auth,'delete','user',cmd);
 await assert.rejects(svc.execute(auth,'delete','user',{...cmd,operationId:'delete-2'}),{status:409});
 assert.equal(data.accounts.user.status,'deletion-pending');
 assert.equal(data.outbox.length,1);
 assert.equal(data.audit.filter(x=>x.action==='delete').length,1);
});
test('reset solicited by user only, provider sends to verified destination, uniform acknowledgement',async()=>{
 const sent=[];let allowed=true;
 const reset=createSelfReset({provider:{sendSelfResetToVerifiedDestination:async u=>sent.push(u)},rateLimit:async()=>allowed});
 await assert.rejects(reset({uid:'oper',audience:'admin-console'}),{status:401});
 assert.deepEqual(await reset({uid:'user',audience:'user-app'}),{status:'accepted'});
 allowed=false;
 assert.deepEqual(await reset({uid:'user',audience:'user-app'}),{status:'accepted'});
 assert.deepEqual(sent,['user']);
});
