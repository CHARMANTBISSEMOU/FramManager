'use strict';
const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),a=require('node:assert/strict'),path=require('node:path');
const {generateKeyPairSync,randomBytes}=require('node:crypto'),{createRelayDecryptor}=require('../../admin-console/relay-crypto.cjs');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}}),decryptor=createRelayDecryptor({privatePem:pair.privateKey,projectId:'demo-frammanager'});
const fake=n=>R.forwardRef((props,ref)=>R.createElement(n,{...props,ref}));
const rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:x=>x,flatten:x=>x,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:360,height:720,fontScale:1}),AppState:{addEventListener:()=>({remove(){}})},Alert:{alert(){}}};
const mocks={'react-native':rn,'expo-print':{},'expo-sharing':{},'expo-secure-store':{},'expo-crypto':{getRandomBytesAsync:async n=>new Uint8Array(randomBytes(n))}};
const str=stringValue=>({stringValue}),val=v=>typeof v==='string'?str(v):typeof v==='boolean'?{booleanValue:v}:typeof v==='number'?{integerValue:String(v)}:Array.isArray(v)?{arrayValue:{values:v.map(val)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,v])=>[k,val(v)]))}};
let requestId,phase='empty',submitted,root;
const secret='synthetic-key-not-real-abc123';
const response=(data,status=200)=>({ok:status<300,status,json:async()=>data});
globalThis.fetch=async(url,req)=>{
 a(url.startsWith('https://identitytoolkit.googleapis.com/')||url.startsWith('https://firestore.googleapis.com/'));
 const body=req.body&&JSON.parse(req.body);
 if(url.includes('signInWithPassword'))return response({mfaPendingCredential:'pending',mfaInfo:[{totpInfo:{},mfaEnrollmentId:'totp'}]});
 if(url.includes('mfaSignIn:finalize'))return response({idToken:'signed'});
 if(url.includes('accounts:lookup'))return response({users:[{localId:'admin',emailVerified:true}]});
 if(url.includes('frammanagerAdminGrants'))return response({fields:{role:str('super-admin'),capabilities:{arrayValue:{values:['tickets','ai.keys','ai.keys.write'].map(str)}}}});
 if(url.endsWith(':commit')){a.equal(body.writes.length,2);requestId=body.writes[0].update.name.split('/').at(-1);const box=Object.fromEntries(Object.entries(body.writes[0].update.fields).map(([k,v])=>[k,k==='v'?Number(v.integerValue):v.stringValue]));a.doesNotMatch(JSON.stringify(body),new RegExp(secret));submitted=decryptor.open(box,'admin',requestId);a.equal(submitted.params.apiKey,secret);phase='pending';return response({});}
 if(url.includes('frammanagerAdminAiRelayProjection'))return phase==='done'?response({fields:val({keys:[{id:'a'.repeat(32),label:'Recette',provider:'gemini',active:false}],purposes:{}}).mapValue.fields}):response({},404);
 if(url.includes(':runQuery'))return response(requestId&&url.includes('frammanagerAdminAiRelay')?[{document:{name:'receipts/'+requestId,fields:{status:str(phase==='done'?'termine':'pending')}}}]:[]);
 throw Error('Destination inattendue');
};
const pause=()=>new Promise(r=>setImmediate(r)),text=n=>typeof n==='string'?n:n?.children?.map(text).join(' ')??'';
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(t=>text(t)===label));
async function tap(label){const n=button(label);a(n,'Bouton absent : '+label);a(!n.props.disabled);await act(async()=>{await n.props.onPress();await pause();});}
async function input(label,value){const n=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);a(n);await act(async()=>n.props.onChangeText(value));}
const has=s=>a(root.root.findAllByType('Text').some(n=>text(n).includes(s)),s);
async function run(){
 const p=await build({entryPoints:[path.resolve(__dirname,'../../mobile/features/support/NativeAdmin.js')],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*','node-forge'],define:{'process.env.EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID':'"demo-frammanager"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY':'"fake"','process.env.EXPO_PUBLIC_FRAM_ADMIN_RELAY_PUBLIC_KEY':JSON.stringify(pair.publicKey)}});
 const Module=require('node:module'),old=Module._load,m=new Module(__filename+'.bundle',module);m.filename=__filename+'.bundle';m.paths=[...module.paths,path.resolve(__dirname,'../../mobile/node_modules')];Module._load=function(x,...args){return x in mocks?mocks[x]:old.apply(this,[x,...args]);};m._compile(p.outputFiles[0].text,m.filename);
 try{
  await act(async()=>{root=create(R.createElement(m.exports.default,{onClose(){}}));await pause();});
  await input('E-mail administrateur','fake@example.invalid');await input('Mot de passe','fake');await tap('Continuer');await input('Code de l’authentificateur','123456');await tap('Vérifier');await tap('Clés IA');has('Mode sans serveur web');
  await tap('＋ Ajouter une clé');await input('Libellé de la clé','Recette');await input('Clé API',secret);await tap('Enregistrer la clé');
  // Native entropy and encryption are async: wait for the submitted receipt.
  for(let i=0;i<40&&phase!=='pending';i++)await act(async()=>pause());
  a.equal(phase,'pending',root.root.findAllByType('Text').map(text).join('|'));a(submitted);a(!JSON.stringify(root.toJSON()).includes(secret));has('En attente de traitement');
  phase='done';await tap('Actualiser les clés');has('Terminée');has('Recette');a(!JSON.stringify(root.toJSON()).includes(secret));
  console.log('Parcours admin simulé sans serveur web : demande RSA/AES chiffrée, reçu en attente puis confirmé, secret masqué.');
 }finally{Module._load=old;if(root)await act(async()=>root.unmount());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
