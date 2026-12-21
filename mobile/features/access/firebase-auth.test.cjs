'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth,RESET,INVALID}=require('./firebase-auth.cjs');
const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
const cfg=(fetchImpl,now)=>({projectId:'demo-frammanager',apiKey:'demo',fetchImpl,now});
test('message de réinitialisation identique pour connu, inconnu et désactivé',async()=>{
 for(const status of [null,'EMAIL_NOT_FOUND','USER_DISABLED','TOO_MANY_ATTEMPTS_TRY_LATER']){
  const a=createFirebaseAuth(cfg(async(url,opt)=>{
   assert.match(url,/accounts:sendOobCode/);
   assert.deepEqual(JSON.parse(opt.body),{requestType:'PASSWORD_RESET',email:'qa@example.invalid'});
   return status?response({error:{message:status}},400):response({});
  }));
  assert.equal(await a.requestPasswordReset(' qa@example.invalid '),RESET);
 }
});
test('connexion incorrecte n’indique pas si le compte existe',async()=>{
 for(const code of ['EMAIL_NOT_FOUND','INVALID_PASSWORD','USER_DISABLED']){
  const a=createFirebaseAuth(cfg(async()=>response({error:{message:code}},400)));
  await assert.rejects(a.signIn('qa@example.invalid','password'),e=>e.message===INVALID);
 }
});
test('compte Firebase vérifié, renouvellement dédupliqué, jetons non exposés et déconnexion',async()=>{
 let now=0,refresh=0;
 const a=createFirebaseAuth(cfg(async(url,opt)=>{
  if(url.includes('signInWithPassword'))return response({localId:'u',idToken:'old',refreshToken:'r',expiresIn:'3600'});
  if(url.includes('lookup'))return response({users:[{localId:'u',email:'qa@example.invalid',emailVerified:true}]});
  if(url.includes('sendOobCode')){assert.deepEqual(JSON.parse(opt.body),{requestType:'VERIFY_EMAIL',idToken:'old'});return response({});}
  refresh++;return response({user_id:'u',id_token:'new',refresh_token:'r2',expires_in:3600,project_id:'demo-frammanager'});
 },()=>now));
 assert.deepEqual(await a.signIn('qa@example.invalid','password'),{uid:'u',email:'qa@example.invalid',emailVerified:true});
 await a.sendVerification();now=3700000;
 assert.deepEqual(await Promise.all([a.getIdToken(),a.getIdToken()]),['new','new']);
 assert.equal(refresh,1);a.signOut();assert.equal(a.getCurrentUser(),null);assert.equal(await a.getIdToken(),null);
});
