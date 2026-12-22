const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=(name)=>R.forwardRef((props,ref)=>R.createElement(name,{...props,ref}));
let lastAlert=null, raw=null, frame=null, shared=null;
global.requestAnimationFrame=fn=>(frame=fn,1);
global.cancelAnimationFrame=()=>{frame=null;};
const flatten=v=> Array.isArray(v)?Object.assign({},...v.map(flatten)):v||{};
const rn={
 ...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch','StatusBar','SafeAreaView','SafeAreaProvider','KeyboardAvoidingView','ActivityIndicator','Modal'].map(n=>[n,fake(n)])),
 StyleSheet:{create:v=>v,flatten,hairlineWidth:1},Platform:{OS:'android',select:o=>o.android??o.default},useWindowDimensions:()=>({width:Number(process.env.FRAM_TEST_WIDTH)||360,height:Number(process.env.FRAM_TEST_HEIGHT)||720,scale:2,fontScale:1}),
 Keyboard:{metrics:()=>undefined,addListener:()=>({remove(){}})},BackHandler:{addEventListener:()=>({remove(){}})},Linking:{openURL:async()=>{}},
 Alert:{alert:title=>{lastAlert=title;}},UIManager:{},findNodeHandle:()=>null,Dimensions:{get:()=>({width:Number(process.env.FRAM_TEST_WIDTH)||360,height:Number(process.env.FRAM_TEST_HEIGHT)||720})}
};
rn.TextInput.State={currentlyFocusedInput:()=>null};
const files=new Map();
const kv={getItem:async k=>k==='frammanager-v2-local-state-v1'?raw:files.get(k)??null,setItem:async(k,x)=>{
 files.set(k,x);
 if(k==='frammanager-v2-local-state-v1')raw=x;
}};
const mocks={'react-native':rn,'react-native-safe-area-context':rn,'expo-status-bar':rn,'expo-sqlite/kv-store':kv,'expo-updates':{isEnabled:false},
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
async function input(label,value,index=0){const n=root.root.findAllByType('TextInput').filter(x=>x.props.accessibilityLabel===label)[index];assert(n,'Champ absent : '+label);await act(async()=>n.props.onChangeText(value));}
const back=()=>tap('Retour');
async function toggle(label,value,index=0){const n=root.root.findAllByType('Switch').filter(x=>x.props.accessibilityLabel===label)[index];assert(n,'Interrupteur absent : '+label);await act(async()=>{await n.props.onValueChange(value);await timeout();});}
async function follow(label,target){await tap(label);has(target); await back();}
(async()=>{
 await loadApp();
 await render();
 has('Entreprises');
 assert(choose('Démarrer le guide'));
 await tap('Démarrer le guide');has('Bande de démonstration');await tap('Écouter cette étape');
 await tap('Questions du guide');await input('Votre question','Mon lien de confirmation est introuvable');
 await tap('Afficher la réponse');has('Spam ou Indésirables');has('Vérifier mon adresse');await tap('Masquer les questions du guide');
 for(const label of ['Rapports de la bande','Magasin de démonstration','Pharmacie','Faire un inventaire','Exporter un PDF']){await tap('Suivant');has(label);}
 await tap('Terminer');has('Entreprises');assert(!choose('Démarrer le guide'));assert.equal(JSON.parse(raw).organisations.length,0);
 const scroller=root.root.findByType('ScrollView');
 scroller.props.onLayout({});
 assert.equal(typeof frame,'function');
 const callback=frame;
 frame=null;
 await act(async()=>callback());
 has('Entreprises');
 await tap('Paramètres');has('Affichage');
 assert(!choose('Console de super-administration'));
 const h=root.root.findAllByType('View').filter(x=>x.props.style?.minHeight===52);assert(h.length);
 const backButton=choose('Retour'); assert.equal(backButton.props.style({pressed:false}).height,44);
 assert(!choose('Grande'));assert(!choose('Mise à jour de l’application'));
 has('Non synchronisées');await tap('Suivre le guide');has('Bande de démonstration');await tap('Quitter le guide');has('Affichage');
 await tap('Taille du texte : Standard');await tap('Grande');assert.equal(JSON.parse(raw).devicePreferences.textSize,'l');await back();has('Entreprises');
 await tap('＋ Créer une entreprise');has('Créer mon espace local');await input('Votre nom','Essai sur simulateur');await tap('Créer et continuer');has('Créer une entreprise');
 await input('Nom de l’entreprise','Entreprise essai');await tap('Créer l’entreprise');has('Entreprise essai');
 await follow('Invitations','Codes');await follow('Évolution','Bandes en cours');await follow('Modules','Suivre le stock');
 await tap('Créer ma première ferme');await input('Nom de la ferme','Ferme essai');await tap('Créer la ferme');has('Ferme essai');
 const original=raw;
 await tap('Assistant expert avicole');
 await tap('Calculer l’effectif selon mon budget');
 const {labels,phaseLabels}=require('../../mobile/features/assistant/sizing.cjs');
 for(const [k,v] of Object.entries({capital:140000,reserve:10000,capacity:150,weight:2,fixed:10000,equipment:5000,depreciation:1000,chick:400,unit:100,loss:5}))await input(labels[k],String(v));
 await tap('Étape suivante');
 for(const [k,v] of Object.entries({grams:3000,pack:50,amount:10000}))await input(phaseLabels[k],String(v));
 has('100 poussins');
 await tap('Enregistrer les scénarios');
 await tap('Fermer • Assistant expert avicole');
 await tap('Assistant expert avicole');
 has('100 poussins');
 await input(labels.capacity,'70');
 has('70 poussins');
 await tap('Fermer • Assistant expert avicole');
 const {assistantFiles,backupMutation,...afterStudy}=JSON.parse(raw);
 assert.equal(assistantFiles.rows.length,1);
 assert.deepEqual(afterStudy.organisations,JSON.parse(original).organisations,'Aucun stock ou registre modifié');
 await follow('Archives','Aucune bande archivée');await follow('Accès à la ferme','Propriétaire');await follow('Paramètres de la ferme','Types d’aliment');
 await tap('＋ Nouvelle bande');await input('Nom de la bande','Bande essai');await input('Nombre de sujets reçus','100');await tap('Créer la bande');has('Bande essai');has('100 sujets');
 await follow('Rapports','Rapports');await follow('Ventes','Ventes');await follow('Dépenses','Dépenses');await follow('Résultat','Résultat');await follow('Paramètres de la bande','Paramètres');
 await tap('Terminer et archiver la bande');assert.match(lastAlert,/archiver/);assert(!JSON.parse(raw).organisations[0].farms[0].bands[0].archived);
 await tap('Magasin');await tap('Créer un magasin');await input('Nom du magasin','Magasin essai');await tap('Créer le magasin');has('Magasin essai');
 await tap('Nouvel achat');has('Saisir des achats');
 await tap('Ajouter un aliment acheté');await input('Nom de l’aliment','Aliment essai');await input('Prix du sac (FCFA)','8000');await tap('Enregistrer');has('Saisir des achats');
 await tap('Article');await tap('Aliment · Aliment essai');await input('Quantité achetée (sac)','2');await input('Montant total (FCFA)','16000');has('Prix unitaire calculé'); await tap('Enregistrer les achats');has('Magasin essai');
 await follow('Faire un inventaire','Inventaire');await follow('Historique des stocks','Achat : Aliment');await follow('Estimer les besoins','Prévision alimentaire');
 
 await tap('Nouvelle formule alimentaire');await input('Nom de la formule','Belgo');
 await tap('＋ Ajouter un ingrédient');await input('Ingrédient 1','Maïs');
 await tap('＋ Ajouter un ingrédient');await input('Ingrédient 2','Son');await toggle('Acheté au sac',true,1);await input('Poids du sac acheté (kg)','40');
 await tap('＋ Ajouter un âge');await input('Nom de l’âge','Pré-démarrage');await input('Premier jour','1');await input('Dernier jour','15');await input('Quantité (kg)','100');
 await tap('＋ Ajouter un âge');await input('Nom de l’âge','Finition');await input('Premier jour','16');await toggle('Jusqu’à la fin',true);
 await input('Quantité (kg)','80');await input('Quantité (kg)','20',1);has('100 kg');has('2 sacs de 50 kg');
 await tap('Enregistrer la formule');
 await follow('Modifier une formule','Modifier une formule');await tap('Mettre à jour les prix');await tap('Belgo');
 await input('Maïs · FCFA pour 1 kg','150');await input('Son · FCFA pour un sac de 40 kg','4500');has('7 125 FCFA / sac');has('7 500 FCFA / sac');
 await toggle('Entreprise essai',true);await toggle('Bande essai',true);await tap('Vérifier le tarif');has('1 bande(s) concernée(s)');
 await tap('Confirmer et appliquer');has('Tarif 1');has('7 500 FCFA / sac');
 const store=require(dir+'/features/feed/model.cjs'),saved=JSON.parse(raw), flock=saved.organisations[0].farms[0].bands[0];
 const recent=new Date();const ym=[recent.getFullYear(),String(recent.getMonth()+1).padStart(2,'0'),String(recent.getDate()).padStart(2,'0')].join('-');
 assert.equal(store.reference(saved,flock,recent.toISOString().slice(0,10)>ym?recent.toISOString().slice(0,10):ym)?.price,7500);
 await back();has('Choisissez la recette à tarifer');await back(); await follow('Historique des tarifs','Historique');await follow('Renseigner le prix d’un aliment acheté','Prix');
 await act(async()=>root.unmount()); await render(); has('Entreprise essai'); assert.equal(JSON.parse(raw).organisations[0].farms[0].bands[0].name,'Bande essai');
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Assistant expert avicole');await tap('Scénario C');
 await input('Début (AAAA-MM-JJ)',ym);await input('Poussins reçus vivants','100');await tap('Étape suivante');
 await tap('Magasin essai • Belgo • tarif 1 du '+ym);
 await input('Pré-démarrage J1–15 • g par poussin','1000');await input('Finition J16–fin • g par poussin','1000');
 has('7500 FCFA / 50 kg');has('7125 FCFA / 50 kg');has('Son • besoin 20 kg');has('Maïs • besoin 180 kg');
 await tap('Fermer • Assistant expert avicole');await back();await tap('Modules');await toggle('Pharmacie',true);
 await tap('Pharmacie');assert(choose('Nouvel achat'));assert(choose('Faire un inventaire'));assert(choose('Prévisions de stock'));
 await tap('Nouvel achat');await tap('Nouveau produit');await input('Nom du produit','Produit essai');await tap('Créer et saisir l’achat');
 await input('Quantité achetée','500');await input('Prix total (FCFA)','5000');await tap('Enregistrer l’achat');
 const vetData=()=>JSON.parse(raw).organisations[0].farms[0].inventory.vet;
 assert.equal(vetData().movements.at(-1).receipt.amountTotal,5000);
 await back();await tap('Faire un inventaire');await tap('Produit essai');await input('Quantité réellement trouvée (g)','80');await tap('Valider le comptage');
 assert.equal(vetData().movements.at(-1).countedMilli,80000);
 await back();await tap('Prévisions de stock');await input('Nombre de sujets','100');await tap('Calculer la prévision');has('Aucune bande terminée');
 await act(async()=>root.unmount());
 const seeded=JSON.parse(raw),farm=seeded.organisations[0].farms[0],item=farm.inventory.vet.items[0];
 farm.bands.push(...[1,2,3].map(i=>({...farm.bands[0],id:'archive-'+i,name:'Historique '+i,received:100,type:'chair',arrivalDate:'2026-04-01',archived:true,archivedAt:'2026-04-01',reports:{'2026-04-01':{products:[{catalogId:item.id,unit:'g',quantity:100}]}}})));
 raw=JSON.stringify(seeded);await render();
 await tap('Pharmacie');await tap('Prévisions de stock');await input('Nombre de sujets','100');assert(!choose('Exporter le PDF'));await tap('Calculer la prévision');
 assert(root.root.findAllByType('Text').some(n=>/Manque\s*:\s*20\s*g/.test(text(n))),root.root.findAllByType('Text').map(text).join(' | '));await tap('Exporter le PDF');assert.equal(shared,'file:///devis.pdf');
 await input('Nombre de sujets','120');assert(!choose('Exporter le PDF'));
 await act(async()=>root.unmount());
 console.log('Parcours réel JSX simulé: Accueil, Paramètres, Retour de 44dp, persistance, Entreprise, Ferme, Bande, Rapports, Ventes, Dépenses, Résultat, annulation de l’archivage, achat et application du tarif Magasin, Pharmacie (achat, inventaire, prévision et partage PDF simulé).');
})().catch(e=>{console.error(e);process.exitCode=1;});
