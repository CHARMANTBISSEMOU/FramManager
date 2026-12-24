'use strict';
const {build}=require('esbuild'),React=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=name=>React.forwardRef((props,ref)=>React.createElement(name,{...props,ref}));
const flatten=v=>Array.isArray(v)?Object.assign({},...v.map(flatten)):v||{};
let alert,appState,rows=[],calls=[];
const rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:v=>v,flatten,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:360,height:720,fontScale:1}),AppState:{addEventListener:(_,fn)=>{appState=fn;return {remove(){}};}},Alert:{alert:(title,message,actions)=>{alert={title,message,actions};}}};
const mocks={'expo-crypto':{getRandomBytesAsync:async n=>new Uint8Array(require('node:crypto').randomBytes(n))},'react-native':rn,'expo-print':{},'expo-sharing':{},'expo-secure-store':{}},secret='test-only-private-key-5839',id='a'.repeat(32),origin='https://admin.example.invalid';
const str=stringValue=>({stringValue});
const response=(out,status=200)=>({ok:status<300,status,json:async()=>out});
globalThis.fetch=async(url,req)=>{
 const body=req.body&&JSON.parse(req.body);
 calls.push({url,body,method:req.method});
 if(url.includes('signInWithPassword'))return response({mfaPendingCredential:'pending',mfaInfo:[{totpInfo:{},mfaEnrollmentId:'totp'}]});
 if(url.includes('mfaSignIn:finalize'))return response({idToken:'signed'});
 if(url.includes('accounts:lookup'))return response({users:[{localId:'admin',emailVerified:true}]});
 if(url.includes('frammanagerAdminGrants'))return response({fields:{role:str('super-admin'),capabilities:{arrayValue:{values:['tickets','ai.keys','ai.keys.write'].map(str)}}}});
 if(url.includes(':runQuery'))return response([]);
 assert(url.startsWith(origin+'/v1/admin-native/ai/keys'));
 assert.equal(req.headers.Authorization,'Bearer signed');
 assert(!url.includes(secret));
 if(req.method==='GET')return response({keys:rows,purposes:rows[0]?.purpose?{[rows[0].purpose]:id}:{}});
 if(url.endsWith('/test')){rows[0].lastTestStatus='ok';return response({models:[{id:'fixture-text',ignored:secret}]});}
 if(url.endsWith('/model')){rows[0].model=body.model;return response({});}
 if(url.endsWith('/activation')){rows[0].active=body.active;return response({});}
 if(url.endsWith('/purpose')){rows[0].purpose=body.purpose;return response({});}
 if(req.method==='DELETE'){rows=[];return response(null,204);}
 assert.equal(body.apiKey,secret);rows=[{id,provider:body.provider,label:body.label,active:false,unexpected:secret}];return response({},201);
};
const wait=()=>new Promise(resolve=>setImmediate(resolve));
let root;
const text=n=>typeof n==='string'?n:n?.children?.map(text).join(' ')??'';
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(x=>text(x)===label));
async function tap(label){const b=button(label);assert(b,'Bouton absent : '+label);assert(!b.props.disabled);await act(async()=>{b.props.onPress();await wait();});}
async function input(label,value){const n=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);assert(n,'Champ absent : '+label);await act(async()=>n.props.onChangeText(value));}
async function run(){
 const program=await build({entryPoints:[path.resolve(__dirname,'../../mobile/features/support/NativeAdmin.js')],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],define:{'process.env.EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID':'"demo-frammanager"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY':'"fake-only"','process.env.EXPO_PUBLIC_FRAM_ADMIN_LEGACY_API':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_ADMIN_API_ORIGIN':JSON.stringify(origin)}});
 const Module=require('node:module'),old=Module._load,compiled=new Module(__filename+'.bundle',module);compiled.filename=__filename+'.bundle';compiled.paths=module.paths;
 Module._load=function(m,...args){if(m in mocks)return mocks[m];return old.apply(this,[m,...args]);};
 try{compiled._compile(program.outputFiles[0].text,compiled.filename);}finally{Module._load=old;}
 try{
  await act(async()=>{root=create(React.createElement(compiled.exports.default,{onClose(){}}));await wait();});
  await input('E-mail administrateur','fictif@example.invalid');await input('Mot de passe','test-password');await tap('Continuer');
  await input('Code de l’authentificateur','123456');await tap('Vérifier');await tap('Clés IA');
  await tap('＋ Ajouter une clé');await tap('Cerebras');await input('Libellé de la clé','Recette');
  const value=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel==='Clé API');assert.equal(value.props.secureTextEntry,true);
  await input('Clé API',secret);await tap('Enregistrer la clé');
  assert(!JSON.stringify(root.toJSON()).includes(secret));await tap('Recette');await tap('Tester la clé');await tap('fixture-text');
  await tap('Activer');await tap('Utiliser pour les incidents');assert.equal(rows[0].purpose,'incidents');assert(root.root.findAllByType('Text').some(x=>/Utilisation\s*:\s*Revue des incidents/.test(text(x))));
  await tap('Supprimer la clé');assert.equal(alert.title,'Supprimer cette clé ?');await act(async()=>{alert.actions.find(x=>x.text==='Supprimer').onPress();await wait();});assert.equal(rows.length,0);
  await act(async()=>appState('background'));assert(button('Continuer'));assert(!button('Clés IA'));assert(!JSON.stringify(root.toJSON()).includes(secret));
  console.log('Recette native simulée : authentification, clé, catalogue, modèle, activation, affectation, suppression, verrouillage.');
 }finally{if(root)await act(async()=>root.unmount());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
