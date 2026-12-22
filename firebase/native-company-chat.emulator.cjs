'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,getDoc,getDocs,query,limit,setDoc,writeBatch,serverTimestamp}=require('firebase/firestore');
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
