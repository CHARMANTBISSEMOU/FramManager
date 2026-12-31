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
test('un seul premier lien par compte et aucun renvoi avant la fin de l’attente',async()=>{
 const {VERIFY_WAIT,VERIFY_SENT,VERIFY_COOLDOWN_MS}=require('./firebase-auth.cjs');
 let now=0, sends=0;
 let release, entered;
 const started=new Promise(resolve=>{entered=resolve;});
 const pending=new Promise(resolve=>{release=resolve;});
 const a=createFirebaseAuth(cfg(async(url,opt)=>{
  const payload=JSON.parse(opt.body);
  if(url.includes('accounts:signUp')||url.includes('accounts:signInWithPassword')){
   const localId=payload.email.startsWith('qa@')?'u':'v';
   return response({localId,idToken:localId+'-id',refreshToken:localId+'-r',expiresIn:3600});
  }
  if(url.includes('accounts:lookup'))return response({users:[{localId:payload.idToken[0],emailVerified:false}]});
  assert.match(url,/accounts:sendOobCode/);
  assert.equal(payload.requestType,'VERIFY_EMAIL');
  sends++;
  if(sends===1){entered();await pending;}
  return response({});
 },()=>now));
 await a.signUp('qa@example.invalid','Fictif-test-782!');
 const first=a.sendVerification();await started;
 assert.equal(a.verificationState().pending,true);
 await assert.rejects(a.sendVerification(),e=>e.message===VERIFY_WAIT);
 assert.equal(sends,1);release();assert.equal(await first,VERIFY_SENT);
 assert.equal(a.verificationState().availableAt,VERIFY_COOLDOWN_MS);
 a.signOut();await a.signIn('qa@example.invalid','Fictif-test-782!');
 await assert.rejects(a.sendVerification(),e=>e.message===VERIFY_WAIT);
 assert.equal(sends,1);
 await a.signIn('other@example.invalid','Fictif-test-782!');
 assert.equal(a.verificationState().availableAt,0);
 await a.signIn('qa@example.invalid','Fictif-test-782!');
 now=VERIFY_COOLDOWN_MS+1;
 assert.equal(await a.sendVerification(),VERIFY_SENT);
 assert.equal(sends,2);
});
test('limite Firebase : message honnête et aucun renvoi silencieux',async()=>{
 const {VERIFY_THROTTLED,VERIFY_WAIT,VERIFY_THROTTLE_MS}=require('./firebase-auth.cjs');
 for(const [status,code] of [[429,'RESOURCE_EXHAUSTED'],[400,'TOO_MANY_ATTEMPTS_TRY_LATER'],[400,'QUOTA_EXCEEDED']]){
  let sends=0,now=100;
  const a=createFirebaseAuth(cfg(async(url)=>{
   if(url.includes('signUp'))return response({localId:'u',idToken:'id',refreshToken:'r',expiresIn:3600});
   if(url.includes('lookup'))return response({users:[{localId:'u',emailVerified:false}]});
   sends++;
   return response({error:{message:code}},status);
  },()=>now));
  await a.signUp('qa@example.invalid','Fictif-test-782!');
  await assert.rejects(a.sendVerification(),e=>e.message===VERIFY_THROTTLED);
  assert.equal(a.verificationState().availableAt,100+VERIFY_THROTTLE_MS);
  now+=60001;
  await assert.rejects(a.sendVerification(),e=>e.message===VERIFY_WAIT);
  assert.equal(sends,1);
 }
});
test('vérifier une adresse ne renvoie pas de mail et renouvelle le jeton avant la sauvegarde',async()=>{
 let providerVerified=false, refresh=0, emitted=0;
 const a=createFirebaseAuth(cfg(async(url,opt)=>{
  if(url.includes('signUp'))return response({localId:'u',idToken:'old',refreshToken:'r',expiresIn:'3600'});
  if(url.includes('lookup'))return response({users:[{localId:'u',email:'qa@example.invalid',emailVerified:providerVerified}]});
  assert.match(url,/securetoken[.]googleapis[.]com/);
  assert.equal(a.getCurrentUser().emailVerified,false);
  refresh++;return response({user_id:'u',id_token:'new',refresh_token:'r2',expires_in:3600,project_id:'demo-frammanager'});
 },()=>0));
 await a.signUp('qa@example.invalid','Fictif-test-782!');
 assert.equal(await a.recheckVerification(),false);assert.equal(refresh,0);
 a.subscribe(()=>emitted++);
 providerVerified=true;
 assert.equal(await a.recheckVerification(),true);
 assert.deepEqual(a.getCurrentUser(),{uid:'u',email:'qa@example.invalid',emailVerified:true});
 assert.equal(await a.getIdToken(),'new');
 assert.equal(refresh,1);assert.equal(emitted,1);
});
test('la vérification ne réutilise pas un renouvellement lancé avant la confirmation',async()=>{
 let lookups=0,refreshes=0,releaseLookup,lookupReached,releaseRefresh,refreshReached;
 const lookupPending=new Promise(resolve=>{releaseLookup=resolve;});
 const checking=new Promise(resolve=>{lookupReached=resolve;});
 const refreshPending=new Promise(resolve=>{releaseRefresh=resolve;});
 const oldRefreshing=new Promise(resolve=>{refreshReached=resolve;});
 const a=createFirebaseAuth(cfg(async(url)=>{
  if(url.includes('signUp'))return response({localId:'u',idToken:'old',refreshToken:'r',expiresIn:3600});
  if(url.includes('lookup')){
   if(++lookups===1)return response({users:[{localId:'u',emailVerified:false}]});
   lookupReached();await lookupPending;
   return response({users:[{localId:'u',emailVerified:true}]});
  }
  assert.match(url,/securetoken[.]googleapis[.]com/);
  const n=++refreshes;
  if(n===1){refreshReached();await refreshPending;}
  return response({user_id:'u',id_token:'auth-'+n,refresh_token:'r'+n,expires_in:3600,project_id:'demo-frammanager'});
 },()=>0));
 await a.signUp('qa@example.invalid','Fictif-test-782!');
 const verify=a.recheckVerification();await checking;
 const prior=a.getIdToken({force:true});await oldRefreshing;
 releaseLookup();releaseRefresh();
 assert.equal(await prior,'auth-1');
 assert.equal(await verify,true);
 assert.equal(await a.getIdToken(),'auth-2');
 assert.equal(refreshes,2);
});
const pending={localId:'same-uid',mfaPendingCredential:'pending-secret-test',mfaInfo:[
 {mfaEnrollmentId:'sms',phoneInfo:'+000dummy'},
 {mfaEnrollmentId:'auth1',totpInfo:{}},{mfaEnrollmentId:'auth2',totpInfo:{}}
]};
test('TOTP réel via REST v2 : aucun jeton avant finalisation, même UID et accès au coffre privé',async()=>{
 const {createFirestoreBackup}=require('../cloudBackup/firestore.cjs');
 const calls=[];
 const a=createFirebaseAuth(cfg(async(url,opt)=>{
  calls.push({url,body:JSON.parse(opt.body)});
  if(url.includes('signInWithPassword'))return response(pending);
  if(url.includes('/v2/accounts/mfaSignIn:finalize')){
   assert.deepEqual(JSON.parse(opt.body),{mfaPendingCredential:pending.mfaPendingCredential,mfaEnrollmentId:'auth2',totpVerificationInfo:{verificationCode:'012345'}});
   return response({idToken:'id-final',refreshToken:'refresh-final'});
  }
  assert.match(url,/accounts:lookup/);
  assert.equal(JSON.parse(opt.body).idToken,'id-final');
  return response({users:[{localId:'same-uid',email:'qa@example.invalid',emailVerified:true}]});
 }));
 assert.equal(await a.signIn('qa@example.invalid','test-pass'),null);
 assert.equal(await a.getIdToken(),null);
 const challenge=a.mfaChallenge();assert.equal(challenge.required,true);
 assert.deepEqual(challenge.factors,[{index:0,label:'Authentificateur 1'},{index:1,label:'Authentificateur 2'}]);
 assert.ok(!JSON.stringify(challenge).includes('secret'));assert.ok(!JSON.stringify(challenge).includes('auth2'));
 assert.deepEqual(await a.finalizeMfa(1,'012345'),{uid:'same-uid',email:'qa@example.invalid',emailVerified:true});
 assert.equal(a.mfaChallenge(),null);
 const model=require('../cloudBackup/model.cjs'), access=require('./model.cjs');
 const {createLocalProfile}=require('./local-profile.cjs');
 let snapshot=createLocalProfile(access.initialState(),'local-qa-test-long','Test');
 snapshot=access.createCompany(snapshot,{id:'test-company',name:'Test company',registered:'Décembre 2026'});
 snapshot=access.createFarm(snapshot,'test-company',{id:'farm',name:'Test farm'});
 snapshot=access.createBand(snapshot,'test-company','farm',{id:'band',name:'Test band',arrivalDate:'2026-12-01',received:250,type:'Chair'});
 const packed=model.pack(snapshot);
 const backup=createFirestoreBackup({projectId:'demo-frammanager',auth:a,fetchImpl:async(url,opt)=>{
  assert.match(url,/backupVaults\/same-uid(?:\/pieces\/p00)?$/);assert.equal(opt.headers.Authorization,'Bearer id-final');
  if(url.endsWith('/pieces/p00'))return response({fields:{revision:{integerValue:'2'},index:{integerValue:'0'},body:{stringValue:packed.parts[0]}}});
  return response({fields:{revision:{integerValue:'2'},count:{integerValue:'1'},format:{integerValue:'1'},localFiles:{integerValue:'0'},savedAt:{stringValue:'2026-12-01T00:00:00Z'}},updateTime:'2026-12-01T00:00:00Z'});
 }});
 assert.equal((await backup.status()).revision,2);
 const copy=await backup.read('same-uid');
 const restored=model.restoreOnEmpty(access.initialState(),copy.state,copy.meta);
 assert.equal(restored.organisations[0].farms[0].bands[0].received,250);
 assert.equal(model.backupMeta(restored,'same-uid'),2);
});
test('mauvais code, limite locale, expiration, annulation et absence de second facteur TOTP',async()=>{
 let now=0,finalizations=0;
 const a=createFirebaseAuth(cfg(async(url)=>{
  if(url.includes('signInWithPassword'))return response(pending);
  finalizations++;return response({error:{message:'INVALID_TOTP_CODE'}},400);
 },()=>now));
 await a.signIn('qa@example.invalid','test-pass');
 await assert.rejects(a.finalizeMfa(0,'abc'),/six chiffres/);
 assert.equal(finalizations,0);
 await assert.rejects(a.finalizeMfa(0,'123456'),/Code incorrect/);
 assert.equal(a.getCurrentUser(),null);assert.ok(a.mfaChallenge());
 now=300001;await assert.rejects(a.finalizeMfa(0,'123456'),/expiré/);
 assert.equal(finalizations,1);
 await a.signIn('qa@example.invalid','test-pass');a.cancelMfa();
 await assert.rejects(a.finalizeMfa(0,'123456'),/expiré/);
 assert.equal(a.mfaChallenge(),null);
 await a.signIn('qa@example.invalid','test-pass');
 for(let n=0;n<5;n++)await assert.rejects(a.finalizeMfa(0,'123456'));
 assert.equal(a.mfaChallenge(),null);
 const sms=createFirebaseAuth(cfg(async()=>response({...pending,mfaInfo:[pending.mfaInfo[0]]})));
 await assert.rejects(sms.signIn('qa@example.invalid','test-pass'),/non prise en charge/);
 assert.equal(await sms.getIdToken(),null);
});
test('pas de double finalisation; déconnexion/annulation en cours invalide le résultat tardif',async()=>{
 let entered,release;const started=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
 const a=createFirebaseAuth(cfg(async(url)=>{
  if(url.includes('signInWithPassword'))return response(pending);
  if(url.includes('finalize')){entered();await hold;return response({idToken:'id-final',refreshToken:'refresh-final'});}
  throw Error('lookup interdit après annulation');
 }));
 await a.signIn('qa@example.invalid','test-pass');
 const first=a.finalizeMfa(0,'123456');await started;
 await assert.rejects(a.finalizeMfa(0,'123456'),/déjà en cours/);
 a.signOut();release();await assert.rejects(first,/expiré/);assert.equal(a.getCurrentUser(),null);
});
test('lookup après TOTP doit confirmer le même compte; la réponse seule ne suffit jamais',async()=>{
 for(const verified of [{localId:'other',email:'qa@example.invalid',emailVerified:true},
  {localId:'same-uid',email:'other@example.invalid',emailVerified:true},
  {localId:'same-uid',email:'qa@example.invalid',emailVerified:false}]){
  const a=createFirebaseAuth(cfg(async(url)=>{
   if(url.includes('signInWithPassword'))return response(pending);
   if(url.includes('finalize'))return response({idToken:'wrong-id',refreshToken:'r'});
   return response({users:[verified]});
  }));
  await a.signIn('qa@example.invalid','test-pass');
  await assert.rejects(a.finalizeMfa(0,'123456'),/ne correspond pas/);
  assert.equal(await a.getIdToken(),null);
 }
});

function memorySecureStore(initial=null){
 let value=initial;
 return {read:async()=>value,write:async data=>{value=data;},clear:async()=>{value=null;},snapshot:()=>value};
}
function sessionBackend({uid='u',project='demo-frammanager',offline=false,revoked=false}={}){
 let count=0;
 const handler=async(url,opt)=>{
  if(url.includes('signInWithPassword'))return response({localId:uid,idToken:'id-login',refreshToken:'first',expiresIn:3600});
  if(url.includes('securetoken')){
   if(offline)throw Error('offline');
   if(revoked)return response({error:{message:'INVALID_REFRESH_TOKEN'}},400);
   count++;return response({user_id:uid,project_id:project,id_token:'new-'+count,refresh_token:'rotated-'+count,expires_in:3600});
  }
  assert.match(url,/accounts:lookup/);
  return response({users:[{localId:uid,email:'qa@example.invalid',emailVerified:true}]});
 };
 return {handler,count:()=>count};
}
test('fermeture du processus : restauration par jeton de renouvellement, sans mot de passe ni jeton ID en stockage',async()=>{
 const store=memorySecureStore(),backend=sessionBackend();
 const config={...cfg(backend.handler),sessionStore:store};
 const original=createFirebaseAuth(config);
 await original.signIn('qa@example.invalid','secret-password');
 const packed=JSON.parse(store.snapshot());
 assert.deepEqual(packed,{version:1,projectId:'demo-frammanager',uid:'u',refreshToken:'first'});
 const next=createFirebaseAuth(config);
 assert.equal(next.getCurrentUser(),null);
 assert.deepEqual(await next.restoreSession(),{uid:'u',email:'qa@example.invalid',emailVerified:true});
 assert.equal(await next.getIdToken(),'new-1');
 assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotated-1');
 await next.signOut();
 assert.equal(store.snapshot(),null);
 assert.equal(await createFirebaseAuth(config).restoreSession(),null);
});
test('hors ligne au redémarrage : pas de faux utilisateur vérifié, pas de perte de jeton, reprise réseau',async()=>{
 const store=memorySecureStore(JSON.stringify({version:1,projectId:'demo-frammanager',uid:'u',refreshToken:'first'}));
 let offline=true;
 const backend=sessionBackend();
 const auth=createFirebaseAuth({...cfg((url,opt)=>offline?Promise.reject(Error('offline')):backend.handler(url,opt)),sessionStore:store});
 assert.equal(await auth.restoreSession(),null);
 assert.equal(auth.sessionRecoveryState(),'offline');
 assert.equal(auth.getCurrentUser(),null);
 assert.equal(auth.getOfflineUid(),'u');
 assert.equal(JSON.parse(store.snapshot()).refreshToken,'first');
 offline=false;
 assert.equal((await auth.restoreSession()).uid,'u');
 assert.equal(auth.sessionRecoveryState(),'saved');
});
test('jeton révoqué, réponse de mauvais projet ou UID : effacement et aucune session',async()=>{
 for(const options of [{revoked:true},{project:'wrong-project'},{uid:'other'}]){
  const store=memorySecureStore(JSON.stringify({version:1,projectId:'demo-frammanager',uid:'u',refreshToken:'first'}));
  const auth=createFirebaseAuth({...cfg(sessionBackend(options).handler),sessionStore:store});
  assert.equal(await auth.restoreSession(),null);
  assert.equal(store.snapshot(),null);
  assert.equal(auth.getCurrentUser(),null);
 }
});
test('déconnexion pendant une restauration réseau : résultat tardif ignoré et aucun jeton ressuscité',async()=>{
 const store=memorySecureStore(JSON.stringify({version:1,projectId:'demo-frammanager',uid:'u',refreshToken:'first'}));
 let release,entered;
 const hold=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const backend=sessionBackend();
 const auth=createFirebaseAuth({...cfg(async(url,opt)=>{if(url.includes('securetoken')){entered();await hold;}return backend.handler(url,opt);}),sessionStore:store});
 const restoration=auth.restoreSession();await started;
 await auth.signOut();release();
 assert.equal(await restoration,null);
 assert.equal(auth.getCurrentUser(),null);
 assert.equal(store.snapshot(),null);
});
test('erreur SecureStore : connexion en mémoire seulement, déconnexion sans faux succès',async()=>{
 const backend=sessionBackend(),store={read:async()=>null,clear:async()=>{},write:async()=>{throw Error('secure store error');}};
 const auth=createFirebaseAuth({...cfg(backend.handler),sessionStore:store});
 assert.equal((await auth.signIn('qa@example.invalid','pw')).uid,'u');
 assert.equal(auth.sessionRecoveryState(),'storage-error');
 store.clear=async()=>{throw Error('cannot clear');};
 await assert.rejects(auth.signOut(),/n’a pas pu être effacé/);
 assert.equal(auth.getCurrentUser(),null);
 assert.equal(auth.sessionRecoveryState(),'storage-error');
});
test('deux connexions proches : aucune réponse du premier compte ne peut écraser la seconde',async()=>{
 const store=memorySecureStore();
 let resolveFirst,entered;
 const hold=new Promise(r=>resolveFirst=r),started=new Promise(r=>entered=r);
 const auth=createFirebaseAuth({...cfg(async(url,opt)=>{
  if(url.includes('signInWithPassword')){
   let email=JSON.parse(opt.body).email;const uid=email.startsWith('first')?'first':'second';
   if(uid==='first'){entered();await hold;}
   return response({localId:uid,idToken:uid,refreshToken:uid+'-refresh',expiresIn:3600});
  }
  const uid=JSON.parse(opt.body).idToken;return response({users:[{localId:uid,email:uid+'@example.invalid',emailVerified:true}]});
 }),sessionStore:store});
 const first=auth.signIn('first@example.invalid','password');
 const rejected=assert.rejects(first,/annulée/);await started;
 assert.equal((await auth.signIn('second@example.invalid','password')).uid,'second');
 resolveFirst();await rejected;
 assert.equal(auth.getCurrentUser().uid,'second');
 assert.equal(JSON.parse(store.snapshot()).uid,'second');
});
test('rotation confirmée avant lookup interrompu : la reprise utilise bien le nouveau jeton',async()=>{
 const store=memorySecureStore(JSON.stringify({version:1,projectId:'demo-frammanager',uid:'u',refreshToken:'first'}));
 let calls=0,lookupOffline=true;
 const auth=createFirebaseAuth({...cfg(async(url,opt)=>{
  if(url.includes('securetoken')){
   assert.match(opt.body,calls===0?/refresh_token=first/:/refresh_token=rotation-1/);
   calls++;
   return response({user_id:'u',project_id:'demo-frammanager',id_token:'id',refresh_token:'rotation-'+calls,expires_in:3600});
  }
  if(lookupOffline)throw Error('network interrupted');
  return response({users:[{localId:'u',email:'test@example.invalid',emailVerified:true}]});
 }),sessionStore:store});
 assert.equal(await auth.restoreSession(),null);
 assert.equal(auth.sessionRecoveryState(),'offline');
 assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotation-1');
 lookupOffline=false;
 assert.equal((await auth.restoreSession()).uid,'u');
 assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotation-2');
});
test('maintenance en arrière-plan : renouvellement automatique et reprise après coupure sans effacer les jetons',async()=>{
 const store=memorySecureStore();let now=0,offline=false;
 const backend=sessionBackend(),auth=createFirebaseAuth({...cfg((url,opt)=>offline?Promise.reject(Error('offline')):backend.handler(url,opt),()=>now),sessionStore:store});
 await auth.signIn('qa@example.invalid','password');
 now=3600001;offline=true;
 await assert.rejects(auth.maintainSession(),/Impossible/);
 assert.equal(auth.getCurrentUser().uid,'u');assert.equal(JSON.parse(store.snapshot()).refreshToken,'first');
 offline=false;assert.equal((await auth.maintainSession()).uid,'u');assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotated-1');
 const restored=createFirebaseAuth({...cfg(backend.handler,()=>now),sessionStore:store});
 assert.equal((await restored.maintainSession()).uid,'u');assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotated-2');
});
test('maintenance retente une erreur de stockage sécurisé sans recommencer l’authentification',async()=>{
 const backend=sessionBackend(),store=memorySecureStore(),write=store.write;let rejectWrite=true;
 store.write=async v=>{if(rejectWrite)throw Error('storage');await write(v);};
 const auth=createFirebaseAuth({...cfg(backend.handler),sessionStore:store});
 await auth.signIn('qa@example.invalid','password');assert.equal(auth.sessionRecoveryState(),'storage-error');
 rejectWrite=false;await auth.maintainSession();assert.equal(auth.sessionRecoveryState(),'saved');assert.equal(JSON.parse(store.snapshot()).uid,'u');
});
test('an immediate online request after OTA waits for the saved session before demanding a login',async()=>{
 const store=memorySecureStore(JSON.stringify({version:1,projectId:'demo-frammanager',uid:'u',refreshToken:'first'}));
 const auth=createFirebaseAuth({...cfg(sessionBackend().handler),sessionStore:store});
 assert.equal(auth.getCurrentUser(),null);
 const [token,user]=await Promise.all([auth.getIdToken(),auth.maintainSession()]);
 assert.equal(typeof token,'string');assert.equal(user.uid,'u');
 assert.equal(auth.sessionRecoveryState(),'saved');
});

// Production-shaped response: Secure Token API returns project NUMBER, while
// the token audience/issuer contain the Firebase project ID.
const sampleJwt=(claims)=>['eyJhbGciOiJSUzI1NiJ9',Buffer.from(JSON.stringify(claims)).toString('base64url'),'fixtureSignature'].join('.');
test('REST réel : numéro de projet numérique, renouvellement après une heure et restauration sans mot de passe',async()=>{
 const projectId='frammanager-production-test',uid='qa-firebase-user';
 const store=memorySecureStore();let count=0,clock=0,signIns=0;
 const token=sampleJwt({aud:projectId,iss:'https://securetoken.google.com/'+projectId,sub:uid,name:'Élève QA'});
 const handler=async(url,opt)=>{
  if(url.includes('signInWithPassword')){signIns++;return response({localId:uid,idToken:token,refreshToken:'initial',expiresIn:3600});}
  if(url.includes('securetoken')){count++;assert.match(opt.body,new RegExp('refresh_token='+(count===1?'initial':'rotated-'+(count-1))));return response({user_id:uid,project_id:'123456789012',id_token:token,refresh_token:'rotated-'+count,expires_in:3600});}
  return response({users:[{localId:uid,email:'qa@example.invalid',emailVerified:true}]});
 };
 const config={projectId,apiKey:'test-key',fetchImpl:handler,now:()=>clock,sessionStore:store};
 const first=createFirebaseAuth(config);
 await first.signIn('qa@example.invalid','fixture-only');
 clock=3600001;
 assert.equal((await first.maintainSession()).uid,uid);
 assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotated-1');
 const reopened=createFirebaseAuth(config);
 assert.equal((await reopened.restoreSession()).uid,uid);
 assert.equal(JSON.parse(store.snapshot()).refreshToken,'rotated-2');
 assert.equal(signIns,1);assert.equal(count,2);
 assert.equal(reopened.sessionRecoveryState(),'saved');
 assert.ok(!store.snapshot().includes('fixture-only'));
});
test('numéro de projet numérique : mauvais aud, issuer, sujet ou réponse invalide ne donnent jamais accès',async()=>{
 const uid='qa-user',projectId='frammanager-production-test';
 const good={aud:projectId,iss:'https://securetoken.google.com/'+projectId,sub:uid};
 for(const token of [sampleJwt({...good,aud:'other-project'}),sampleJwt({...good,iss:'https://securetoken.google.com/other-project'}),sampleJwt({...good,sub:'other-user'}),'malformed']){
  const store=memorySecureStore(JSON.stringify({version:1,projectId,uid,refreshToken:'initial'}));
  const api=createFirebaseAuth({projectId,apiKey:'test-key',sessionStore:store,fetchImpl:async()=>response({user_id:uid,project_id:'123456789012',id_token:token,refresh_token:'invalid',expires_in:3600})});
  assert.equal(await api.restoreSession(),null);assert.equal(api.getCurrentUser(),null);assert.equal(store.snapshot(),null);
 }
});
