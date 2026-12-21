'use strict';
const {randomUUID}=require('node:crypto');
const MAX_MFA_AGE=5*60_000, CONFIRM_TTL=2*60_000;
const scopes=Object.freeze({revoke:'accounts.sessions.revoke',suspend:'accounts.suspend',reactivate:'accounts.reactivate',delete:'accounts.delete'});
class AccountError extends Error{constructor(status){super({400:'Requête invalide.',401:'Authentification requise.',403:'Action non autorisée.',404:'Compte indisponible.',409:'Conflit ou confirmation expirée.'}[status]);this.status=status;}}
const need=(condition,status)=>{if(!condition)throw new AccountError(status);};
const id=v=>{need(typeof v==='string'&&/^[\w-]{1,128}$/.test(v),400);return v;};
const protectedAccount=a=>Boolean(a?.isOperator||a?.isAdmin||a?.ownedOrganisationCount>0||a?.roles?.some(r=>['owner','admin','operator','super-admin'].includes(r)));

// store.transaction callback supplies audited, authoritative reads and atomic writes.
// Outbox consumers are separate; queued/revocation requested is not remote completion.
function createAccountLifecycle({store,now=Date.now,newId=randomUUID}){
 function admin(auth,action,at){
  need(auth?.uid&&auth?.sessionId,401);
  need(auth.audience==='admin-console'&&Array.isArray(auth.scopes)&&auth.scopes.includes(scopes[action]),403);
  need(Number.isSafeInteger(auth.mfaAt)&&auth.mfaAt<=at&&at-auth.mfaAt<=MAX_MFA_AGE,403);
  return {uid:id(auth.uid),session:id(auth.sessionId),scope:scopes[action]};
 }
 async function current(tx,actor,targetId){
  const operator=await tx.readAccount(actor.uid);
  need(operator?.status==='active'&&(operator.isOperator===true||operator.isAdmin===true)&&operator.adminScopes?.includes(actor.scope),403);
  need(targetId!==actor.uid,403);
  const target=await tx.readAccount(targetId);
  need(target,404);
  // Adapters must supply complete role/ownership information, never infer from UI.
  need(target.protectionChecked===true&&!protectedAccount(target),403);
  return target;
 }
 async function prepareDeletion(auth,targetUid){
  const at=now(),actor=admin(auth,'delete',at),targetId=id(targetUid);
  return store.transaction(async tx=>{
   const target=await current(tx,actor,targetId);
   need(['active','suspended'].includes(target.status),409);
   const confirmationId=id(newId());
   tx.createConfirmation({id:confirmationId,actorUid:actor.uid,actorSession:actor.session,targetId,expiresAt:at+CONFIRM_TTL,usedAt:null});
   tx.appendAudit({id:id(newId()),action:'delete.prepare',actorUid:actor.uid,targetId,at});
   return {confirmationId,targetId,expiresAt:at+CONFIRM_TTL,requiredPhrase:'SUPPRIMER'};
  });
 }
 async function execute(auth,action,targetUid,{operationId,confirmationId,confirmationPhrase}={}){
  need(Object.hasOwn(scopes,action),400);
  const at=now(),actor=admin(auth,action,at),targetId=id(targetUid),key=id(operationId);
  if(action==='delete'){need(confirmationPhrase==='SUPPRIMER',400);id(confirmationId);}
  return store.transaction(async tx=>{
   const target=await current(tx,actor,targetId);
   const prior=await tx.readOperation(actor.uid,key);
   if(prior){need(prior.action===action&&prior.targetId===targetId&&prior.confirmationId===(confirmationId??null),409);return prior.result;}
   need(['active','suspended'].includes(target.status),409);
   if(action==='suspend')need(target.status==='active',409);
   if(action==='reactivate')need(target.status==='suspended',409);
   if(action==='delete'){
    const c=await tx.readConfirmation(confirmationId);
    need(c&&c.actorUid===actor.uid&&c.actorSession===actor.session&&c.targetId===targetId&&c.expiresAt>at&&c.usedAt===null,409);
    tx.useConfirmation(confirmationId,at);
   }
   const next={suspend:'suspended',reactivate:'active',delete:'deletion-pending'}[action]??target.status;
   const eventId=id(newId());
   const revision=1+(target.lifecycleRevision??0);
   need(Number.isSafeInteger(revision)&&revision>0,409);
   const result={status:next,applied:true,providerSync:'pending'};
   tx.updateAccount(targetId,{status:next,lifecycleRevision:revision,...(['revoke','suspend','delete'].includes(action)?{sessionsRevokedAt:at}:{})});
   tx.appendAudit({id:eventId,actorUid:actor.uid,targetId,action,at,previousStatus:target.status,newStatus:next});
   tx.createOutbox({id:eventId,kind:'account.'+action,targetId,revision,requestedAt:at});
   tx.writeOperation(actor.uid,key,{action,targetId,confirmationId:confirmationId??null,result});
   return result;
  });
 }
 return {prepareDeletion,execute};
}
// Called by the user's authenticated recovery surface, NOT the admin console.
// No account lookup response, no reset link or token leaves the provider.
function createSelfReset({provider,rateLimit}){
 return async function requestReset(auth){
  need(auth?.uid&&auth.audience==='user-app',401);
  const uid=id(auth.uid);
  // Throttling precedes external side effects; adapter must derive the verified delivery destination.
  if(await rateLimit({uid,action:'password-reset'}))await provider.sendSelfResetToVerifiedDestination(uid);
  return {status:'accepted'};
 };
}
module.exports={createAccountLifecycle,createSelfReset,AccountError};
