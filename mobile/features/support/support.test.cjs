'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSupportApi,technicalContext,permittedContext,newId}=require('./support.cjs');
const s=x=>({stringValue:x}), ts=x=>({timestampValue:x});
const stamp='2026-12-21T08:20:00Z', root='projects/demo-frammanager/databases/(default)/documents';
const id='0'.repeat(32), next='1'.repeat(32), p='3'.repeat(32);
const ticketDoc=(owner='accountA',status='open',idArg=id)=>({name:root+'/frammanagerSupportTickets/'+idArg,
 fields:{ownerUid:s(owner),subject:s('Mon signalement'),status:s(status),createdAt:ts(stamp)}});
const messageDoc=(idArg=id,role='user',text='Écran bloqué')=>({name:root+'/frammanagerSupportTickets/'+id+'/messages/'+idArg,
 fields:{author:s(role),text:s(text),createdAt:ts(stamp)}});
const send=(data,status=200)=>({ok:status<400,status,json:async()=>data});

function device(responder){
 let uid='accountA',verified=true,calls=[];
 const auth={getCurrentUser:()=>uid?{uid,emailVerified:verified}:null,getIdToken:async()=>uid&&('fake-'+uid)};
 const api=createSupportApi({projectId:'demo-frammanager',auth,fetchImpl:async(url,opt)=>{
  const path=new URL(url).pathname.replace('/v1/'+root,'');
  const sent={path,method:opt.method,auth:opt.headers.Authorization,payload:opt.body&&JSON.parse(opt.body)};
  calls.push(sent);
  return responder(sent);
 }});
 return {api,calls,setUser:(value,isVerified=true)=>{uid=value;verified=isVerified;}};
}
test('contexte facultatif limité à quatre valeurs contrôlées sans route brute ni identifiant',()=>{
 assert.deepEqual(technicalContext('guide','1.0.6'),{route:'guide',version:'1.0.6',operation:'signalement',code:'non_classe'});
 assert.equal(technicalContext('organisations/privé','1.0.6'),null);
 assert.equal(technicalContext('guide','1.0.6+journal'),null);
 assert.equal(permittedContext({...technicalContext('guide','1.0.6'),trace:'ligne sensible'}),null);
 assert.match(newId(),/^[a-f0-9]{32}$/);
});
test('création atomique et fraîche : ticket propre, même ID premier message, débit exact',async()=>{
 const d=device(()=>send({}));
 assert.equal(await d.api.openTicket('accountA',id,{subject:' Mon signalement ',text:' Écran bloqué ',context:null}),id);
 const [call]=d.calls;
 assert.equal(call.auth,'Bearer fake-accountA');
 assert.equal(call.path,':commit');
 const [ticket,message,rate]=call.payload.writes;
 assert.equal(ticket.update.name,root+'/frammanagerSupportTickets/'+id);
 assert.deepEqual(ticket.update.fields,{ownerUid:s('accountA'),subject:s('Mon signalement'),status:s('open')});
 assert.deepEqual(ticket.currentDocument,{exists:false});
 assert.deepEqual(ticket.updateTransforms,[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]);
 assert.equal(message.update.name,root+'/frammanagerSupportTickets/'+id+'/messages/'+id);
 assert.deepEqual(message.update.fields,{author:s('user'),text:s('Écran bloqué')});
 assert.deepEqual(message.updateTransforms,ticket.updateTransforms);
 assert.deepEqual(message.currentDocument,{exists:false});
 assert.deepEqual(rate.update,{name:root+'/frammanagerSupportRate/accountA',fields:{ticketId:s(id),messageId:s(id)}});
 assert.deepEqual(rate.updateTransforms,[{fieldPath:'sentAt',setToServerValue:'REQUEST_TIME'}]);
 assert.equal(rate.currentDocument,undefined);
 await d.api.openTicket('accountA',id,{subject:'Mon sujet',text:'Message',context:technicalContext('parametres','1.0.6')});
 assert.deepEqual(Object.keys(d.calls[1].payload.writes[0].update.fields.context.mapValue.fields).sort(),['code','operation','route','version']);
});
test('réponse de support et listes bornées exclusivement au propriétaire',async()=>{
 const d=device(req=>{
  if(req.path===':runQuery'){
   const q=req.payload.structuredQuery;
   assert.deepEqual(q.where,{fieldFilter:{field:{fieldPath:'ownerUid'},op:'EQUAL',value:s('accountA')}});
   assert.ok(q.limit<=100);
   assert.deepEqual(q.startAt,{values:[{referenceValue:root+'/frammanagerSupportTickets/'+id}],before:false});
   return send([{document:ticketDoc()},{document:ticketDoc('accountB','open',p)}]);
  }
  if(req.path.endsWith(':runQuery')){
   const q=req.payload.structuredQuery;assert.equal(q.from[0].collectionId,'messages');assert.ok(q.limit<=100);
   return send([{document:messageDoc(next,'support','Message du support')},{document:messageDoc(id,'user')}]);
  }
  return send(ticketDoc('accountA','resolved'));
 });
 const list=await d.api.listTickets('accountA',id);
 assert.deepEqual(list.tickets.map(x=>x.id),[id]);
 const thread=await d.api.readTicket('accountA',id);
 assert.equal(thread.ticket.status,'resolved');
 assert.equal(thread.messages[0].text,'Message du support');
 assert.equal(thread.messages[1].author,'user');
});
test('même identité vérifiée pendant l’appel ; aucun transport sinon',async()=>{
 const d=device(()=>send({}));
 d.setUser('accountB');
 await assert.rejects(d.api.sendMessage('accountA',id,next,'Bonjour'),e=>e.code==='auth');
 d.setUser('accountA',false);
 await assert.rejects(d.api.listTickets('accountA'),e=>e.code==='auth');
 assert.equal(d.calls.length,0);
 let release,entered;
 const pending=new Promise(resolve=>{release=resolve;}), started=new Promise(resolve=>{entered=resolve;});
 const other=device(async()=>{entered();return pending;});
 const attempt=assert.rejects(other.api.readTicket('accountA',id),e=>e.code==='auth');
 await started;other.setUser('accountB');release(send(ticketDoc()));
 await attempt;assert.equal(other.calls.length,1);
});
test('répétition d’un message déjà reçu : ID stable, aucune deuxième écriture appliquée',async()=>{
 const d=device(req=>{
  if(req.method==='POST'){
   assert.equal(req.payload.writes[1].update.fields.messageId.stringValue,next);
   return send({error:{status:'ALREADY_EXISTS'}},409);
  }
  return send(messageDoc(next,'user','Réponse'));
 });
 assert.equal(await d.api.sendMessage('accountA',id,next,'Réponse'),next);
 assert.equal(d.calls.filter(x=>x.method==='POST').length,1);
 assert.equal(d.calls[1].path,'/frammanagerSupportTickets/'+id+'/messages/'+next);
});
