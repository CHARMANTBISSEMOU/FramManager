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
 const access=require('../../mobile/features/access/model.cjs'),profile=require('../../mobile/features/access/local-profile.cjs'),partners=require('../../mobile/features/partners/model.cjs');
 let state=profile.createLocalProfile(access.initialState(),'local-qa-partners-ui','Recette comptes');
 state=access.createCompany(state,{id:'org',name:'Entreprise partenaires'});
 for(const [fid,bid,name] of [['f1','b1','Nord'],['f2','b2','Sud'],['f3','b3','Est']]){
  state=access.createFarm(state,'org',{id:fid,name:'Ferme '+name});
  state=access.createBand(state,'org',fid,{id:bid,name:'Bande '+name,type:'Chair',arrivalDate:'2026-12-01',received:100});
 }
 raw=JSON.stringify(state);
 await loadApp();await render();
 await tap('Paramètres');await tap('Comptes des partenaires');await tap('Entreprise partenaires');
 await tap('＋ Créer un compte partenaire');await input('Nom du partenaire','Partenaire Test');await input('Capital de départ (FCFA)','1000000');await tap('Enregistrer');
 await tap('Partenaire Test');has('Capital global actualisé');
 await tap('＋ Entrée');await input('Montant (FCFA)','200000');await tap('Enregistrer le mouvement');
 await tap('− Sortie');await tap('Libellé');await tap('Construction de bâtiment');await input('Montant (FCFA)','100000');await tap('Enregistrer le mouvement');has('Construction de bâtiment');
 let current=JSON.parse(raw),acct=current.organisations[0].partnerAccounts[0];assert.equal(partners.ledger(current.organisations[0],acct.id).balance,1100000);
 await back();await back();await back();await tap('Accueil');await tap('Entreprise partenaires');
 await tap('Ferme Nord');await tap('Bande Nord');await tap('Paramètres de la bande');await tap('Modifier');await tap('Choisir un partenaire existant');await tap('Partenaire Test');await input('Sujets du participant 1','100');await tap('Enregistrer la répartition');
 current=JSON.parse(raw);assert.equal(current.organisations[0].farms[0].bands[0].participants[0].capital,1100000);
 await back();await tap('Résultat');await tap('Résultat par participant');has('Compte global');await tap('Mouvements du participant');await tap('− Sortie');await tap('Libellé');await tap('Prêt accordé');await input('Montant (FCFA)','50000');await tap('Enregistrer le mouvement');has('Prêt accordé');
 current=JSON.parse(raw);assert.equal(partners.ledger(current.organisations[0],acct.id).balance,1050000);
 await back();await tap('Modifier le capital et les retraits');has('Information uniquement');assert(!choose('Capital global actualisé'),'Le capital global ne doit plus écraser le capital initial');
 assert.equal(root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel==='Capital initial (FCFA)').props.value,'1100000');
 await tap('Enregistrer');current=JSON.parse(raw);assert.equal(current.organisations[0].farms[0].bands[0].participants[0].capital,1100000);
 const result=require('../../mobile/features/sales/result.cjs');assert.equal(result.getResult(current.organisations[0].farms[0].bands[0]).participants[0].soldeRestant,1050000);
 assert.equal(result.pdfSource(current.organisations[0].farms[0].bands[0],'part',current.organisations[0].farms[0].bands[0].participants[0].id).participants[0].soldeRestant,1050000);
 await back();await back();await back();await back();has('Ferme Sud');
 await tap('Ferme Sud');await tap('Bande Sud');await tap('Paramètres de la bande');await tap('Modifier');await tap('Choisir un partenaire existant');await tap('Partenaire Test');await input('Sujets du participant 1','100');await tap('Enregistrer la répartition');
 current=JSON.parse(raw);assert.equal(current.organisations[0].farms[1].bands[0].participants[0].capital,1050000);
 assert.equal(partners.ledger(current.organisations[0],acct.id).balance,1050000);
 await act(async()=>root.unmount());await render();await tap('Paramètres');await tap('Comptes des partenaires');await tap('Entreprise partenaires');await tap('Partenaire Test');has('Prêt accordé');has('Construction de bâtiment');
 await tap('Corriger le capital de départ');await input('Capital de départ corrigé (FCFA)','1200000');await input('Motif de la correction','Erreur de saisie');await tap('Enregistrer la correction');has('Corrections du capital de départ');
 current=JSON.parse(raw);assert.equal(partners.ledger(current.organisations[0],acct.id).balance,1250000);
 await back();await back();await back();await tap('Accueil');await tap('Entreprise partenaires');await tap('Ferme Est');await tap('Bande Est');await tap('Paramètres de la bande');await tap('Modifier');await tap('＋ Ajouter un participant');await input('Nom du participant 1','Nouveau partenaire');await input('Sujets du participant 1','100');await tap('Enregistrer la répartition');
 await tap('Associer le compte · Nouveau partenaire');await tap('Créer un compte pour ce participant');await input('Capital de départ (FCFA)','700000');await tap('Créer et associer');has('Compte global · Nouveau partenaire');
 current=JSON.parse(raw);const newAccount=current.organisations[0].partnerAccounts.find(x=>x.name==='Nouveau partenaire');assert(newAccount);assert.equal(partners.ledger(current.organisations[0],newAccount.id).balance,700000);assert.equal(current.organisations[0].farms[2].bands[0].participants[0].partnerLink.accountId,newAccount.id);
 await act(async()=>root.unmount());console.log('Parcours comptes partenaires Android simulé : solde, mouvements, deux fermes et réouverture vérifiés.');
})().catch(error=>{console.error(error);process.exitCode=1;});
