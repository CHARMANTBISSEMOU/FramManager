'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,getDoc,getDocs,query,limit,setDoc,writeBatch,serverTimestamp,Bytes,Timestamp}=require('firebase/firestore');
const projectId='demo-native-company-chat';
test('two company members exchange private immutable text; outsiders, spoofing and revocation denied',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Émulateur local requis');
 const rules=fs.readFileSync(__dirname+'/support-pilot.rules','utf8');
 const env=await initializeTestEnvironment({projectId,firestore:{rules,host:'127.0.0.1',port:8080}});
 try{
 const uidA='alice',uidB='bob',org='farm',room='organisations/'+org+'/conversations/company';
 const claims={email_verified:true},A=env.authenticatedContext(uidA,claims).firestore(),B=env.authenticatedContext(uidB,claims).firestore(),C=env.authenticatedContext('outside',claims).firestore(),U=env.authenticatedContext(uidA,{email_verified:false}).firestore(),anon=env.unauthenticatedContext().firestore();
 const seed=()=>env.withSecurityRulesDisabled(async ctx=>{
  const s=ctx.firestore();
  await setDoc(doc(s,'organisations/'+org),{active:true});
  await setDoc(doc(s,room),{scope:'organisation',nativeChatEnabled:true,nativeChatTitle:'Exploitation fictive'});
  for(const [uid,label] of [[uidA,'Alice'],[uidB,'Bob']]){
   await setDoc(doc(s,'organisations/'+org+'/members/'+uid),{active:true,chatLabel:label});
   await setDoc(doc(s,'users/'+uid+'/chatRooms/'+org),{active:true});
  }
 });
 await seed();
 const mid='a'.repeat(32),midB='b'.repeat(32);
 const post=(db,uid,label,id,text='Bonjour')=>{
  const batch=writeBatch(db);
  batch.set(doc(db,room+'/messages/'+id),{senderUid:uid,senderLabel:label,text,createdAt:serverTimestamp()});
  batch.set(doc(db,room+'/nativeChatRate/'+uid),{messageId:id,sentAt:serverTimestamp()});
  return batch.commit();
 };
 const inbox=db=>getDocs(query(collection(db,room+'/messages'),limit(40)));
 const dir=(db,uid)=>getDocs(query(collection(db,'users/'+uid+'/chatRooms'),limit(20)));
 assert.equal((await assertSucceeds(dir(A,uidA))).size,1);
 await assertFails(dir(A,uidB));
 await assertSucceeds(getDoc(doc(A,room)));await assertFails(getDoc(doc(C,room)));await assertFails(getDoc(doc(U,room)));await assertFails(getDoc(doc(anon,room)));
 await assertFails(post(C,uidA,'Alice',mid));
 await assertFails(post(A,uidA,'Bob',mid));
 await assertFails(post(A,uidA,'Alice',mid,'x'.repeat(2001)));
 await assertFails(setDoc(doc(A,room+'/messages/'+mid),{senderUid:uidA,senderLabel:'Alice',text:'Sans limite',createdAt:serverTimestamp()}));
 await assertSucceeds(post(A,uidA,'Alice',mid));
 const read=await assertSucceeds(inbox(B));assert.equal(read.docs[0].data().text,'Bonjour');
 await assertSucceeds(post(B,uidB,'Bob',midB,'Salut'));
 assert.equal((await assertSucceeds(inbox(A))).size,2);
 await assertFails(post(A,uidA,'Alice',midB,'Remplacement'));
 await assertFails(post(A,uidA,'Alice','c'.repeat(32),'Trop tôt'));
 await assertFails(inbox(C));await assertFails(inbox(U));await assertFails(inbox(anon));
 await assertFails(getDocs(query(collection(A,room+'/messages'),limit(41))));
 await assertFails(setDoc(doc(C,'users/outside/chatRooms/'+org),{active:true}));
 await assertFails(setDoc(doc(C,'organisations/'+org+'/members/outside'),{active:true,chatLabel:'Intrus'}));
 await assertFails(setDoc(doc(A,room),{scope:'organisation',nativeChatEnabled:true,nativeChatTitle:'Autre'}));
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'organisations/'+org+'/members/'+uidB),{active:false},{merge:true}));
 await assertFails(inbox(B));await assertFails(post(B,uidB,'Bob','c'.repeat(32)));
 assert.equal((await assertSucceeds(inbox(A))).size,2);
 }finally{await env.cleanup();}
});

test('PDF privé borné : écriture atomique, fichier illisible aux tiers, quota et révocation',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Émulateur local requis');
 const env=await initializeTestEnvironment({projectId:'demo-native-company-pdf',firestore:{rules:fs.readFileSync(__dirname+'/support-pilot.rules','utf8'),host:'127.0.0.1',port:8080}});
 try{
  const org='pdf-farm',room='organisations/'+org+'/conversations/company';
  const claims={email_verified:true},A=env.authenticatedContext('alice',claims).firestore(),B=env.authenticatedContext('bob',claims).firestore(),C=env.authenticatedContext('outside',claims).firestore();
  const base64=Buffer.from('%PDF-1.7\nRecette fictive\n%%EOF').toString('base64'),data=Bytes.fromBase64String(base64),n=Buffer.from(base64,'base64').length;
  const day=Timestamp.fromDate(new Date(new Date().toISOString().slice(0,10)+'T00:00:00Z'));
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();await setDoc(doc(db,'organisations/'+org),{active:true});
   await setDoc(doc(db,room),{scope:'organisation',nativeChatEnabled:true,nativeChatPdfEnabled:true,nativeChatTitle:'Entreprise fictive'});
   for(const [uid,label] of [['alice','Alice'],['bob','Bob']]){
    await setDoc(doc(db,'organisations/'+org+'/members/'+uid),{active:true,chatLabel:label});
    await setDoc(doc(db,'users/'+uid+'/chatRooms/'+org),{active:true});
   }
  });
  const pdf=(db,id,{size=n,bytes=data,count=1,name='Bilan.pdf',uid='alice',label='Alice'}={})=>{
   const batch=writeBatch(db);
   batch.set(doc(db,room+'/messages/'+id),{senderUid:uid,senderLabel:label,kind:'pdf',fileName:name,fileBytes:size,createdAt:serverTimestamp()});
   batch.set(doc(db,room+'/nativeChatFiles/'+id),{senderUid:uid,fileName:name,fileBytes:size,data:bytes,createdAt:serverTimestamp()});
   batch.set(doc(db,room+'/nativeChatRate/'+uid),{messageId:id,sentAt:serverTimestamp()});
   batch.set(doc(db,room+'/nativeChatFileRate/'+uid),{messageId:id,sentAt:serverTimestamp(),day,count});
   return batch.commit();
  };
  const mid='d'.repeat(32),tooBig='e'.repeat(32);
  await assertFails(pdf(C,mid));
  await assertFails(pdf(A,mid,{size:n+1}));
  await assertFails(pdf(A,tooBig,{size:491521,bytes:Bytes.fromUint8Array(new Uint8Array(491521))}));
  await assertFails(setDoc(doc(A,room+'/nativeChatFiles/'+mid),{senderUid:'alice',fileName:'Bilan.pdf',fileBytes:n,data,createdAt:serverTimestamp()}));
  await assertSucceeds(pdf(A,mid));
  const received=await assertSucceeds(getDoc(doc(B,room+'/nativeChatFiles/'+mid)));
  assert.equal(received.data().data.toBase64(),base64);
  const message=(await assertSucceeds(getDoc(doc(B,room+'/messages/'+mid)))).data();
  assert.equal(message.kind,'pdf');assert.equal(message.data,undefined);
  await assertFails(getDoc(doc(C,room+'/nativeChatFiles/'+mid)));
  await assertFails(getDocs(query(collection(B,room+'/nativeChatFiles'),limit(10))));
  await assertFails(setDoc(doc(B,room+'/nativeChatFiles/'+mid),{data},{merge:true}));
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();await setDoc(doc(db,room+'/nativeChatFileRate/alice'),{messageId:mid,sentAt:Timestamp.fromMillis(Date.now()-10000),day,count:5});
   await setDoc(doc(db,room+'/nativeChatRate/alice'),{messageId:mid,sentAt:Timestamp.fromMillis(Date.now()-10000)});
  });
  await assertFails(pdf(A,'f'.repeat(32),{count:6}));
  const batch=writeBatch(A),textId='c'.repeat(32);
  batch.set(doc(A,room+'/messages/'+textId),{senderUid:'alice',senderLabel:'Alice',text:'Le texte reste autorisé',createdAt:serverTimestamp()});
  batch.set(doc(A,room+'/nativeChatRate/alice'),{messageId:textId,sentAt:serverTimestamp()});
  await assertSucceeds(batch.commit());
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'organisations/'+org+'/members/bob'),{active:false},{merge:true}));
  await assertFails(getDoc(doc(B,room+'/nativeChatFiles/'+mid)));
 }finally{await env.cleanup();}
});

test('client mobile REST : PDF réellement écrit et relu via Auth et Firestore émulés',async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.GCLOUD_PROJECT!=='demo-frammanager')throw Error('Deux émulateurs locaux requis.');
 const adminRequire=require('node:module').createRequire(require('node:path').resolve(__dirname,'../admin-console/package.json'));
 const {initializeApp,deleteApp}=adminRequire('firebase-admin/app'),{getFirestore}=adminRequire('firebase-admin/firestore'),{getAuth}=adminRequire('firebase-admin/auth');
 const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs'),{createNativeChat}=require('../mobile/features/companyChat/native-chat.cjs');
 const projectId='demo-frammanager',app=initializeApp({projectId},'pdf-mobile-emulator'),admin=getAuth(app),db=getFirestore(app);
 const env=await initializeTestEnvironment({projectId,firestore:{rules:fs.readFileSync(__dirname+'/support-pilot.rules','utf8'),host:'127.0.0.1',port:8080}});
 try{
  const org='pdf-mobile-fixture',room='organisations/'+org+'/conversations/company',clients=new Map();
  await db.doc('organisations/'+org).set({active:true});
  await db.doc(room).set({scope:'organisation',nativeChatEnabled:true,nativeChatPdfEnabled:true,nativeChatTitle:'Entreprise PDF fictive'});
  for(const uid of ['pdf-alice','pdf-bob','pdf-outsider']){
   const email=uid+'@example.invalid',password='Fictif-pdf-recipe-513!';
   await admin.createUser({uid,email,password,emailVerified:true});
   const auth=createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:'http://127.0.0.1:9099'});
   await auth.signIn(email,password);clients.set(uid,createNativeChat({projectId,auth,emulatorOrigin:'http://127.0.0.1:8080'}));
   if(uid!=='pdf-outsider'){
    await db.doc('organisations/'+org+'/members/'+uid).set({active:true,chatLabel:uid});
    await db.doc('users/'+uid+'/chatRooms/'+org).set({active:true});
   }
  }
  const a=clients.get('pdf-alice'),b=clients.get('pdf-bob'),outsider=clients.get('pdf-outsider'),id='9'.repeat(32);
  const bytes=Buffer.from('%PDF-1.7\nFichier de recette mobile\n%%EOF'),file={name:'Bilan Janvier.pdf',base64:bytes.toString('base64'),size:bytes.length};
  assert.equal((await a.rooms()).find(r=>r.id===org).pdfEnabled,true);
  assert.equal(await a.sendPdf(org,id,file),id);
  assert.equal(await a.sendPdf(org,id,file),id);
  assert.equal((await b.messages(org)).find(m=>m.id===id).name,file.name);
  assert.deepEqual(await b.readPdf(org,id),{...file,uid:'pdf-alice'});
  await assert.rejects(outsider.readPdf(org,id),/accès refusé/);
  await db.doc('organisations/'+org+'/members/pdf-bob').update({active:false});
  await assert.rejects(b.readPdf(org,id),/accès refusé/);
  assert.equal((await db.collection(room+'/nativeChatFiles').get()).size,1);
 }finally{await db.terminate();await deleteApp(app);await env.cleanup();}
});
