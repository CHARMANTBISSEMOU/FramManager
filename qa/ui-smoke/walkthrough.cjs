const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=(name)=>R.forwardRef((props,ref)=>R.createElement(name,{...props,ref}));
let lastAlert=null, lastButtons=[], raw=null, frame=null, shared=null;
global.requestAnimationFrame=fn=>(frame=fn,1);
global.cancelAnimationFrame=()=>{frame=null;};
const flatten=v=> Array.isArray(v)?Object.assign({},...v.map(flatten)):v||{};
const rn={
 ...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch','StatusBar','SafeAreaView','SafeAreaProvider','KeyboardAvoidingView','ActivityIndicator','Modal'].map(n=>[n,fake(n)])),
 StyleSheet:{create:v=>v,flatten,hairlineWidth:1},Platform:{OS:'android',select:o=>o.android??o.default},useWindowDimensions:()=>({width:360,height:720,scale:2,fontScale:1}),
 AppState:{currentState:'active',addEventListener:()=>({remove(){}})},Keyboard:{metrics:()=>undefined,addListener:()=>({remove(){}})},BackHandler:{addEventListener:()=>({remove(){}})},Linking:{openURL:async()=>{}},
 Alert:{alert:(title,message,buttons)=>{lastAlert=title;lastButtons=buttons??[];}},UIManager:{},findNodeHandle:()=>null,Dimensions:{get:()=>({width:360,height:720})}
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
function rightHeader(label){const row=root.root.findAllByType('View').find(v=>flatten(v.props.style).justifyContent==='space-between'&&v.findAllByType('Pressable').some(x=>x.props.accessibilityLabel===label)&&v.findAllByType('Pressable').some(x=>x.props.accessibilityLabel==='Retour'));assert(row,'En-tête espacé absent');const labels=row.findAllByType('Pressable').map(x=>x.props.accessibilityLabel);assert(labels.indexOf('Retour')<labels.indexOf(label));}
async function tap(label){const n=choose(label);assert(n,'Bouton absent : '+label+' / '+root.root.findAllByType('Pressable').map(x=>x.props.accessibilityLabel||text(x.findAllByType('Text')[0])).join(', '));assert.notEqual(n.props.disabled,true,'Bouton désactivé : '+label);await act(async()=>{await n.props.onPress();await timeout();});}
async function input(label,value){const n=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);assert(n,'Champ absent : '+label);await act(async()=>n.props.onChangeText(value));}
function insideBlueForm(label,color='#E3F2FD'){
 const field=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);
 assert(field,'Champ absent : '+label);
 let node=field.parent;
 while(node){if(flatten(node.props.style).backgroundColor===color)return;node=node.parent;}
 assert.fail('Fond bleu clair absent autour de '+label);
}
async function hold(label){const n=choose(label);assert(n&&typeof n.props.onLongPress==='function','Appui long absent : '+label);await act(async()=>{n.props.onLongPress();await timeout();});}
async function alertOption(label){const button=lastButtons.find(x=>x.text===label);assert(button,'Option absente : '+label);await act(async()=>{await button.onPress?.();await timeout();});}
const back=()=>tap('Retour');
async function toggle(label,value){const n=root.root.findAllByType('Switch').find(x=>x.props.accessibilityLabel===label);assert(n,'Interrupteur absent : '+label);await act(async()=>{await n.props.onValueChange(value);await timeout();});}
async function follow(label,target){await tap(label);has(target); await back();}
(async()=>{
 await loadApp();
 await render();
 has('Entreprises');
 const compactHomeHeader=root.root.findAllByType('View').find(v=>flatten(v.props.style).minHeight===48&&v.findAllByType('Text').some(t=>text(t)==='FM'));
 assert(compactHomeHeader,'En-tête FM compact absent');
 assert.equal(flatten(compactHomeHeader.props.style).paddingVertical,5);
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
 has('Non synchronisées');await tap('Réinitialiser mes données');has('Réinitialiser mes données');has('Non connecté');assert(!choose('Effacer ici et sur Firebase'));assert(choose('Connexion Firebase'));await back();await tap('Suivre le guide');has('Bande de démonstration');await tap('Quitter le guide');has('Affichage');
 await tap('Taille du texte : Standard');await tap('Grande');assert.equal(JSON.parse(raw).devicePreferences.textSize,'l');await back();has('Entreprises');
 await tap('＋ Créer une entreprise');has('Créer mon espace local');await input('Votre nom','Essai sur simulateur');await tap('Créer et continuer');has('Créer une entreprise');
 await input('Nom de l’entreprise','Entreprise essai');await tap('Créer l’entreprise');has('Entreprise essai');
 const companyId=JSON.parse(raw).organisations[0].id;rightHeader('Paramètres de l’entreprise');
 assert(!choose('Modifier l’entreprise'));assert(!choose('Modules'));assert(!choose('Invitations'));assert(!choose('Évolution'));
 await tap('Paramètres de l’entreprise');has('Paramètres de l’entreprise');assert(!choose('Paramètres de l’entreprise'));
 await tap('Modifier l’entreprise');has('Modifier l’entreprise');
 await input('Nom de l’entreprise','Entreprise renommée');await tap('Enregistrer le nom');has('Entreprise renommée');
 assert.equal(JSON.parse(raw).organisations[0].id,companyId);
 await back();await tap('Accueil');has('Entreprise renommée');await tap('Entreprise renommée');
 await tap('Paramètres de l’entreprise');await tap('Modifier l’entreprise');await input('Nom de l’entreprise','Entreprise essai');await tap('Enregistrer le nom');has('Entreprise essai');

 await follow('Invitations','Codes');await follow('Modules','Suivre le stock');await back();
 await tap('Suivi et échanges');await follow('Évolution','Bandes en cours');await follow('Chat de l’entreprise','Chat');await back();
 await tap('Créer ma première ferme');await input('Nom de la ferme','Ferme essai');await tap('Créer la ferme');has('Ferme essai');
 rightHeader('Paramètres de la ferme');assert(!choose('Archives'));assert(!choose('Corbeille des bandes'));assert(!choose('Ouvrir le Magasin'));assert(!choose('Accès à la ferme'));
 await tap('Historique des bandes');await follow('Archives','Aucune bande archivée');await follow('Corbeille des bandes','Aucune bande dans la corbeille');await back();
 await tap('Magasin et modules liés');await follow('Ouvrir le Magasin','Mes magasins');await follow('Modules liés','Modules liés à cette ferme');await back();
 await tap('Paramètres de la ferme');assert(!choose('Paramètres de la ferme'));await follow('Accès à la ferme','Propriétaire');await follow('Modifier les paramètres','Types d’aliment');await back();
 await tap('＋ Nouvelle bande');await input('Nom de la bande','Bande essai');await input('Nombre de sujets reçus','100');await tap('Créer la bande');has('Bande essai');has('100 sujets');
 await follow('Rapports','Rapports');await follow('Ventes','Ventes');await follow('Dépenses','Dépenses');await follow('Résultat','Résultat');await follow('Paramètres de la bande','Paramètres');
 await tap('Terminer et archiver la bande');assert.match(lastAlert,/archiver/);assert(!JSON.parse(raw).organisations[0].farms[0].bands[0].archived);
 await tap('Magasin');await tap('Créer un magasin');await input('Nom du magasin','Magasin essai');await tap('Créer le magasin');has('Magasin essai');
 await tap('Nouvel achat');has('Saisir des achats');
 await tap('Ajouter un aliment acheté');await input('Nom de l’aliment','Aliment essai');await input('Prix du sac (FCFA)','8000');await tap('Enregistrer');has('Saisir des achats');
 await tap('Article');await tap('Aliment · Aliment essai');await input('Quantité achetée (sac)','2');await input('Montant total (FCFA)','16000');has('Prix unitaire calculé'); await tap('Enregistrer les achats');has('Magasin essai');
 await follow('Faire un inventaire','Inventaire');await follow('Historique des stocks','Achat : Aliment');await follow('Estimer les besoins','Prévision alimentaire');
 
 await tap('Nouvelle formule alimentaire');await input('Nom de la formule','Formule essai');
 await tap('＋ Ajouter un ingrédient');await input('Ingrédient 1','Maïs');
 await tap('＋ Ajouter un âge');await input('Nom de l’âge','Finition');await input('Premier jour','1');
 await toggle('Jusqu’à la fin',true);await input('Quantité (kg)','100');has('100 kg');has('2 sacs de 50 kg');
 await tap('Enregistrer la formule');
 await follow('Modifier une formule','Modifier une formule');await tap('Mettre à jour les prix');await tap('Formule essai');
 await input('Maïs · FCFA pour 1 kg','150');has('7 500 FCFA / sac');
 await toggle('Entreprise essai',true);await toggle('Bande essai',true);await tap('Vérifier le tarif');has('1 bande(s) concernée(s)');
 await tap('Confirmer et appliquer');has('Tarif 1');has('7 500 FCFA / sac');
 const store=require(dir+'/features/feed/model.cjs'),saved=JSON.parse(raw), flock=saved.organisations[0].farms[0].bands[0];
 const recent=new Date();const ym=[recent.getFullYear(),String(recent.getMonth()+1).padStart(2,'0'),String(recent.getDate()).padStart(2,'0')].join('-');
 assert.equal(store.reference(saved,flock,recent.toISOString().slice(0,10)>ym?recent.toISOString().slice(0,10):ym)?.price,7500);
 await back();has('Choisissez la recette à tarifer');await tap('Formule essai');
 has('Prix repris du tarif 1');has('Coût du sac de 50 kg par âge');
 assert.equal(root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel==='Maïs · FCFA pour 1 kg').props.value,'150');
 has('7 500 FCFA / sac');await input('Maïs · FCFA pour 1 kg','160');has('8 000 FCFA / sac');
 await toggle('Entreprise essai',true);await toggle('Bande essai',true);await tap('Vérifier le tarif');await tap('Confirmer et appliquer');has('Tarif 2');has('8 000 FCFA / sac');
 const repriced=JSON.parse(raw);
 assert.equal(store.reference(repriced,repriced.organisations[0].farms[0].bands[0],ym)?.price,8000);
 await back();has('Choisissez la recette à tarifer');await back(); await follow('Historique des tarifs','Historique');await follow('Renseigner le prix d’un aliment acheté','Prix');
 await act(async()=>root.unmount()); await render(); has('Entreprise essai'); assert.equal(JSON.parse(raw).organisations[0].farms[0].bands[0].name,'Bande essai');
 await tap('Entreprise essai');await tap('Paramètres de l’entreprise');await tap('Modules');await toggle('Pharmacie',true);await back();await back();await tap('Ferme essai');await tap('Magasin et pharmacie');await follow('Ouvrir la Pharmacie','Actions de la pharmacie');await back();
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
 await act(async()=>root.unmount());await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Rapports');await tap('Saisir des rapports');
 const open=root.root.findAllByType('Pressable').find(n=>n.findAllByType('Text').some(t=>text(t).startsWith('Ouvrir les ')));assert(open);
 await act(async()=>{await open.props.onPress();await timeout();});
 assert(!root.root.findAllByType('TextInput').some(x=>x.props.accessibilityLabel==='Quantité'));
 has('0 sacs');has('0 morts');
 await input('Aliment consommé (sacs)','2');has('2 sacs');has('Provisoire');
 await tap('Chauffage');insideBlueForm('Quantité');await tap('Type de chauffage');await tap('Gaz');await input('Quantité','2');await input('Prix unitaire','2000');has('Total chauffage du jour');
 await tap('＋ Ajouter une ligne');insideBlueForm('Quantité consommée (g ou ml)');await tap('Créer dans la pharmacie');insideBlueForm('Nom du produit','#D6EBFA');await input('Nom du produit','Produit liquide');
 await tap('Catégorie (facultative)');await tap('Vitamines');await tap('Unité de mesure');await tap('L');await input('Quantité directe (L, facultatif)','2');
 await tap('Créer et utiliser');await input('Quantité consommée (ml)','100');
 assert(!root.root.findAllByType('TextInput').some(x=>String(x.props.accessibilityLabel).startsWith('Prix par ')));
 has('Montant : prix à compléter');await tap('Enregistrer');
 const currentBand=()=>JSON.parse(raw).organisations[0].farms[0].bands[0];
 const currentReport=()=>Object.values(currentBand().reports)[0];
 assert.equal(currentReport().sacks,2);assert.equal(currentReport().feedRate.price,8000,JSON.stringify({report:currentReport(),tariffs:currentBand().datedFeedTariffs,arrival:currentBand().arrivalDate}));
 assert.equal(currentReport().heating,4000);assert.equal(currentReport().products[0].price,null);
 await act(async()=>root.unmount());await render();await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Dépenses');await tap('Aliment');
 has('Consommation par âge et tarif');has('Finition');has('Formule essai');has('16 000 FCFA');
 await tap('Associer un tarif');has('Bande essai');assert(choose('Associer un tarif existant'));assert(choose('Créer un nouveau tarif'));assert(!choose('Nouvel achat'));
 await tap('Associer un tarif existant');has('8 000 FCFA / sac');await tap('Tarif 2 · Formule essai');has('Prix du sac de 50 kg par âge');has('8 000 FCFA / sac');assert(choose('Appliquer ce tarif à cette bande'));
 assert(!root.root.findAllByType('Text').some(x=>text(x)==='Maïs'));await tap('Voir les prix des ingrédients');has('Maïs');has('160 FCFA');await back();await tap('Appliquer ce tarif à cette bande');has('Consommation par âge et tarif');
 await tap('Associer un tarif');await tap('Créer un nouveau tarif');await tap('Formule essai');has('Prix repris du tarif 2');assert.equal(root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel==='Maïs · FCFA pour 1 kg').props.value,'160');has('Votre bande est déjà cochée.');
 await input('Maïs · FCFA pour 1 kg','170');has('8 500 FCFA / sac');await tap('Vérifier le tarif');has('1 bande(s) concernée(s)');await tap('Confirmer et appliquer');has('Consommation par âge et tarif');
 assert.equal(currentReport().feedRate.price,8500);const tariffs=JSON.parse(raw).feedStores[0].tariffs;assert.equal(tariffs.at(-2).totals[0].amount,8000);assert.equal(tariffs.at(-1).targets.length,1);
 const liquid=vetData().items.find(x=>x.name==='Produit liquide');assert.equal(liquid.category,'Vitamines');assert.equal(liquid.unit,'ml');
 await act(async()=>root.unmount());await render();await tap('Pharmacie');await tap('Ferme essai');await tap('Produit liquide');await tap('Renseigner le prix de cet achat');
 await input('Prix total de l’achat (FCFA)','6000');await tap('Enregistrer le prix d’achat');
 assert.equal(currentReport().products[0].price,3);assert.equal(currentReport().products[0].quantity,100);
 assert.equal(vetData().movements.filter(x=>x.itemId===liquid.id).reduce((a,x)=>a+x.deltaMilli,0),1900000);
 // Simuler une ancienne consommation déjà déduite du stock, mais sans prix dans son rapport.
 const staleState=JSON.parse(raw),staleBand=staleState.organisations[0].farms[0].bands[0];
 const staleProduct=Object.values(staleBand.reports)[0].products[0];staleProduct.price=null;delete staleProduct.priceBasis;
 const existingVetMoves=vetData().movements.length;
 await act(async()=>root.unmount());raw=JSON.stringify(staleState);await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Dépenses');
 await act(async()=>{await timeout();});
 assert.equal(currentReport().products[0].price,3);assert.equal(vetData().movements.length,existingVetMoves);
 assert.equal(vetData().movements.filter(x=>x.itemId===liquid.id).reduce((a,x)=>a+x.deltaMilli,0),1900000);
 await act(async()=>root.unmount());await render();await tap('Pharmacie');await tap('Ferme essai');await tap('Produit liquide');
 await tap('Rectifier');has('Rectifier un achat');
 assert.equal(root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel==='Quantité achetée').props.value,'2000');
 assert.equal(root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel==='Prix total (FCFA)').props.value,'6000');
 await input('Quantité achetée','2500');await input('Prix total (FCFA)','8750');await input('Motif','Erreur de quantité et prix');
 await tap('Enregistrer la correction');has('Mouvement remplacé ou annulé');
 assert.equal(vetData().movements.filter(x=>x.itemId===liquid.id).reduce((a,x)=>a+x.deltaMilli,0),2400000);
 assert.equal(vetData().movements.filter(x=>x.itemId===liquid.id&&x.corrects).at(-1).receipt.amountTotal,8750);
 assert.equal(currentReport().products[0].price,3);

 // Two report days containing the same catalogue product give one cumulative expense.
 const stateForVet=JSON.parse(raw),bandForVet=stateForVet.organisations[0].farms[0].bands[0];
 const [firstDate,firstReport]=Object.entries(bandForVet.reports)[0];
 const nextDate=require(dir+'/features/reports/model.cjs').addDays(firstDate,1);
 bandForVet.reports[nextDate]={...firstReport,date:nextDate,sacks:null,heating:null,products:[{...firstReport.products[0],quantity:50,price:4,priceBasis:undefined}]};
 await act(async()=>root.unmount());raw=JSON.stringify(stateForVet);await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Dépenses');await tap('Produits vétérinaires');
 has('Coût cumulé par produit');
 assert.equal(root.root.findAllByType('Text').filter(x=>text(x)==='Produit liquide').length,1);
 has('500 FCFA');
 assert(!root.root.findAllByType('Text').some(x=>text(x).includes('Rapport d’origine')));
 // Ventes multi-jours : un seul enregistrement même en déficit, avec allers-retours et relecture.
 await act(async()=>root.unmount());await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');
 const opening=currentBand().live;
 await tap('Ventes');await tap('Enregistrer des ventes');await tap('Date de fin');
 const salesToday=new Date(),salesEnd=new Date(Date.UTC(salesToday.getFullYear(),salesToday.getMonth(),salesToday.getDate()+1));
 if(salesEnd.getUTCMonth()!==salesToday.getMonth())await tap('›');
 const endLabel=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(salesEnd);
 await tap(endLabel);await tap('Ouvrir les formulaires');
 await input('Quantité de la ligne 1',String(opening+1));await input('Prix unitaire de la ligne 1','2000');
 has('Cumul des ventes jusqu’au');has((opening+1)+' poulets vendus · recette nette');
 assert.equal(root.root.findAllByType('Pressable').filter(x=>x.findAllByType('Text').some(t=>text(t)==='Tout enregistrer')).length,1);
 await tap('Jour suivant ›');await input('Quantité de la ligne 1','3');await input('Prix unitaire de la ligne 1','2100');
 has((opening+4)+' poulets vendus · recette nette');
 await tap('‹ Jour précédent');has((opening+1)+' poulets vendus · recette nette');await tap('Jour suivant ›');has((opening+4)+' poulets vendus · recette nette');
 assert.equal(Object.keys(currentBand().salesRecords??{}).length,0);
 // Réouverture de l'application avec les brouillons enregistrés, aucun besoin de ressaisir de période.
 await act(async()=>root.unmount());await render();await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Ventes');
 assert.equal(Object.keys(currentBand().saleDrafts).length,2);
 await tap('Enregistrer tous les brouillons');has('Ventes enregistrées pour 2 jours');has('Écart de stock');
 assert(!choose('Enregistrer tous les brouillons'));
 assert.equal(currentBand().live,-4);assert.equal(Object.values(currentBand().salesRecords).reduce((n,v)=>n+v.quantity,0),opening+4);assert.equal(Object.keys(currentBand().saleDrafts).length,0);
 await act(async()=>root.unmount());await render();await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');has('Écart de stock');await tap('Résultat');has('Résultat de la bande');
 // Rapport journalier : les valeurs des jours suivants ne contaminent jamais les cumuls.
 await act(async()=>root.unmount());
 const cumulativeState=JSON.parse(raw),cumulativeBand=cumulativeState.organisations[0].farms[0].bands[0];
 const reportModel=require(dir+'/features/reports/model.cjs');
 const thirdDate=reportModel.addDays(firstDate,2);
 cumulativeBand.reportPeriod=reportModel.period(cumulativeBand,firstDate,'end',thirdDate);
 cumulativeBand.reports[firstDate]={...cumulativeBand.reports[firstDate],sacks:2,deaths:1};
 cumulativeBand.reports[nextDate]={...cumulativeBand.reports[nextDate],sacks:3,deaths:2};
 cumulativeBand.reports[thirdDate]={...cumulativeBand.reports[nextDate],date:thirdDate,sacks:20,deaths:10};
 cumulativeBand.reportDrafts={[firstDate]:reportModel.draftShape({...cumulativeBand,reportDrafts:{}},firstDate)};
 raw=JSON.stringify(cumulativeState);await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Rapports');await tap('Reprendre le rapport du jour 1');
 has('2 sacs');has('1 mort');
 function cumulativeBeside(label,expected){
  let field=root.root.findAllByType('TextInput').find(x=>x.props.accessibilityLabel===label);
  while(field&&!field.findAllByType('Text').some(t=>text(t)==='Cumul jusqu’à ce jour'))field=field.parent;
  assert(field,'Cumul absent à côté du champ '+label);
  assert.equal(flatten(field.props.style).flexDirection,'row');
  assert(field.findAllByType('Text').some(t=>text(t)===expected));
 }
 cumulativeBeside('Aliment consommé (sacs)','2 sacs');cumulativeBeside('Mortalité','1 mort');
 await input('Aliment consommé (sacs)','2,5');await input('Mortalité','4');has('2,5 sacs');has('4 morts');has('Provisoire');
 await tap('Jour 2 ›');has('5,5 sacs');has('6 morts');assert.equal(currentBand().reports[firstDate].sacks,2);
 await tap('Jour 3 ›');has('25,5 sacs');has('16 morts');await tap('‹ Jour 2');has('5,5 sacs');has('6 morts');
 await tap('‹ Jour 1');has('2,5 sacs');has('4 morts');
 await act(async()=>root.unmount());
 // Revenir aux dépenses et modifier/supprimer une dépense sans ressaisie du rapport.
 const expenseState=JSON.parse(raw),expenseFarm=expenseState.organisations[0].farms[0];
 let expenseBand=expenseFarm.bands[0];expenseBand.reportDrafts={};
 expenseBand=reportModel.addExpense(expenseBand,{id:'test-expense',category:'misc',date:firstDate,label:'Transport test',amount:'1000'});
 expenseFarm.bands[0]=expenseBand;raw=JSON.stringify(expenseState);await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande essai');await tap('Dépenses');await tap('Dépenses diverses');
 await hold('Transport test');await alertOption('Modifier');has('Modifier la dépense');await input('Libellé','Transport corrigé');await input('Montant en FCFA','1500');await tap('Enregistrer la modification');
 assert.equal(currentBand().manualExpenses.find(x=>x.id==='test-expense').amount,1500);
 await hold('Transport corrigé');await alertOption('Supprimer');assert.match(lastAlert,/Supprimer cette dépense/);await alertOption('Annuler');assert.equal(currentBand().manualExpenses.length,1);
 await hold('Transport corrigé');await alertOption('Supprimer');await alertOption('Supprimer');assert.equal(currentBand().manualExpenses.length,0);
 await back();await tap('Chauffage');const firstLabel=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(firstDate+'T00:00:00Z'));
 await hold(firstLabel);await alertOption('Supprimer');await alertOption('Supprimer');
 assert.equal(currentBand().reports[firstDate].heating,null);assert.equal(currentBand().reports[firstDate].sacks,2);assert.equal(currentBand().reports[firstDate].deaths,1);
 await back();await tap('Produits vétérinaires');await hold('Produit liquide');await alertOption('Modifier');has('Choisir la dépense à modifier');await tap(firstLabel);has('Modifier la consommation');await input('Quantité consommée (ml)','50');await tap('Enregistrer la correction');
 assert.equal(currentBand().reports[firstDate].products[0].quantity,50);assert.equal(currentBand().reports[firstDate].products[0].price,3);
 await hold(firstLabel);await alertOption('Supprimer');await alertOption('Supprimer');assert.equal(currentBand().reports[firstDate].products.length,0);
 assert.equal(currentBand().reports[nextDate].products.length,1);
 await back();await back();await tap('Aliment');
 const group=reportModel.feedPeriods(currentBand())[0];await hold(group.age+' · '+group.formula);await alertOption('Modifier');
 if(choose(firstLabel))await tap(firstLabel);
 has('Modifier la consommation');await input('Quantité consommée (sacs)','1,5');await tap('Enregistrer la correction');
 assert.equal(currentBand().reports[firstDate].sacks,1.5);assert.equal(currentBand().reports[nextDate].sacks,3);
 await act(async()=>root.unmount());
 // Le tarif daté d’aujourd’hui peut valoriser une consommation de la veille dans une autre bande.
 const previousState=JSON.parse(raw),previousFarm=previousState.organisations[0].farms[0],previousBand=previousFarm.bands[0];
 const tariffReference=previousState.feedStores[0].tariffs[1].effectiveDate;
 const backDate=reportModel.addDays(tariffReference,-1),olderDate=reportModel.addDays(backDate,-1);
 const allBefore=JSON.stringify(previousBand),tariffsBefore=JSON.stringify(previousState.feedStores);
 const initial=previousFarm.bands[0];
 previousFarm.bands.push({...initial,id:'retro-band',name:'Bande rétroactive',arrivalDate:olderDate,archived:false,datedFeedTariffs:[],feedOverrides:[],feedChanges:[],sharedFeed:[],feedCostMode:'computed',sacks:2,reports:{[backDate]:{date:backDate,sacks:2,deaths:null,consumed:null,heating:null,products:[],feedRate:null}},reportDrafts:{},manualExpenses:[],salesRecords:{},saleDrafts:{}});
 raw=JSON.stringify(previousState);await render();
 await tap('Entreprise essai');await tap('Ferme essai');await tap('Bande rétroactive');await tap('Dépenses');await tap('Aliment');has('sacs non valorisés');
 await tap('Associer un tarif');await tap('Associer un tarif existant');await tap('Tarif 2 · Formule essai');
 has('Date de référence du tarif');has('Date libre, même antérieure au tarif.');
 await input('Date d’effet pour cette bande',backDate);await tap('Appliquer ce tarif à cette bande');has('16 000 FCFA');
 const after=JSON.parse(raw),retroBand=after.organisations[0].farms[0].bands.find(x=>x.id==='retro-band');
 assert.equal(retroBand.datedFeedTariffs[0].from,backDate);assert.equal(retroBand.reports[backDate].feedRate.price,8000);
 assert.equal(JSON.stringify(after.organisations[0].farms[0].bands[0]),allBefore);assert.equal(JSON.stringify(after.feedStores),tariffsBefore);
 await act(async()=>root.unmount());
 console.log('Parcours réel JSX simulé: Accueil, Paramètres, Retour de 44dp, persistance, Entreprise, Ferme, Bande, Rapports, Ventes, Dépenses, Résultat, annulation de l’archivage, achat et application du tarif Magasin, Pharmacie (achat, inventaire, prévision et partage PDF simulé).');
})().catch(e=>{console.error(e);process.exitCode=1;});
