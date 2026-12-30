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
 Alert:{alert:(title,message,actions)=>{lastAlert={title,message,actions};}},UIManager:{},findNodeHandle:()=>null,Dimensions:{get:()=>({width:360,height:720})}
};
rn.TextInput.State={currentlyFocusedInput:()=>null};
const mocks={'react-native':rn,'react-native-safe-area-context':rn,'expo-status-bar':rn,'expo-sqlite/kv-store':{getItem:async()=>raw,setItem:async(_,x)=>raw=x},'expo-updates':{isEnabled:false},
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

(async()=>{
 await loadApp();await render();
 await tap('＋ Créer une entreprise');await input('Votre nom','Essai corbeille');await tap('Créer et continuer');
 await input('Nom de l’entreprise','Entreprise essai');await tap('Créer l’entreprise');
 await tap('Créer ma première ferme');await input('Nom de la ferme','Ferme essai');await tap('Créer la ferme');
 await tap('＋ Nouvelle bande');await input('Nom de la bande','Erreur de bande');await input('Nombre de sujets reçus','100');await tap('Créer la bande');
 await tap('Supprimer la bande');has('La bande sera placée dans la corbeille');assert.equal(choose('Placer dans la corbeille').props.disabled,true);
 await input('Recopiez le nom : Erreur de bande','Erreur');assert.equal(choose('Placer dans la corbeille').props.disabled,true);
 await input('Recopiez le nom : Erreur de bande','Erreur de bande');await tap('Placer dans la corbeille');
 has('Aucune bande en cours accessible');let farm=JSON.parse(raw).organisations[0].farms[0];
 assert.equal(farm.bands.length,0);assert.equal(farm.trashedBands[0].band.received,100);
 await tap('Historique des bandes');await tap('Archives');has('Aucune bande archivée');await back();
 await tap('Corbeille des bandes');has('Erreur de bande');await tap('Restaurer la bande');assert.equal(lastAlert.title,'Restaurer la bande ?');
 await act(async()=>{await lastAlert.actions.find(x=>x.text==='Restaurer').onPress();await timeout();});
 has('Aucune bande dans la corbeille.');await back();await back();has('Erreur de bande');
 farm=JSON.parse(raw).organisations[0].farms[0];assert.equal(farm.bands.length,1);assert.equal(farm.trashedBands.length,0);
 await tap('Erreur de bande');await tap('Terminer et archiver la bande');await act(async()=>{await lastAlert.actions.find(x=>x.text==='Archiver').onPress();await timeout();});
 await tap('Supprimer la bande');await input('Recopiez le nom : Erreur de bande','Erreur de bande');await tap('Placer dans la corbeille');
 await tap('Historique des bandes');await tap('Archives');has('Aucune bande archivée');await back();
 await tap('Corbeille des bandes');has('Terminée');await tap('Restaurer la bande');await act(async()=>{await lastAlert.actions.find(x=>x.text==='Restaurer').onPress();await timeout();});await back();await tap('Archives');has('Erreur de bande');
 await act(async()=>root.unmount());console.log('Parcours corbeille Android simulé réussi (bande active puis archivée).');
})().catch(error=>{console.error(error);process.exitCode=1;});
