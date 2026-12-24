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
test('clé IA depuis la session MFA : origine HTTPS fixe, secret uniquement dans le POST, fermeture et droits',async()=>{
 const calls=[],secret='fake-only-key-1234',origin='https://admin.example.invalid';
 const api=createNativeAdmin({projectId:'demo-frammanager',apiKey:'emulator-only',aiOrigin:origin,now:()=>1000,fetchImpl:async(url,req)=>{
  const body=req.body&&JSON.parse(req.body);calls.push({url,method:req.method,body,auth:req.headers.Authorization,redirect:req.redirect});
  const str=stringValue=>({stringValue});
  let out={};
  if(url.includes('signInWithPassword'))out={mfaPendingCredential:'pending',mfaInfo:[{totpInfo:{},mfaEnrollmentId:'a'}]};
  else if(url.includes('mfaSignIn:finalize'))out={idToken:'signed'};
  else if(url.includes('accounts:lookup'))out={users:[{localId:'test',emailVerified:true}]};
  else if(url.includes('frammanagerAdminGrants'))out={fields:{role:str('super-admin'),capabilities:{arrayValue:{values:['tickets','ai.keys','ai.keys.write'].map(str)}}}};
  else if(url.endsWith('/test'))out={models:[{id:'fixture-model',unexpected:secret}]};
  else if(req.method==='GET')out={keys:[{id,provider:'gemini',label:'Recette',active:false,unexpected:secret}]};
  return {ok:true,status:req.method==='DELETE'?204:200,json:async()=>out};
 }});
 await api.begin('test@example.invalid','fake');const caps=await api.finish('a','123456');assert.equal(caps.ai,true);assert.equal(caps.aiWrite,true);
 await api.aiAdd('gemini','Recette',secret);assert.equal(calls.at(-1).url,origin+'/v1/admin-native/ai/keys');assert.equal(calls.at(-1).body.apiKey,secret);
 assert.equal(calls.at(-1).redirect,'error');assert(!calls.at(-1).url.includes(secret));
 assert(!JSON.stringify(await api.aiList()).includes(secret));
 assert.deepEqual(await api.aiTest(id),['fixture-model']);await api.aiModel(id,'fixture-model');await api.aiActivate(id,true);await api.aiPurpose(id,'incidents');assert.equal(calls.at(-1).body.purpose,'incidents');await api.aiRemove(id);
 api.close();await assert.rejects(api.aiList(),/non autorisé/);
 const safe=require('./native-ai.cjs').safeOrigin;
 for(const x of ['http://example.com','https://example.com/','https://name@admin.example.com','https://127.0.0.1'])assert.equal(safe(x),null);
});
test('mode Firebase chiffré : aucune requête API externe, commande et reçu pending atomiques',async()=>{
 const {generateKeyPairSync,randomBytes}=require('node:crypto');
 const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const {createRelayDecryptor}=require('../../../admin-console/relay-crypto.cjs');
 const decryptor=createRelayDecryptor({privatePem:pair.privateKey,projectId:'demo-frammanager'});
 const calls=[],secret='fake-relay-key-789254';
 const api=createNativeAdmin({projectId:'demo-frammanager',apiKey:'emulator-only',aiOrigin:'https://must-not-use.example.invalid',relayPublicKey:pair.publicKey,relayRandom:async n=>new Uint8Array(randomBytes(n)),now:()=>1000,fetchImpl:async(url,req)=>{
  const body=req.body&&JSON.parse(req.body);calls.push({url,body,auth:req.headers.Authorization});
  const str=stringValue=>({stringValue});
  let out={};
  if(url.includes('signInWithPassword'))out={mfaPendingCredential:'pending',mfaInfo:[{totpInfo:{},mfaEnrollmentId:'a'}]};
  else if(url.includes('mfaSignIn:finalize'))out={idToken:'signed'};
  else if(url.includes('accounts:lookup'))out={users:[{localId:'test',emailVerified:true}]};
  else if(url.includes('frammanagerAdminGrants'))out={fields:{role:str('super-admin'),capabilities:{arrayValue:{values:['tickets','ai.keys','ai.keys.write'].map(str)}}}};
  else if(url.includes('frammanagerAdminAiRelayProjection'))return {ok:false,status:404,json:async()=>({})};
  else if(url.includes(':runQuery'))out=[];
  return {ok:true,status:200,json:async()=>out};
 }});
 await api.begin('test@example.invalid','fake');assert.equal((await api.finish('a','123456')).aiRelay,true);
 const rid=await api.aiAdd('gemini','Recette',secret);assert.match(rid,/^[a-f0-9]{32}$/);
 const writes=calls.at(-1).body.writes;assert.equal(writes.length,2);assert.match(writes[0].update.name,/aiRelayRequests/);assert.match(writes[1].update.name,/receipts/);
 const f=writes[0].update.fields,box=Object.fromEntries(Object.entries(f).map(([k,v])=>[k,k==='v'?Number(v.integerValue):v.stringValue]));
 assert.equal(decryptor.open(box,'test',rid).params.apiKey,secret);
 assert.equal(writes[1].update.fields.status.stringValue,'pending');assert(!JSON.stringify(writes).includes(secret));
 assert.deepEqual(await api.aiList(),[]);assert.deepEqual(await api.aiReceipts(),[]);
 assert(calls.every(x=>!x.url.includes('must-not-use')));
 api.close();await assert.rejects(api.aiAdd('gemini','Recette',secret));
});

test('Mode Spark à deux comptes : approbation atomique, aucun droit IA, aucun accès avant confirmation',async()=>{
 const now=Date.now(),authTime=Math.floor(now/1000),calls=[],epoch='e'.repeat(32);
 const token=uid=>'x.'+Buffer.from(JSON.stringify({auth_time:authTime,sub:uid})).toString('base64url')+'.x';
 const primaryToken=token('primary'),secondToken=token('second');
 let sessionDoc=null;
 const sf=stringValue=>({stringValue});
 const av=createNativeAdmin({projectId:'demo-frammanager',apiKey:'only-emulator',now:()=>now,fetchImpl:async(url,req)=>{
  const data=req.body?JSON.parse(req.body):null,auth=req.headers.Authorization;calls.push({url,auth});
  let out={},ok=true;
  if(url.includes('signInWithPassword'))out={idToken:data.email==='primary@example.invalid'?primaryToken:secondToken};
  else if(url.includes('accounts:lookup')){const primary=data.idToken===primaryToken;out={users:[{localId:primary?'primary':'second',email:primary?'primary@example.invalid':'second@example.invalid',emailVerified:true}]};}
  else if(url.includes('frammanagerAdminPairs'))out={fields:{primaryUid:sf('primary'),primaryEmail:sf('primary@example.invalid'),approverUid:sf('second'),approverEmail:sf('second@example.invalid'),active:{booleanValue:true},epoch:sf(epoch)}};
  else if(url.includes(':commit')){if(data.writes[0].update.fields.stage?.stringValue==='pending'){
    assert.equal(auth,'Bearer '+primaryToken);sessionDoc={fields:data.writes[0].update.fields,updateTime:'2026-12-24T00:00:00Z'};
   }else{assert.equal(auth,'Bearer '+secondToken);assert.equal(data.writes[0].currentDocument.updateTime,sessionDoc.updateTime);sessionDoc.fields={...sessionDoc.fields,...data.writes[0].update.fields};}}
  else if(url.includes('frammanagerAdminPairSessions'))out=sessionDoc;
  else if(url.includes(':runQuery'))out=[];
  return {ok,json:async()=>out};
 }});
 assert.deepEqual(await av.beginPair('primary@example.invalid','fictive1'),{email:'second@example.invalid'});
 await assert.rejects(av.list(),/Reconnectez/);
 assert.equal(calls.filter(c=>c.url.includes(':runQuery')).length,0);
 // Begin again, since an attempted privileged call deliberately closed the session.
 await av.beginPair('primary@example.invalid','fictive1');
 const caps=await av.finishPair('fictive2');
 assert.equal(caps.paired,true);assert.equal(caps.ai,false);assert.equal(caps.directory,false);
 assert.deepEqual(await av.list(),[]);
 await assert.rejects(av.controlState('directory'),/non autorisé/);
 av.close();await assert.rejects(av.list(),/Reconnectez/);
});

test('Créer une identité de confirmation n’accorde aucun privilège et ne touche pas la sauvegarde',async()=>{
 const calls=[],token='fixture-created-by-firebase';
 const api=createNativeAdmin({projectId:'demo-frammanager',apiKey:'fake-only',fetchImpl:async(url,req)=>{
  const body=JSON.parse(req.body);calls.push({url,body});
  if(url.includes('accounts:signUp'))return {ok:true,json:async()=>({idToken:token})};
  if(url.includes('accounts:lookup'))return {ok:true,json:async()=>({users:[{localId:'confirmation',email:'second@example.invalid',emailVerified:false}]})};
  if(url.includes('accounts:sendOobCode')){assert.equal(body.requestType,'VERIFY_EMAIL');assert.equal(body.idToken,token);return {ok:true,json:async()=>({})};}
  throw Error('Transport non autorisé');
 }});
 assert.deepEqual(await api.setupConfirmationAccount('second@example.invalid','separate-test-password','create'),{email:'second@example.invalid',verified:false});
 assert.equal(calls.length,3);
 assert(calls.every(c=>c.url.includes('identitytoolkit.googleapis.com')));
 await assert.rejects(api.list(),/Reconnectez/);
});

test('Le compte épinglé accepte uniquement un 404 Firestore autorisé et demande le second e-mail',async()=>{
 const now=Date.now(),at=Math.floor(now/1000),tk=uid=>'x.'+Buffer.from(JSON.stringify({auth_time:at,sub:uid})).toString('base64url')+'.x',p=tk('primary'),s=tk('second');
 let d=null,denied=true,requests=0;
 const sf=stringValue=>({stringValue});
 const api=createNativeAdmin({projectId:'demo-frammanager',apiKey:'fake-only',now:()=>now,fetchImpl:async(url,r)=>{
  let body=r.body&&JSON.parse(r.body),out={},status=200;
  if(url.includes('signInWithPassword'))out={idToken:body.email==='p@example.invalid'?p:s};
  else if(url.includes('accounts:lookup'))out={users:[{localId:body.idToken===p?'primary':'second',email:body.idToken===p?'p@example.invalid':'s@example.invalid',emailVerified:true}]};
  else if(url.includes('frammanagerAdminPairs'))status=denied?403:404;
  else if(url.includes(':commit')){requests++;if(body.writes[0].update.fields.stage.stringValue==='pending')d={fields:body.writes[0].update.fields,updateTime:'fixture'};else d.fields={...d.fields,...body.writes[0].update.fields};}
  else if(url.includes('frammanagerAdminPairSessions'))out=d;
  else if(url.includes(':runQuery'))out=[];
  return {ok:status===200,status,json:async()=>out};
 }});
 await assert.rejects(api.beginPair('p@example.invalid','test'));assert.equal(requests,0);
 denied=false;assert.deepEqual(await api.beginPair('p@example.invalid','test'),{email:null,pinned:true});
 await assert.rejects(api.finishPair('test','p@example.invalid'));
 assert.equal((await api.finishPair('test','s@example.invalid')).paired,true);
 assert.equal(requests,2);assert.deepEqual(await api.list(),[]);
});

test('Double vérification une fois : stockage séparé, reprise, renouvellement et révocation',async()=>{
 const initial=Date.now();let clock=initial,stored=null,remote=null,revoked=false,refreshCount=0,signIns=0,offline=false;
 const at=Math.floor(initial/1000),token=uid=>'x.'+Buffer.from(JSON.stringify({auth_time:at,sub:uid})).toString('base64url')+'.x';
 const p=token('primary'),q=token('second'),sf=stringValue=>({stringValue});
 const sessionStore={read:async()=>stored,write:async v=>{stored=v;},clear:async()=>{stored=null;}};
 const fetchImpl=async(url,r)=>{
  if(offline)throw Error('offline');
  const ok=(data,status=200)=>({ok:status<300,status,json:async()=>data});
  if(url.includes('securetoken.googleapis.com')){
   assert.equal(new URLSearchParams(r.body).get('refresh_token'),'primary-refresh');refreshCount++;
   return ok({id_token:p,user_id:'primary',project_id:'demo-frammanager',refresh_token:'primary-refresh',expires_in:3600});
  }
  const body=r.body&&JSON.parse(r.body);
  if(url.includes('signInWithPassword')){signIns++;return ok({idToken:body.email==='p@example.invalid'?p:q,refreshToken:body.email==='p@example.invalid'?'primary-refresh':'secondary-ref',expiresIn:3600});}
  if(url.includes('accounts:lookup'))return ok({users:[{localId:body.idToken===p?'primary':'second',email:body.idToken===p?'p@example.invalid':'s@example.invalid',emailVerified:true}]});
  if(url.includes('frammanagerAdminPairs'))return ok({},404);
  if(url.includes(':commit')){const f=body.writes[0].update.fields;
   if(f.stage?.stringValue==='pending')remote={fields:f,updateTime:'fixture'};
   else remote.fields={...remote.fields,...f};return ok({});
  }
  if(revoked)return ok({},403);
  if(url.includes('frammanagerAdminPairSessions'))return ok(remote);
  if(url.includes(':runQuery')){assert.equal(remote.fields.stage.stringValue,'approved');return ok([]);}
  throw Error('Unexpected request');
 };
 const newApi=()=>createNativeAdmin({projectId:'demo-frammanager',apiKey:'fake-only',now:()=>clock,fetchImpl,sessionStore});
 let api=newApi();await api.beginPair('p@example.invalid','primary-password');assert.equal((await api.finishPair('secondary-password','s@example.invalid')).persistent,true);
 assert(stored);assert(!stored.includes('password'));assert(!stored.includes('secondary-ref'));assert(!stored.includes(p));
 api.close();clock+=10*60000;api=newApi();
 assert.equal((await api.restore()).persistent,true);assert.equal(signIns,2);assert.equal(refreshCount,1);assert.deepEqual(await api.list(),[]);
 clock+=3600000;assert.deepEqual(await api.list(),[]);assert.equal(refreshCount,2);
 api.close();offline=true;api=newApi();await assert.rejects(api.restore(),/session est conservée/);assert(stored);
 offline=false;assert.equal((await api.restore()).persistent,true);await api.signOut();assert.equal(stored,null);assert.equal(remote.fields.stage.stringValue,'revoked');assert.equal(await newApi().restore(),null);
 // A removed grant cannot be recovered from the local refresh credential.
 remote.fields.stage=sf('approved');stored=JSON.stringify({version:1,projectId:'demo-frammanager',uid:'primary',authTime:at,nonce:remote.fields.nonce.stringValue,grantEpoch:'0'.repeat(32),refreshToken:'primary-refresh'});
 revoked=true;assert.equal(await newApi().restore(),null);assert.equal(stored,null);
});
