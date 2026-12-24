'use strict';
const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=name=>R.forwardRef((props,ref)=>R.createElement(name,{...props,ref}));
const flatten=v=>Array.isArray(v)?Object.assign({},...v.map(flatten)):v||{};
let appState,alert,session=null,status='open',messages=[],saved=null,signins=0;
const rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:v=>v,flatten,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:360,height:720,fontScale:1}),AppState:{addEventListener:(_,fn)=>{appState=fn;return {remove(){}};}},Alert:{alert:(title,message,actions)=>{alert={title,message,actions};}}};
const mocks={'expo-crypto':{getRandomBytesAsync:async n=>new Uint8Array(require('node:crypto').randomBytes(n))},'react-native':rn,'expo-print':{},'expo-sharing':{},'expo-secure-store':{getItemAsync:async()=>saved,setItemAsync:async(k,v)=>{saved=v;},deleteItemAsync:async()=>{saved=null;}}};
const sf=stringValue=>({stringValue}),now=Math.floor(Date.now()/1000),token=uid=>'x.'+Buffer.from(JSON.stringify({auth_time:now,sub:uid})).toString('base64url')+'.x';
const first=token('primary'),second=token('second'),id='a'.repeat(32),epoch='e'.repeat(32);
const response=(data,status=200)=>({ok:status<300,status,json:async()=>data});
global.fetch=async(url,req)=>{
 if(url.includes('securetoken.googleapis.com'))return response({id_token:first,refresh_token:'primary-refresh',user_id:'primary',project_id:'demo-frammanager',expires_in:3600});
 const data=req.body&&JSON.parse(req.body),auth=req.headers.Authorization;
 if(url.includes('signInWithPassword')){signins++;return response({idToken:data.email==='primary@example.invalid'?first:second,refreshToken:data.email==='primary@example.invalid'?'primary-refresh':'secondary-refresh',expiresIn:3600});}
 if(url.includes('accounts:lookup')){const p=data.idToken===first;return response({users:[{localId:p?'primary':'second',email:p?'primary@example.invalid':'second@example.invalid',emailVerified:true}]});}
 if(url.includes('frammanagerAdminPairs'))return response({},404);
 if(url.includes(':commit')){
  const w=data.writes[0],v=w.update.fields;
  if(w.update.name.includes('frammanagerAdminPairSessions')){
   if(v.stage.stringValue==='pending'){assert.equal(auth,'Bearer '+first);session={fields:v,updateTime:'2026-12-24T00:00:00Z'};}
   else {assert.equal(auth,'Bearer '+(v.stage.stringValue==='revoked'?first:second));session.fields={...session.fields,...v};}
  }else if(v.status?.stringValue==='resolved'){assert.equal(auth,'Bearer '+first);status='resolved';}
  else{assert.equal(auth,'Bearer '+first);messages.push({document:{name:w.update.name,fields:v}});}
  return response({});
 }
 if(url.includes('frammanagerAdminPairSessions'))return response(session);
 assert.equal(auth,'Bearer '+first);
 assert.equal(session?.fields?.stage?.stringValue,'approved');
 if(url.includes('frammanagerSparkReviewSettings'))return response({fields:{intervalHours:{integerValue:'168'}}});
 if(url.includes('frammanagerSparkScheduledReports')){const end=Math.floor(Date.now()/3600000)*3600000,iv=n=>({integerValue:String(n)});return response({fields:{start:iv(end-3600000),end:iv(end),enabled:iv(1),scanned:iv(1),events:iv(1),complete:{booleanValue:true},'sync-conflict':iv(1),'storage-write-failed':iv(0),'sync-verification-failed':iv(0)}});}
 if(url.endsWith(':runQuery'))return response(data.structuredQuery.from[0].collectionId==='messages'?messages:[{document:{name:'frammanagerSupportTickets/'+id,fields:{subject:sf('Signalement de test'),status:sf(status)}}}]);
 if(url.endsWith(id))return response({fields:{subject:sf('Signalement de test'),status:sf(status)}});
 throw Error('Transport inattendu');
};
const wait=()=>new Promise(resolve=>setImmediate(resolve));
let root;
const text=n=>typeof n==='string'?n:n?.children?.map(text).join(' ')??'';
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(x=>text(x)===label));
async function tap(label){const b=button(label);assert(b,'Bouton absent : '+label);assert(!b.props.disabled);await act(async()=>{b.props.onPress();await wait();});}
async function input(label,value,secret=false){const n=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);assert(n,'Champ absent : '+label);if(secret)assert.equal(n.props.secureTextEntry,true);await act(async()=>n.props.onChangeText(value));}
async function run(){
 const program=await build({entryPoints:[path.resolve(__dirname,'../../mobile/features/support/NativeAdmin.js')],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],define:{'process.env.EXPO_PUBLIC_FRAMMANAGER_SPARK_RELAY':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN_PAIR':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN':'"false"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID':'"demo-frammanager"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY':'"fake-only"'}});
 const Module=require('node:module'),old=Module._load,compiled=new Module(__filename+'.bundle',module);compiled.filename=__filename+'.bundle';compiled.paths=module.paths;
 Module._load=function(m,...args){if(m in mocks)return mocks[m];return old.apply(this,[m,...args]);};
 try{compiled._compile(program.outputFiles[0].text,compiled.filename);}finally{Module._load=old;}
 try{
  await act(async()=>{root=create(R.createElement(compiled.exports.default,{onClose(){}}));await wait();});
  assert.equal(compiled.exports.nativeAdminReady,true);
  await input('E-mail administrateur','primary@example.invalid');await input('Mot de passe','primary-test-secret',true);await tap('Continuer avec deux comptes');
  assert(!button('Signalement de test'));assert(!JSON.stringify(root.toJSON()).includes('primary-test-secret'));
  await input('E-mail du deuxième compte','second@example.invalid');await input('Mot de passe du deuxième compte','second-test-secret',true);await tap('Confirmer l’accès privé');
  assert(button('Clés IA'));assert(!button('Profils et entreprises'));assert(!JSON.stringify(root.toJSON()).includes('second-test-secret'));
  await tap('Journaux et revue technique');assert.match(JSON.stringify(root.toJSON()),/Bilan distant/);assert.match(JSON.stringify(root.toJSON()),/Signaux à examiner/);await tap('Revenir aux signalements');
  await tap('Signalement de test');await input('Votre réponse privée','Réponse fictive');await tap('Envoyer');
  assert.equal(messages.length,1);await tap('Marquer comme résolu');assert.equal(alert.title,'Clore le signalement ?');
  await act(async()=>{alert.actions.find(x=>x.text==='Clore').onPress();await wait();});assert.equal(status,'resolved');assert(!button('Envoyer'));
  await act(async()=>appState('background'));assert(!button('Continuer avec deux comptes'));assert(!button('Signalement de test'));
  await act(async()=>{appState('active');await wait();});assert(button('Signalement de test'));
  await act(async()=>{root.unmount();await wait();});
  await act(async()=>{root=create(R.createElement(compiled.exports.default,{onClose(){}}));await wait();});
  assert(button('Signalement de test'));assert.equal(signins,2);assert(saved);
  await tap('Se déconnecter de l’administration');assert(button('Continuer avec deux comptes'));assert.equal(saved,null);
  console.log('Parcours JSX : connexion unique, reprise après arrière-plan et redémarrage, déconnexion explicite ; données simulées.');
 }finally{if(root)await act(async()=>root.unmount());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
