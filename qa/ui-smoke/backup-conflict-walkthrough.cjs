const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
const {createBackupSync}=require('../../mobile/features/cloudBackup/sync.cjs'),{createFirestoreBackup}=require('../../mobile/features/cloudBackup/firestore.cjs');
const {initialState,createCompany,createFarm,createBand}=require('../../mobile/features/access/model.cjs'),{createLocalProfile}=require('../../mobile/features/access/local-profile.cjs');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=n=>R.forwardRef((props,ref)=>R.createElement(n,{...props,ref}));
let alert,archiveFile,chooseFolder=false;
const rn={...Object.fromEntries(['View','Text','TextInput','Pressable','Switch','Image'].map(n=>[n,fake(n)])),
 StyleSheet:{create:v=>v,flatten:v=>v,hairlineWidth:1},Platform:{OS:'android',select:o=>o.android??o.default},
 useWindowDimensions:()=>({width:360,height:720,scale:2,fontScale:1}),
 Alert:{alert:(title,message,actions)=>{alert={title,message,actions};}}};
const uri='content://qa/FramManager-copie-Firebase-1.json';
const mocks={'react-native':rn,'expo-file-system/legacy':{getInfoAsync:async()=>({exists:true,isDirectory:false,size:Buffer.byteLength(archiveFile)}),StorageAccessFramework:{
 requestDirectoryPermissionsAsync:async()=>({granted:chooseFolder,directoryUri:'content://qa'}),
 createFileAsync:async()=>uri,writeAsStringAsync:async(_uri,value)=>{archiveFile=value;},
 readAsStringAsync:async()=>archiveFile,readDirectoryAsync:async()=>[uri]}},'expo-secure-store':{}};
const docs=new Map();let seq=0;
const fetchImpl=async(url,opt)=>{
 const p=url.split('/documents')[1],send=(body,status=200)=>({ok:status===200,status,json:async()=>body});
 if(p!==':commit')return send(docs.get(p),docs.has(p)?200:404);
 for(const w of JSON.parse(opt.body).writes){
  const k=w.update?.name.split('/documents')[1]??w.delete?.split('/documents')[1],old=docs.get(k),expect=w.currentDocument;
  if(expect&&(expect.exists===false?!!old:old?.updateTime!==expect.updateTime))return send({},412);
 }
 for(const w of JSON.parse(opt.body).writes){
  if(w.delete)docs.delete(w.delete.split('/documents')[1]);else docs.set(w.update.name.split('/documents')[1],{fields:w.update.fields,updateTime:String(++seq)});
 }
 return send({});
};
const auth={getCurrentUser:()=>({uid:'qa-user',email:'test@example.test',emailVerified:true}),getIdToken:async()=> 'fake'};
const backup=createFirestoreBackup({projectId:'demo-frammanager',auth,fetchImpl}),sync=createBackupSync({auth,backup});
function fixture(){
 let s=createLocalProfile(initialState(),'local-fram-test','QA');
 s=createCompany(s,{id:'org',name:'Entreprise fictive'});
 s=createFarm(s,'org',{id:'farm',name:'Ferme fictive'});
 return createBand(s,'org','farm',{id:'band',name:'Bande fictive',arrivalDate:'2026-12-01',received:100,type:'Chair'});
}
let root;
const text=n=>typeof n==='string'||typeof n==='number'?String(n):n?.children?n.children.map(text).join(' '):'';
const has=s=>assert(root.root.findAllByType('Text').some(n=>text(n).includes(s)),'Texte absent : '+s);
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(t=>text(t)===label));
const tick=()=>new Promise(r=>setImmediate(r));
async function tap(label){const n=button(label);assert(n,'Bouton absent : '+label);assert.notEqual(n.props.disabled,true);await act(async()=>{await n.props.onPress();await tick();});}
async function confirm(label){const b=alert.actions.find(x=>x.text===label);assert(b,'Confirmation absente : '+label);await act(async()=>{await b.onPress();await tick();});}
(async()=>{
 const dir=path.resolve(__dirname,'../../mobile');
 const out=await build({entryPoints:[dir+'/features/cloudBackup/CloudBackupPanel.js'],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],define:{__DEV__:'false','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID':'undefined','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY':'undefined'}});
 const Module=require('node:module'),old=Module._load,compiled=new Module(__filename+'.bundle.cjs',module);
 compiled.filename=__filename+'.bundle.cjs';compiled.paths=module.paths;
 Module._load=function(m,...args){if(m in mocks)return mocks[m];if(m.startsWith('expo-'))return {};return old.apply(this,[m,...args]);};
 try{compiled._compile(out.outputFiles[0].text,compiled.filename);}finally{Module._load=old;}
 const Panel=compiled.exports.default;
 const origin=fixture(),remote=structuredClone(origin);
 remote.organisations[0].farms[0].bands[0].salesRecords={'2026-12-23':{quantity:8,date:'2026-12-23'}};
 await backup.save(remote,null,'qa-user');
 let local=structuredClone(origin);
 local.organisations[0].farms[0].bands[0].reports={'2026-12-25':{deaths:2,date:'2026-12-25'}};
 local.backupMutation=3;
 function App(){const [state,setState]=R.useState(local);return R.createElement(Panel,{auth,backup,sync,state,commit:async f=>{local=f(local);setState(local);return local;}});}
 await act(async()=>{root=create(R.createElement(App));await tick();});
 await tap('Sauvegarder maintenant');await confirm('Sauvegarder');has('Écarts avec la sauvegarde n°');has('rapport du 2026-12-25');has('vente du 2026-12-23');
 await tap('Sauvegarder cet appareil');await confirm('Conserver ce téléphone');has('Annulé');assert.equal((await backup.status()).revision,1);
 chooseFolder=true;await tap('Sauvegarder cet appareil');await confirm('Conserver ce téléphone');has('Sauvegarde vérifiée sur Firebase');assert.equal((await backup.status()).revision,2);
 assert.equal(JSON.parse(archiveFile).data.organisations[0].farms[0].bands[0].salesRecords['2026-12-23'].quantity,8);
 assert.equal((await backup.verify(local,'qa-user')).matched,true);
 await act(async()=>root.unmount());
 local=initialState();await act(async()=>{root=create(R.createElement(App));await tick();});
 await tap('Récupérer une archive Firebase');await tap('FramManager-copie-Firebase-1.json');await confirm('Récupérer');has('Archive récupérée localement');
 assert.equal(local.organisations[0].farms[0].bands[0].salesRecords['2026-12-23'].quantity,8);assert.equal(local.cloudBackupMeta,undefined);
 assert.equal((await backup.status()).revision,2);
 await act(async()=>root.unmount());console.log('Parcours Android simulé : conflit, écarts datés, annulation dossier, archive relue, sauvegarde vérifiée et récupération isolée.');
})().catch(e=>{console.error(e);process.exitCode=1});
