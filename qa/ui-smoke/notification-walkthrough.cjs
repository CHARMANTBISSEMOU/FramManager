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
const mocks={'expo-secure-store':{getItemAsync:async key=>secureRows.get(key)??null,setItemAsync:async(key,value)=>{secureRows.set(key,value);},deleteItemAsync:async key=>{secureRows.delete(key);}},'react-native':rn,'react-native-safe-area-context':rn,'expo-status-bar':rn,'expo-sqlite/kv-store':{getItem:async()=>raw,setItem:async(_,x)=>raw=x},'expo-updates':{isEnabled:false},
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

// All services below are fakes; this never opens the network or Android OS.
process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID='demo-frammanager';
process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY='fake-only-ui';
process.env.EXPO_PUBLIC_FRAMMANAGER_PUSH_ENABLED='true';
process.env.EXPO_PUBLIC_FRAMMANAGER_SUPPORT_ENABLED='true';
process.env.EXPO_PUBLIC_FRAMMANAGER_PUSH_API_ORIGIN='https://push.example.invalid';
mocks['expo-constants']={executionEnvironment:'standalone',nativeAppVersion:'1.0.6',
 expoConfig:{extra:{frammanagerAndroidPushReady:true,eas:{projectId:'f957f71d-5e77-45dc-aaba-b529afd2ac04'}}}};
const rows=new Map();
mocks['expo-sqlite/kv-store']={getItem:async key=>rows.get(key)??null,setItem:async(key,x)=>rows.set(key,x)};
const owner='accountA',ticketId='5'.repeat(32),token='ExpoPushToken[validvector1234]';
let permissions=0,requested=false, responseListener, preflightFail=true,removeFail=true,registered=false,freshCalls=0,tappedCalls=0;
mocks['expo-notifications']={
 AndroidImportance:{DEFAULT:3},AndroidNotificationVisibility:{PRIVATE:0},
 setNotificationChannelAsync:async channel=>assert.equal(channel,'organisation-alerts'),
 getPermissionsAsync:async()=>({granted:requested,canAskAgain:true}),
 requestPermissionsAsync:async()=>{permissions++;requested=true;return {granted:true};},
 getExpoPushTokenAsync:async()=>({data:token}),
 addNotificationResponseReceivedListener:f=>{responseListener=f;return {remove(){responseListener=null;}};},
 addPushTokenListener:()=>({remove(){}}),getLastNotificationResponseAsync:async()=>null,clearLastNotificationResponseAsync:async()=>{},
};
global.fetch=async(url,opt)=>{
 const {hostname,pathname}=new URL(url);const b=opt.body&&opt.headers['Content-Type']==='application/json'&&JSON.parse(opt.body);
 const out=(body,status=200)=>({status,ok:status<400,json:async()=>body});
 if(pathname.endsWith('accounts:signInWithPassword'))return out({localId:owner,idToken:'initial',refreshToken:'r',expiresIn:3600});
 if(pathname.endsWith('accounts:lookup'))return out({users:[{localId:owner,email:'user@example.invalid',emailVerified:true}]});
 if(hostname==='securetoken.googleapis.com'){
  freshCalls++;
  return out({user_id:owner,id_token:'fresh',refresh_token:'r2',expires_in:3600,project_id:'demo-frammanager'});
 }
 if(hostname==='push.example.invalid'){
  if(pathname.includes('/notification-devices/')){
   if(opt.method==='GET')return preflightFail?out({},503):out({available:true});
   if(opt.method==='PUT'){assert.deepEqual(b,{token,platform:'android',consent:true});registered=true;return out({registered:true});}
   if(opt.method==='DELETE'){
    if(removeFail)throw Error('no simulated network');
    registered=false;return out({registered:false});
   }
  }
  assert.equal(pathname,'/v1/me/notification-alerts/opaque');assert.equal(opt.headers.Authorization,'Bearer fresh');tappedCalls++;
  return out({kind:'support-reply',ticketId});
 }
 if(hostname==='firestore.googleapis.com'){
  assert.match(pathname,/frammanagerSupportTickets\/5{32}/);
  if(pathname.endsWith(':runQuery'))return out([]);
  return out({name:'projects/demo-frammanager/databases/(default)/documents/frammanagerSupportTickets/'+ticketId,
   fields:{createdAt:{timestampValue:'2026-12-21T08:30:00Z'},ownerUid:{stringValue:owner},subject:{stringValue:'Signalement de recette'},status:{stringValue:'open'}}});
 }
 throw Error('unexpected transport in smoke');
};
(async()=>{
 await loadApp();await render();await tap('Plus tard');await tap('Paramètres');has('Notifications Android');assert.equal(permissions,0);
 await tap('Connexion');await input('Adresse e-mail','user@example.invalid');await input('Mot de passe','Fictif-test-782!');
 await tap('Me connecter');await back();
 await tap('Activer les notifications Android');has('serveur des notifications est indisponible');assert.equal(permissions,0);
 preflightFail=false;
 await tap('Activer les notifications Android');has('Appareil inscrit');assert.equal(permissions,1);assert.equal(registered,true);
 assert.equal(rows.get('frammanager.push.install.v1').includes(token),false);assert.equal(secureRows.size,1);
 assert.equal(typeof responseListener,'function');
 const payload={notification:{request:{content:{data:{type:'organisation-alert',alertId:'opaque'}}}}};
 await act(async()=>{responseListener(payload);await timeout();await timeout();});
 has('Signalement de recette');assert.equal(freshCalls,1);assert.equal(tappedCalls,1);
 await back();await tap('Se déconnecter');has('Le retrait de cet appareil n’est pas confirmé');
 assert(choose('Se déconnecter'));assert.equal(registered,true);
 removeFail=false;await tap('Se déconnecter');assert(!choose('Se déconnecter'));assert.equal(registered,false);
 assert.equal(JSON.parse(rows.get('frammanager.push.install.v1')).ownerUid,null);assert.equal(secureRows.size,0);
 assert.equal(JSON.parse(rows.get('frammanager-v2-local-state-v1')).organisations.length,0);
 await act(async()=>{responseListener(payload);await timeout();});
 assert.equal(tappedCalls,1);
 await act(async()=>root.unmount());
 console.log('Push JSX simulé : précontrôle KO sans permission, opt-in / enrôlement, toucher avec jeton frais et accès support, déconnexion différée hors ligne puis retrait confirmé ; zéro push réel.');
})().catch(async e=>{console.error(e);if(root)await act(async()=>root.unmount());process.exitCode=1;});
