const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=(name)=>R.forwardRef((props,ref)=>R.createElement(name,{...props,ref}));
let lastAlert=null, raw=null, frame=null, shared=null;
global.requestAnimationFrame=fn=>(frame=fn,1);
global.cancelAnimationFrame=()=>{frame=null;};
const flatten=v=> Array.isArray(v)?Object.assign({},...v.map(flatten)):v||{};
const rn={
 ...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch','StatusBar','SafeAreaView','SafeAreaProvider','KeyboardAvoidingView','ActivityIndicator','Modal'].map(n=>[n,fake(n)])),
 StyleSheet:{create:v=>v,flatten,hairlineWidth:1},Platform:{OS:'android',select:o=>o.android??o.default},useWindowDimensions:()=>({width:360,height:720,scale:2,fontScale:1}),
 AppState:{currentState:'active',addEventListener:()=>({remove(){}})},Keyboard:{metrics:()=>undefined,addListener:()=>({remove(){}})},BackHandler:{addEventListener:()=>({remove(){}})},Linking:{openURL:async()=>{}},
 Alert:{alert:title=>{lastAlert=title;}},UIManager:{},findNodeHandle:()=>null,Dimensions:{get:()=>({width:360,height:720})}
};
rn.TextInput.State={currentlyFocusedInput:()=>null};
const secureRows=new Map();
const mocks={'expo-secure-store':{getItemAsync:async key=>secureRows.get(key)??null,setItemAsync:async(key,value)=>{secureRows.set(key,value);},deleteItemAsync:async key=>{secureRows.delete(key);}},'react-native':rn,'react-native-safe-area-context':rn,'expo-status-bar':rn,'expo-sqlite/kv-store':{getItem:async key=>key==='frammanager-v2-local-state-v1'?raw:null,setItem:async(key,x)=>{if(key==='frammanager-v2-local-state-v1')raw=x;}},'expo-updates':{isEnabled:false},
 'expo-audio':{useAudioPlayer:()=>({play(){},pause(){},seekTo:async()=>{}}),useAudioPlayerStatus:()=>({playing:false,duration:9,currentTime:0})},
 'expo-print':{printToFileAsync:async({html})=>{assert.match(html,/Produit essai/);return {uri:'file:///devis.pdf'};}},
 'expo-sharing':{isAvailableAsync:async()=>true,shareAsync:async uri=>{shared=uri;}}};
const dir=path.resolve(__dirname,'../../mobile');
const Module=require('node:module'),old=Module._load;
let App;
async function loadApp() {
 const out=await build({entryPoints:[dir+'/App.js'],bundle:true,write:false,platform:'node',format:'cjs',
  loader:{'.js':'jsx','.png':'dataurl','.mp3':'dataurl'},external:['react','react-native','react-native-safe-area-context','expo-*'],define:{__DEV__:'false'}});
 const compiled=new Module(__filename+'.bundle.cjs',module);
 compiled.filename=__filename+'.bundle.cjs';
 compiled.paths=module.paths;
 Module._load=function(m,...args){if(m in mocks)return mocks[m];if(m.startsWith('expo-'))return {};return old.apply(this,[m,...args]);};
 try {compiled._compile(out.outputFiles[0].text,compiled.filename);} finally {Module._load=old;}
 App=compiled.exports.default;
}
const timeout=()=>new Promise(r=>setImmediate(r));
let root;
async function render(){await act(async()=>{root=create(R.createElement(App));await timeout();});}
const text=(n)=>typeof n==='string'||typeof n==='number'?String(n):typeof n==='object'&&n!==null&&n.children?n.children.map(text).join(' '):'';
function has(s){assert(root.root.findAllByType('Text').some(n=>text(n).includes(s)), 'Texte absent : '+s);}
function choose(label){const list=root.root.findAllByType('Pressable');return list.find(n=>n.props.accessibilityLabel===label)||list.find(n=>n.findAllByType('Text').some(t=>text(t)===label));}
async function tap(label){const n=choose(label);assert(n,'Bouton absent : '+label+' / '+root.root.findAllByType('Pressable').map(x=>x.props.accessibilityLabel||text(x.findAllByType('Text')[0])).join(', '));assert.notEqual(n.props.disabled,true,'Bouton désactivé : '+label);await act(async()=>{await n.props.onPress();await timeout();});}
async function input(label,value){const n=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);assert(n,'Champ absent : '+label);await act(async()=>n.props.onChangeText(value));}
const back=()=>tap('Retour');
async function toggle(label,value){const n=root.root.findAllByType('Switch').find(x=>x.props.accessibilityLabel===label);assert(n,'Interrupteur absent : '+label);await act(async()=>{await n.props.onValueChange(value);await timeout();});}
async function follow(label,target){await tap(label);has(target); await back();}

// Explicit demo-only configuration. Every Firebase response below is local.
process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID='demo-frammanager';
process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY='fake-only-ui';
process.env.EXPO_PUBLIC_FRAMMANAGER_SUPPORT_ENABLED='true';
mocks['expo-constants']={nativeAppVersion:'1.0.6'};
const sign='projects/demo-frammanager/databases/(default)/documents';
const docs=new Map(); let firstTicket=null,sequence=0;
const timestamp=()=>new Date(Date.UTC(2026,11,21,8,20,sequence++)).toISOString();
const sf=value=>({stringValue:value});
const str=value=>value?.stringValue;
global.fetch=async(url,options)=>{
 const parsed=new URL(url), path=parsed.pathname, b=options.body&&options.headers['Content-Type']==='application/json'?JSON.parse(options.body):null;
 const reply=(body,status=200)=>({status,ok:status<400,json:async()=>body});
 if(path.endsWith('accounts:signInWithPassword'))return reply({localId:'accountA',idToken:'fake-owner',refreshToken:'fakeRefresh',expiresIn:3600});
 if(parsed.hostname==='securetoken.googleapis.com')return reply({user_id:'accountA',project_id:'demo-frammanager',id_token:'fake-owner',refresh_token:'fakeRotated',expires_in:3600});
 if(path.endsWith('accounts:lookup'))return reply({users:[{localId:'accountA',email:'user@example.invalid',emailVerified:true}]});
 if(parsed.hostname!=='firestore.googleapis.com')throw Error('unexpected host in smoke');
 assert.equal(options.headers.Authorization,'Bearer fake-owner');
 if(path.endsWith(':commit')){
  assert.equal(b.writes.at(-1).update.name,sign+'/frammanagerSupportRate/accountA');
  for(const w of b.writes){
   if(w.currentDocument?.exists===false)assert(!docs.has(w.update.name));
   const fields={...w.update.fields};
   for(const t of w.updateTransforms)fields[t.fieldPath]={timestampValue:timestamp()};
   if(w.update.name.startsWith(sign+'/frammanagerSupportTickets/')&&!w.update.name.includes('/messages/')){
    assert.equal(str(fields.ownerUid),'accountA');
    firstTicket=w.update.name;
   }
   docs.set(w.update.name,{name:w.update.name,fields});
  }
  return reply({});
 }
 if(path.endsWith(':runQuery')){
  const prefix=path.slice('/v1/'.length,-':runQuery'.length);
  assert.equal(b.structuredQuery.limit,40);
  let rows;
  if(b.structuredQuery.from[0].collectionId==='messages')rows=[...docs.values()].filter(d=>d.name.startsWith(prefix+'/messages/'));
  else{
   assert.equal(b.structuredQuery.where.fieldFilter.value.stringValue,'accountA');
   rows=[...docs.values()].filter(d=>str(d.fields.ownerUid)==='accountA');
  }
  return reply(rows.map(document=>({document})));
 }
 const found=docs.get(path.slice('/v1/'.length));
 return found?reply(found):reply({},404);
};
(async()=>{
 await loadApp();await render();
 await tap('Démarrer le guide');await tap('Signaler un problème');
 has('connectez-vous');await tap('Me connecter');
 await input('Adresse e-mail','user@example.invalid');await input('Mot de passe','Fictif-test-782!');
 await tap('Me connecter');await back();
 has('Signaler un problème');
 assert.equal(root.root.findAllByType('Switch').find(x=>x.props.accessibilityLabel==='Joindre le contexte technique').props.value,false);
 await input('Sujet','Un écran de test');await input('Décrire le problème','Impossible à ouvrir');
 await toggle('Joindre le contexte technique',true);
 await tap('Envoyer le signalement');has('Un écran de test');has('Impossible à ouvrir');
 assert.deepEqual(Object.keys(docs.get(firstTicket).fields.context.mapValue.fields).sort(),['code','operation','route','version']);
 assert.equal(str(docs.get(firstTicket).fields.context.mapValue.fields.route),'guide');
 const responseName=firstTicket+'/messages/'+'f'.repeat(32);
 docs.set(responseName,{name:responseName,fields:{author:sf('support'),text:sf('Notre réponse de test'),createdAt:{timestampValue:timestamp()}}});
 await tap('Actualiser la conversation');has('Notre réponse de test');
 await input('Écrire au support','Mon deuxième message');await tap('Envoyer le message');has('Mon deuxième message');
 docs.get(firstTicket).fields.status=sf('resolved');
 await tap('Actualiser la conversation');has('Ce signalement est résolu');
 assert.equal(choose('Envoyer le message'),undefined);
 await tap('Mes signalements');has('Un écran de test');
 assert.equal(JSON.parse(raw).organisations.length,0);
 assert.equal(JSON.stringify(JSON.parse(raw)).includes('Impossible à ouvrir'),false);
 assert.equal(secureRows.size,1);assert(!raw.includes('fakeRefresh'));
 await act(async()=>root.unmount());
 // A fresh bundle reproduces a process restart, sharing only simulated native storage.
 await loadApp();await render();
 if(choose('Plus tard'))await tap('Plus tard');
 await tap('Paramètres');has('Compte en ligne connecté');
 await tap('Ouvrir la synchronisation');has('user@example.invalid');
 assert.equal(JSON.parse(secureRows.get('frammanager.firebase.session.demo-frammanager')).refreshToken,'fakeRotated');
 await back();await tap('Se déconnecter');assert.equal(secureRows.size,0);
 await act(async()=>root.unmount());
 console.log('Parcours JSX Support : Guide → connexion Firebase simulée → contexte facultatif désactivé par défaut → ticket → réponse support → conversation résolue → historique propriétaire, sans écrire les messages dans SQLite ; redémarrage simulé de la session et déconnexion sécurisée.');
})().catch(async e=>{console.error(e);if(root)await act(async()=>root.unmount());process.exitCode=1;});
