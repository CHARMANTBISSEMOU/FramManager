'use strict';
// Supplemental visual browser test of the actual React Native screens wrapped
// by React Native Web; not a native Android test. All cloud traffic is isolated.
const {build}=require('esbuild'),{chromium}=require('playwright-core'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'../../mobile');
const {createFirebaseAuth}=require(base+'/features/access/firebase-auth.cjs');
const {createPublicDirectory}=require(base+'/features/publicDirectory/transport.cjs');
const access=require(base+'/features/access/model.cjs'),{createLocalProfile}=require(base+'/features/access/local-profile.cjs');
const jpeg=require(base+'/features/publicDirectory/vendor/jpeg-encoder.cjs'),{makePublicThumbnail}=require(base+'/features/publicDirectory/photo.cjs');
const projectId='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Émulateurs locaux requis.');
const password='Visual-Fiction-001!';
async function verify(email){
 const auth=createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
 await auth.signUp(email,password);await auth.sendVerification();
 const codes=await (await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json(),code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.ok(code);
 assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);
 assert.equal(await auth.recheckVerification(),true);
 return auth;
}
const cloudModule=`
const {createFirebaseAuth}=require(${JSON.stringify(base+'/features/access/firebase-auth.cjs')});
const {createPublicDirectory}=require(${JSON.stringify(base+'/features/publicDirectory/transport.cjs')});
const {createJoinRequests}=require(${JSON.stringify(base+'/features/publicDirectory/join.cjs')});
const {createSharedRecords}=require(${JSON.stringify(base+'/features/sharedWorkspace/records.cjs')});
const auth=createFirebaseAuth({projectId:'demo-frammanager',apiKey:'fake-only-emulator',emulatorOrigin:'http://127.0.0.1:9099',
 sessionStore:{read:async()=>localStorage.getItem('fixture-auth'),write:async v=>localStorage.setItem('fixture-auth',v),clear:async()=>localStorage.removeItem('fixture-auth')}});
const options={projectId:'demo-frammanager',auth,emulatorOrigin:'http://127.0.0.1:8080'};
export const cloudServices={auth,publicDirectory:createPublicDirectory(options),joinRequests:createJoinRequests(options),sharedRecords:createSharedRecords(options)};
`;
(async()=>{
 const stamp=Date.now(),ownerEmail='visual-owner-'+stamp+'@example.invalid',memberEmail='visual-member-'+stamp+'@example.invalid';
 const owner=await verify(ownerEmail);await verify(memberEmail);
 let os=createLocalProfile(access.initialState(),'local-visual-owner','PDG fictif');
 os=access.createCompany(os,{id:'visual-company',name:'Entreprise visuelle',published:true,description:'Fiche de recette',registered:'2026'});
 os=access.updatePublicProfile(os,'visual-company',{published:true,description:'Fiche de recette',onlineUid:owner.getCurrentUser().uid});
 os={...os,organisations:os.organisations.map(o=>({...o,roles:o.roles.map(r=>r.id==='manager'?{...r,rights:[...r.rights,'band.expenses','band.expenses.write','band.result','farm.inventory.view','farm.inventory.manage']}:r)}))};
 os=access.createFarm(os,'visual-company',{id:'visual-farm',name:'Ferme visuelle'});
 const inventory=require(base+'/features/inventory/model.cjs');
 os=inventory.setModuleEnabled(os,'visual-company','feed',true);
 os=inventory.addItem(os,'visual-company','visual-farm','feed',{id:'visual-stock-feed',name:'Aliment fictif',unit:'sac'});
 os=inventory.recordMovement(os,'visual-company','visual-farm','feed','visual-stock-feed',{id:'visual-stock-in',date:'2026-12-01',direction:'in',quantity:20,reason:'Achat fictif'});
 os=inventory.setModuleEnabled(os,'visual-company','vet',true);
 os=inventory.createVetProduct(os,'visual-company','visual-farm',{id:'visual-stock-vet',name:'Soluté fictif',purchaseMode:'bulk',measure:'ml',quantity:'100',boughtOn:'2026-12-01'});


 os=access.createBand(os,'visual-company','visual-farm',{id:'visual-band',name:'Bande visuelle',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
 os={...os,organisations:os.organisations.map(o=>({...o,farms:o.farms.map(f=>({...f,preferences:{...f.preferences,vetProducts:['Vitamine fictive']}}))}))};
 const ms=createLocalProfile(access.initialState(),'local-visual-member','Membre fictif');
 const rgba=Buffer.alloc(32*32*4);for(let i=0;i<rgba.length;i+=4){rgba[i]=33;rgba[i+1]=120;rgba[i+2]=70;rgba[i+3]=255;}
 const photoB64=makePublicThumbnail(new Uint8Array(jpeg({width:32,height:32,data:rgba},80).data));
 await createPublicDirectory({projectId,auth:owner,emulatorOrigin:F}).publish({id:'visual-company',name:'Entreprise visuelle',description:'Fiche de recette',registered:'2026',published:true,photoB64},owner.getCurrentUser().uid);
 const stub={
  'react-native':`export * from 'react-native-web';import {Keyboard as WebKeyboard} from 'react-native-web';export const Keyboard={...WebKeyboard,metrics:()=>undefined,addListener:()=>({remove(){}})};export const Alert={alert:(title,message,buttons)=>{if(window.confirm(title+'\\n'+message))buttons?.at(-1)?.onPress?.();}};export const BackHandler={addEventListener:()=>({remove(){}})};`,
  'react-native-safe-area-context':"export {View as SafeAreaView,View as SafeAreaProvider} from 'react-native-web';",
  'expo-status-bar':'export const StatusBar=()=>null;',
  'expo-sqlite/kv-store':"export default {getItem:async k=>localStorage.getItem(k),setItem:async(k,v)=>localStorage.setItem(k,v),removeItem:async k=>localStorage.removeItem(k)};",
  'expo-updates':'export const isEnabled=false;',
  'expo-file-system':'export class File{};export class Directory{};export const Paths={document:"file:///"};',
  'expo-file-system/legacy':'export const StorageAccessFramework={};export const EncodingType={};export const getInfoAsync=async()=>({exists:false});',
  'expo-audio':'export const useAudioPlayer=()=>({play(){},pause(){},seekTo:async()=>{}});export const useAudioPlayerStatus=()=>({playing:false,currentTime:0,duration:0});',
 };
 const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import App from ${JSON.stringify(base+'/App.js')};import {cloudServices} from ${JSON.stringify(base+'/features/cloudBackup/services.js')}; (async()=>{const fixture=window.fixture;if(!localStorage.getItem('frammanager-v2-local-state-v1'))localStorage.setItem('frammanager-v2-local-state-v1',JSON.stringify(fixture.state));const restored=await cloudServices.auth.maintainSession();window.fixtureSessionRestored=!!restored;if(!restored)await cloudServices.auth.signIn(fixture.email,fixture.password);createRoot(document.getElementById('root')).render(<App/>);})().catch(e=>document.body.append(String(e)));`;
 const out=await build({stdin:{contents:entry,loader:'jsx',resolveDir:base},bundle:true,write:false,platform:'browser',format:'iife',loader:{'.js':'jsx','.png':'dataurl','.mp3':'dataurl','.ttf':'dataurl'},define:{__DEV__:'false','process.env.NODE_ENV':'"production"'},nodePaths:[path.resolve(__dirname,'node_modules')],plugins:[{name:'test-native-bridges',setup(b){
  b.onResolve({filter:/features\/cloudBackup\/services\.js$|cloudBackup\/services$|^\.\/services$/},args=>{if(args.importer.includes('/cloudBackup/')||args.path.includes('cloudBackup/services'))return {path:'services',namespace:'fixture'};});
  b.onResolve({filter:/^react-native$|^react-native-safe-area-context$|^expo-/},args=>({path:args.path,namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='services'?cloudModule:stub[args.path]??'export default {};',loader:'js',resolveDir:base}));
 }}],logLevel:'silent'});
 const fixtures={owner:{email:ownerEmail,password,state:os},member:{email:memberEmail,password,state:ms}};
 const server=http.createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','application/javascript; charset=utf-8');res.end(out.outputFiles[0].text);return;}
  const fixture=fixtures[req.url.slice(1)];if(!fixture){res.statusCode=404;res.end();return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body,#root{width:100%;height:100%;margin:0;display:flex;flex-direction:column}body{overflow:hidden}</style></head><body><div id="root"></div><script>window.process={env:{NODE_ENV:"production"},browser:true};window.global=window;window.fixture='+JSON.stringify(fixture)+'</script><script src="/bundle.js"></script></body></html>');
 });
 await new Promise(r=>server.listen(8787,'127.0.0.1',r));
 let browser;
 const folder=process.env.FRAM_VISUAL_OUTPUT||'/tmp/fram-visual-proof';fs.mkdirSync(folder,{recursive:true});
 try{
  browser=await chromium.launch({...(process.env.FRAM_CHROMIUM?{executablePath:process.env.FRAM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const [oc,mc]=await Promise.all([browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1}),browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1})]);
  const [op,mp]=await Promise.all([oc.newPage(),mc.newPage()]);
  for(const p of [op,mp]){p.on('dialog',d=>d.accept());p.on('pageerror',e=>console.error('Browser error',e.message));p.setDefaultTimeout(15000);}
  await Promise.all([op.goto('http://127.0.0.1:8787/owner'),mp.goto('http://127.0.0.1:8787/member')]);
  const snap=(p,n)=>p.screenshot({path:path.join(folder,n+'.png')});
  await mp.getByText('Entreprise visuelle',{exact:true}).waitFor();await snap(mp,'01-annuaire');
  // Member remains on the same already-mounted home screen. The new card
  // must appear without reload or clicking Actualiser.
  await createPublicDirectory({projectId,auth:owner,emulatorOrigin:F}).publish({id:'late-visual-company',name:'Entreprise ajoutée',description:'Fiche de test tardive',registered:'2026',published:true},owner.getCurrentUser().uid);
  await mp.getByText('Entreprise ajoutée',{exact:true}).waitFor({timeout:35000});await snap(mp,'27-annuaire-actualise');
  if(process.env.FRAM_VISUAL_DIRECTORY_ONLY==='1'){console.log('DIRECTORY_REFRESH_OK: late publication appears on unchanged home screen.');return;}
  assert.ok(await mp.locator('img').count());
  await mp.getByRole('button',{name:/Entreprise visuelle/}).first().click();await mp.getByRole('button',{name:'Envoyer une demande d’intégration'}).click();
  await mp.getByLabel('Votre nom complet').fill('Employé visuel');await mp.getByLabel('Votre message au PDG').fill('Demande de recette visuelle');
  await mp.getByRole('button',{name:'Envoyer la demande'}).click();await mp.getByText('En attente de réponse',{exact:true}).waitFor();await snap(mp,'02-demande-envoyee');
  await mp.getByRole('button',{name:'Retour'}).click();await mp.getByRole('button',{name:'Retour'}).click();
  await op.bringToFront();await op.getByRole('tab',{name:/Alertes · 1/}).waitFor({timeout:20000});await snap(op,'02b-alerte-pdg');
  await op.getByRole('button',{name:/Entreprise visuelle/}).first().click();
  await op.getByRole('button',{name:/Demandes d’intégration/}).click();
  await op.getByRole('button',{name:/Employé visuel/}).click();
  await op.getByRole('button',{name:/Gestionnaire/}).click();
  await op.getByLabel('Ferme visuelle').click();await op.getByLabel('Bande visuelle').click();await op.waitForTimeout(300);await snap(op,'03-droits-attribues');
  await op.getByRole('button',{name:'Accepter et attribuer les droits'}).click();await op.getByText('Demande acceptée',{exact:true}).waitFor();await snap(op,'04-acceptee');
  await mp.bringToFront();await mp.getByRole('tab',{name:/Alertes · 1/}).waitFor({timeout:20000});
  await mp.getByRole('button',{name:/Entreprise visuelle Membre · Gestionnaire/}).waitFor({timeout:30000});assert.equal(await mp.getByRole('button',{name:/Entreprise visuelle Non membre/}).count(),0);await snap(mp,'05-entreprise-membre');
  await mp.getByRole('button',{name:/Entreprise visuelle Membre · Gestionnaire/}).click();await mp.getByRole('button',{name:/Ferme visuelle/}).click();
  await mp.getByRole('button',{name:/^Magasin/}).first().click();
  await mp.getByText('Aliment fictif',{exact:true}).waitFor({timeout:35000});
  await mp.getByText('20 sacs',{exact:true}).waitFor();await snap(mp,'19-stock-distant');
  await mp.getByRole('button',{name:/Aliment fictif/}).click();
  await mp.getByLabel('Quantité (sac)').fill('25');await mp.getByLabel('Motif du mouvement').fill('Sortie fictive');
  await mp.getByRole('button',{name:'Enregistrer la déclaration'}).click();
  await mp.getByText('En attente d’intégration',{exact:true}).waitFor({timeout:15000});await snap(mp,'21-stock-declaration');
  await op.bringToFront();await op.waitForFunction(()=>JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].inventory.feed.movements.some(x=>x.sharedCommandId&&x.deltaMilli===-25000),{},{timeout:35000});
  await op.getByRole('button',{name:'Retour'}).click();await op.getByRole('button',{name:'Retour'}).click();
  await op.getByRole('tab',{name:'Accueil'}).click();await op.getByRole('button',{name:/Entreprise visuelle/}).first().click();await op.getByRole('button',{name:/Ferme visuelle/}).click();
  await op.getByRole('button',{name:/Magasin et pharmacie/}).click();await op.getByRole('button',{name:/Déclarations de stock/}).click();
  await op.getByText(/Aliment fictif · Sortie 25 sac/).waitFor({timeout:35000});await op.getByText(/Intégré au stock/).waitFor({timeout:35000});await snap(op,'24-declaration-pdg');
  await mp.bringToFront();await mp.getByText('Intégré au stock',{exact:true}).waitFor({timeout:35000});await snap(mp,'22-stock-integre');
  await mp.getByRole('button',{name:'Retour'}).click();await mp.getByText(/-5 sacs.*Écart déclaré/).waitFor({timeout:35000});await snap(mp,'23-stock-negatif');
  await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByRole('button',{name:/^Pharmacie/}).first().click();await mp.getByText('Soluté fictif',{exact:true}).waitFor({timeout:35000}).catch(async e=>{await snap(mp,'20-pharmacie-erreur');console.error(await mp.locator('body').innerText());throw e;});await mp.getByText('100 ml',{exact:true}).waitFor();await snap(mp,'20-pharmacie-distante');await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByRole('button',{name:/Bande visuelle/}).click();await mp.getByRole('button',{name:'Rapports'}).click();
  await mp.getByLabel('Date de consultation ou de saisie').fill('2026-12-02');await mp.getByRole('button',{name:'Ouvrir cette journée'}).click();
  await mp.getByLabel('Mortalités').fill('2');await mp.getByLabel('Aliment consommé (sacs)').fill('3.5');
  await mp.getByText('Cumul sacs',{exact:true}).waitFor();
  await mp.getByRole('button',{name:'Bois',exact:true}).click();
  await mp.getByLabel('Quantité de chauffage').fill('2');await mp.getByLabel('Prix unitaire du chauffage').fill('500');
  await mp.getByText('1000 FCFA',{exact:true}).waitFor();await snap(mp,'15-chauffage-total');
  await mp.getByRole('button',{name:'Retirer le détail du chauffage'}).click();
  await mp.getByRole('button',{name:'Ajouter un produit vétérinaire'}).click();
  await mp.getByRole('button',{name:'Choisir dans la pharmacie'}).waitFor({timeout:35000});
  await mp.getByRole('button',{name:'Choisir dans la pharmacie'}).click();
  await mp.getByRole('button',{name:/Vitamine fictive/}).click();
  assert.equal(await mp.getByLabel('Produit vétérinaire 1').inputValue(),'Vitamine fictive');
  await snap(mp,'16-produit-catalogue');
  await mp.getByRole('button',{name:'Retirer le produit'}).click();
  await mp.getByRole('button',{name:'Enregistrer la journée'}).click();
  await mp.getByText('Enregistré en ligne et relu depuis Firebase.',{exact:true}).waitFor();await snap(mp,'06-rapport-distant-confirme');
  await op.bringToFront();
  await op.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')||'{}');return s.organisations?.[0]?.farms?.[0]?.bands?.[0]?.reports?.['2026-12-02']?.deaths===2;},{},{timeout:35000});
  assert.equal(await op.evaluate(()=>JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].bands[0].live),98);
  await op.getByRole('button',{name:'Retour'}).click();await op.getByRole('button',{name:'Retour'}).click();await op.getByRole('tab',{name:'Accueil'}).click();await op.getByRole('button',{name:/Entreprise visuelle/}).first().click();await op.getByRole('button',{name:/Ferme visuelle/}).click();await op.getByRole('button',{name:/Bande visuelle/}).click();await op.getByText('98 sujets',{exact:true}).waitFor();await snap(op,'07-rapport-recu-pdg');
  await mp.getByRole('button',{name:'Retour'}).click();await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByRole('button',{name:'Ventes'}).click();await mp.getByLabel('Date de consultation ou de saisie').fill('2026-12-02');await mp.getByRole('button',{name:'Ouvrir cette journée'}).click();
  await mp.getByLabel('Client / libellé').fill('Client fictif');await mp.getByLabel('Quantité',{exact:true}).fill('10');await mp.getByLabel('Prix unitaire').fill('3500');
  await mp.getByRole('button',{name:'Enregistrer la journée'}).click();await mp.getByText('Enregistré en ligne et relu depuis Firebase.',{exact:true}).waitFor();await snap(mp,'08-vente-distante');
  await op.bringToFront();await op.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')||'{}');return s.organisations?.[0]?.farms?.[0]?.bands?.[0]?.salesRecords?.['2026-12-02']?.net===35000;},{},{timeout:35000});
  await op.getByText('88 sujets',{exact:true}).waitFor();await snap(op,'09-vente-recue-pdg');
  await mp.bringToFront();await mp.getByRole('button',{name:'Retour'}).click();await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByRole('button',{name:'Dépenses',exact:false}).first().click();
  await mp.getByText('Total des charges',{exact:true}).waitFor({timeout:35000});await snap(mp,'25-depenses-groupees');
  await mp.getByRole('button',{name:/Coût de l’aliment/}).click();await mp.getByText(/3[,.]5 sacs à valoriser/).waitFor({timeout:35000});await snap(mp,'26-aliment-par-age');
  await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByRole('button',{name:/Dépenses manuelles/}).click();await mp.getByRole('button',{name:'＋ Nouvelle dépense'}).click();
  await mp.getByLabel('Date de la dépense').fill('2026-12-02');await mp.getByLabel('Libellé de la dépense').fill('Transport fictif');await mp.getByLabel('Montant (FCFA)').fill('12000');
  await mp.getByRole('button',{name:'Enregistrer la dépense'}).click();await mp.getByText('Enregistré en ligne et relu depuis Firebase.',{exact:true}).waitFor();await snap(mp,'11-depense-distante');
  await op.bringToFront();await op.waitForFunction(()=>JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].bands[0].manualExpenses?.some(x=>x.label==='Transport fictif'&&x.amount===12000),{},{timeout:35000});await op.getByText(/12[\s\u202f]000 FCFA/).waitFor();await snap(op,'12-depense-recue');
  await mp.bringToFront();await mp.getByLabel('Montant (FCFA)').fill('15000');await mp.getByRole('button',{name:'Enregistrer la dépense'}).click();await mp.getByText('Enregistré en ligne et relu depuis Firebase.',{exact:true}).waitFor();
  await op.bringToFront();await op.waitForFunction(()=>JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].bands[0].manualExpenses?.some(x=>x.label==='Transport fictif'&&x.amount===15000),{},{timeout:35000});await snap(op,'13-depense-corrigee');
  await mp.bringToFront();await mp.getByRole('button',{name:'Supprimer la dépense'}).click();await mp.getByText('Dépenses manuelles',{exact:true}).waitFor();await op.bringToFront();await op.waitForFunction(()=>!(JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].bands[0].manualExpenses??[]).some(x=>x.label==='Transport fictif'),{},{timeout:35000});await snap(op,'14-depense-supprimee');
  await mp.bringToFront();await mp.getByRole('button',{name:'Retour'}).click();await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByRole('button',{name:/^Résultat/}).click().catch(async error=>{await snap(mp,'17-resultat-erreur');console.error(await mp.locator('body').innerText());throw error;});
  await mp.getByText('Résultat de la bande',{exact:true}).waitFor();
  await mp.getByText(/35[\s\u202f]000 FCFA · Provisoire/).waitFor({timeout:35000});
  await mp.getByText('0 FCFA',{exact:true}).waitFor({timeout:35000});
  await mp.getByText('88',{exact:true}).waitFor({timeout:35000});await snap(mp,'17-bilan-distant');
  await op.bringToFront();await op.getByRole('button',{name:'Terminer et archiver la bande'}).click();
  await op.waitForFunction(()=>JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].bands[0].archived===true);
  await mp.bringToFront();await mp.getByRole('button',{name:'Retour'}).click();
  await mp.getByText('Archivée · Consultation uniquement',{exact:true}).waitFor({timeout:35000});
  await mp.getByRole('button',{name:/^Rapports/}).click();await mp.getByLabel('Date de consultation ou de saisie').fill('2026-12-02');await mp.getByRole('button',{name:'Ouvrir cette journée'}).click();
  await mp.getByText('Consultation',{exact:false}).first().waitFor();
  assert.equal(await mp.getByRole('button',{name:'Enregistrer la journée'}).count(),0);await snap(mp,'18-archive-lecture-seule');
  await mp.reload();await mp.waitForFunction(()=>window.fixtureSessionRestored===true);await mp.getByRole('button',{name:/Entreprise visuelle Membre · Gestionnaire/}).waitFor({timeout:30000});await snap(mp,'10-apres-redemarrage');
  await op.reload();await op.waitForFunction(()=>window.fixtureSessionRestored===true);assert.equal(await op.evaluate(()=>JSON.parse(localStorage.getItem('frammanager-v2-local-state-v1')).organisations[0].farms[0].bands[0].live),88);
  console.log('VISUAL_BROWSER_OK: twenty-eight captured screens; two browser contexts, actual Firebase Auth/Firestore emulators, remote report, sale, manual expense creation/correction/deletion received, local stock updated, session restored.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
