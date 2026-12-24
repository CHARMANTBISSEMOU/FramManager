'use strict';
const assert=require('node:assert/strict');
const {test,after}=require('node:test');
const adminRequire=require('node:module').createRequire(require('node:path').resolve(__dirname,'../admin-console/package.json'));
const {initializeApp,deleteApp}=adminRequire('firebase-admin/app');
const {getAuth}=adminRequire('firebase-admin/auth');
const {once}=require('node:events');
const {createFirebaseAdapter,cookieName}=require('../admin-console/firebase-adapter.cjs');
const {startServer}=require('../admin-console/local.cjs');
const {getFirestore,FieldPath}=adminRequire('firebase-admin/firestore');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createSupportApi,technicalContext}=require('../mobile/features/support/support.cjs');
const {queueSupportAlert,createSupportPushWorker}=require('../admin-console/support-push.cjs');
const {createSupportStore}=require('../admin-console/support-store.cjs');

const projectId='demo-frammanager';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!==projectId)
 throw new Error('Émulateurs locaux demo-frammanager requis.');
const app=initializeApp({projectId},'support-local');
const db=getFirestore(app);
const A='http://127.0.0.1:9099', F='http://127.0.0.1:8080';
const docRoot='projects/'+projectId+'/databases/(default)/documents', endpoint=F+'/v1/'+docRoot;
const tsField=x=>({fieldPath:x,setToServerValue:'REQUEST_TIME'});
const text=stringValue=>({stringValue});
const value=x=>({stringValue:x});
const client=()=>createFirebaseAuth({projectId,apiKey:'emulator-only',emulatorOrigin:A});
const pass='Fictif-pour-emulateur-76!';
const supportId='a'.repeat(32),otherTicket='b'.repeat(32),another='c'.repeat(32);
const ticketPath=id=>'frammanagerSupportTickets/'+id;
const msgPath=(tid,mid)=>ticketPath(tid)+'/messages/'+mid;
const ownerMark='x'.repeat(5);
function write(path,fields,ts,{create=true}={}){
 return {update:{name:docRoot+'/'+path,fields},...(create?{currentDocument:{exists:false}}:{}),...(ts?{updateTransforms:[tsField(ts)]}:{})};
}
function ticket(uid,id,s='open',context){
 return write(ticketPath(id),{ownerUid:text(uid),subject:text('Erreur de démonstration'),status:text(s),...(context?{context:{mapValue:{fields:context}}}:{})},'createdAt');
}
function message(tid,mid,author='user'){
 return write(msgPath(tid,mid),{author:text(author),text:text('Texte fictif ' + ownerMark)},'createdAt');
}
function rate(uid,tid,mid){
 return write('frammanagerSupportRate/'+uid,{ticketId:text(tid),messageId:text(mid)},'sentAt',{create:false});
}
async function customer(name,verified){
 const email=name+'@example.invalid';
 await getAuth(app).createUser({email,password:pass,emailVerified:verified});
 const a=client();await a.signIn(email,pass);
 return {uid:a.getCurrentUser().uid,token:await a.getIdToken(),auth:a};
}
async function req(token,path,body){
 return fetch(endpoint+path,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})}});
}
const commit=(person,writes)=>req(person.token,':commit',{writes});
const query=(token,uid)=>req(token,':runQuery',{structuredQuery:{
  from:[{collectionId:'frammanagerSupportTickets'}],
  ...(uid?{where:{fieldFilter:{field:{fieldPath:'ownerUid'},op:'EQUAL',value:value(uid)}}}:{}),limit:50,
}});
after(async()=>{await db.terminate();await deleteApp(app);});
test('ticket privé + premier message atomiques, refus inter-comptes et audit de la réponse',async()=>{
 const user=await customer('support-owner',true), stranger=await customer('support-other',true), unverified=await customer('support-pending',false);
 const context={route:text('guide'),version:text('1.0.6'),operation:text('signalement'),code:text('non_classe')};
 assert.equal((await commit(unverified,[ticket(unverified.uid,supportId),message(supportId,supportId),rate(unverified.uid,supportId,supportId)])).status,403);
 assert.equal((await commit(user,[ticket(user.uid,supportId),rate(user.uid,supportId,supportId)])).status,403);
 assert.equal((await commit(user,[ticket(user.uid,supportId,'open',{...context,raw:text('interdit')}),message(supportId,supportId),rate(user.uid,supportId,supportId)])).status,403);
 assert.equal((await commit(stranger,[ticket(user.uid,supportId),message(supportId,supportId),rate(stranger.uid,supportId,supportId)])).status,403);
 const mobile=createSupportApi({projectId,auth:user.auth,emulatorOrigin:F});
 const first={subject:'Erreur de démonstration',text:'Texte fictif '+ownerMark,context:technicalContext('guide','1.0.6')};
 assert.equal(await mobile.openTicket(user.uid,supportId,first),supportId);
 assert.equal(await mobile.openTicket(user.uid,supportId,first),supportId,'reprise idempotente après réponse incertaine');
 assert.equal((await mobile.listTickets(user.uid)).tickets[0].id,supportId);
 assert.equal((await commit(user,[ticket(user.uid,another),message(another,another),rate(user.uid,another,another)])).status,403,'débit serveur');
 assert.equal((await commit(stranger,[ticket(stranger.uid,otherTicket),message(otherTicket,otherTicket),rate(stranger.uid,otherTicket,otherTicket)])).status,200);
 assert.equal((await req(null,'/'+ticketPath(supportId))).status,403);
 assert.equal((await req(stranger.token,'/'+ticketPath(supportId))).status,403);
 assert.equal((await req(stranger.token,'/'+msgPath(supportId,supportId))).status,403);
 assert.equal((await req(user.token,'/'+ticketPath(supportId))).status,200);
 assert.equal((await query(user.token,stranger.uid)).status,403);
 assert.equal((await query(user.token)).status,403);
 const my=await query(user.token,user.uid);
 assert.equal(my.status,200,my.ok?'':await my.text());
 assert.equal((await my.json()).filter(x=>x.document).length,1);
 assert.equal((await req(user.token,'/'+ticketPath(supportId)+'/messages?pageSize=50')).status,200);
 assert.equal((await commit(user,[message(supportId,another,'support'),rate(user.uid,supportId,another)])).status,403);
 const adminUid='operateur-de-recette';
 await db.collection('frammanagerAdminGrants').doc(adminUid).set({uid:adminUid,role:'super-admin',active:true,expiresAt:new Date(Date.now()+120000),capabilities:['tickets','tickets.reply','tickets.manage','audit']});
 const store=createSupportStore(db,{queueReply:queueSupportAlert});
 assert.equal((await store.list({adminUid,status:'all',limit:1})).tickets.length,1);
 assert.equal((await store.list({adminUid,status:'open',limit:25})).tickets.length,2);
 const detail=await store.detail({adminUid,ticketId:supportId});
 assert.equal(detail.subject,'Erreur de démonstration');
 assert.equal(detail.context.route,'guide');
 assert.equal(detail.messages[0].author,'user');
 assert.equal('ownerUid' in detail,false);
 const origin='https://console.example.invalid';
 const now=()=>Date.now();
 const testAuth={
  verifySessionCookie:async (c,checkRevoked)=>{
   assert.equal(checkRevoked,true);
   if(c!=='recette-mfa')throw Error('unauthorized');
   return {uid:adminUid,frammanagerGlobalAdmin:true,auth_time:Math.floor(now()/1000)-1,exp:Math.floor(now()/1000)+300,firebase:{sign_in_second_factor:'totp'}};
  },
  verifyIdToken:async()=>{throw Error('not used in this test');},
  createSessionCookie:async()=>{throw Error('not used in this test');}
 };
 const server=startServer({adminApi:createFirebaseAdapter({auth:testAuth,db,sessionOrigin:origin,ticketStore:store,auditStore:{list:store.listAudit}})});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
 const adminBase='http://127.0.0.1:'+server.address().port+'/api/admin';
 const browserHeaders={cookie:cookieName+'=recette-mfa',origin,'Content-Type':'application/json'};
 assert.equal((await fetch(adminBase+'/tickets')).status,403);
 assert.equal((await fetch(adminBase+'/tickets',{headers:browserHeaders})).status,200);
 const readTicket=await fetch(adminBase+'/tickets/'+supportId,{headers:browserHeaders});
 assert.equal(readTicket.status,200);
 const browsed=(await readTicket.json()).ticket;
 assert.equal(browsed.context.code,'non_classe');
 assert.equal(browsed.id,supportId);
 assert.equal('ownerUid' in browsed,false);
 const reply={adminUid,ticketId:supportId,text:'Réponse de recette',requestId:'idem_b4c33122637a1214'};
 const body=JSON.stringify({text:reply.text,requestId:reply.requestId});
 const replyRoute=adminBase+'/tickets/'+supportId+'/replies';
 assert.equal((await fetch(replyRoute,{method:'POST',headers:{...browserHeaders,origin:'https://occulte.example.invalid'},body})).status,403);
 const response=await fetch(replyRoute,{method:'POST',headers:browserHeaders,body});
 assert.equal(response.status,201,response.ok?'':await response.text());
 assert.equal((await store.reply(reply)).kind,'duplicate');
 const pending=await db.collection('frammanagerSupportPushQueue').get();
 assert.equal(pending.size,1,'réponse et alerte atomiques, répétition sans doublon');
 const alertId=pending.docs[0].id, alertDoc=(await db.doc('users/'+user.uid+'/alerts/'+alertId).get()).data();
 assert.deepEqual(alertDoc,{recipientUid:user.uid,kind:'support-reply',ticketId:supportId});
 const seenPush=new Set();
 const worker=createSupportPushWorker({db,adminUid,notBefore:Date.now()-60000,documentId:FieldPath.documentId(),
  notifications:{dispatchAlert:async id=>{
   assert(!seenPush.has(id));seenPush.add(id);
   const event=(await db.collection('workspaceAlertEvents').doc(id).get()).data();
   const alert=(await db.doc('users/'+event.recipientUid+'/alerts/'+id).get()).data();
   assert(['support-new','support-reply'].includes(alert.kind));assert(!('text' in alert));
   return {accepted:1,skipped:0,unconfirmed:0};
  }}});
 assert.equal((await worker.poll()).accepted,3,'deux nouveaux tickets et une réponse, transport simulé');
 assert.equal((await worker.poll()).accepted,0);
 assert.equal((await store.reply({...reply,text:'Autre'})).kind,'conflict');
 assert.equal((await store.detail({adminUid,ticketId:supportId})).messages.length,2);
 const chat=await mobile.readTicket(user.uid,supportId);
 assert.equal(chat.messages.length,2);
 assert.equal(chat.messages.find(x=>x.author==='support').text,reply.text);
 const closed=await store.setStatus({adminUid,ticketId:supportId,status:'resolved',requestId:'idem_cfdb5432369a9941'});
 assert.equal(closed.ticket.status,'resolved');
 assert.equal((await mobile.readTicket(user.uid,supportId)).ticket.status,'resolved');
 assert.equal((await store.reply({...reply,requestId:'idem_3514aa7912c62640'})).kind,'conflict');
 const audit=await store.listAudit({adminUid,limit:25});
 assert.deepEqual(audit.events.map(x=>x.action),['ticket.resolve','ticket.reply']);
 assert(!JSON.stringify(audit).includes('Réponse de recette'));
 assert.equal((await req(user.token,'/frammanagerSupportAudit/'+audit.events[0].id)).status,403);
 await db.collection('frammanagerAdminGrants').doc(adminUid).update({active:false});
 assert.equal((await store.reply({...reply,requestId:'idem_84878456178bb680'})).kind,'denied');
 assert.equal((await fetch(adminBase+'/tickets',{headers:browserHeaders})).status,403);
 }finally{await new Promise(r=>server.close(r));}
});
