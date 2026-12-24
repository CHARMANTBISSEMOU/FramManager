'use strict';
const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),a=require('node:assert/strict'),path=require('node:path');
const access=require('../../mobile/features/access/model.cjs'),{createLocalProfile}=require('../../mobile/features/access/local-profile.cjs');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=n=>R.forwardRef((props,ref)=>R.createElement(n,{...props,ref})),rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:x=>x,flatten:x=>x,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:360,height:720,fontScale:1}),AppState:{currentState:'active',addEventListener:()=>({remove(){}})},Alert:{alert(){}}};
const bytes=Buffer.from('%PDF-1.7\nFichier de recette fictif\n%%EOF'),pdfUri='file:///cache/Print/test.pdf',files=new Map([[pdfUri,bytes]]);let shared=null;
class Directory{constructor(root,leaf){this.uri=(typeof root==='string'?root:root.uri)+'/'+leaf;}create(){}}
class File{constructor(root,leaf){this.uri=leaf?(typeof root==='string'?root:root.uri)+'/'+leaf:root;}get exists(){return files.has(this.uri);}get size(){return files.get(this.uri)?.length??0;}async base64(){return files.get(this.uri).toString('base64');}async write(value,options){a.equal(options.encoding,'base64');files.set(this.uri,Buffer.from(value,'base64'));}delete(){files.delete(this.uri);} }
let uid='alice',epoch=1;const watchers=new Set(),auth={getCurrentUser:()=>({uid,emailVerified:true}),getSessionVersion:()=>epoch,getIdToken:async()=>uid,subscribe:f=>{watchers.add(f);return()=>watchers.delete(f);}};
const mocks={'react-native':rn,'expo-file-system':{Directory,File,Paths:{cache:{uri:'file:///cache'},document:{uri:'file:///document'}}},'expo-sharing':{isAvailableAsync:async()=>true,shareAsync:async uri=>{shared={uri,data:Buffer.from(files.get(uri))};}}};
const fsDocs=new Map(),sf=stringValue=>({stringValue}),doc=(name,fields)=>({name,fields});
const room='organisations/org/conversations/company',prefix='projects/demo-frammanager/databases/(default)/documents/';
global.fetch=async(url,opt)=>{
 const u=new URL(url);a.equal(u.origin,'https://firestore.googleapis.com');a(['Bearer alice','Bearer bob'].includes(opt.headers.Authorization));
 let status=200,x={};const p=u.pathname.slice(4),payload=opt.body&&JSON.parse(opt.body);
 if(p.includes('/users/')&&p.endsWith(':runQuery'))x=[{document:doc(prefix+'users/'+uid+'/chatRooms/org',{})}];
 else if(p.endsWith('/'+room))x=doc(prefix+room,{nativeChatTitle:sf('Entreprise de recette'),nativeChatPdfEnabled:{booleanValue:true}});
 else if(p.endsWith('/members/'+uid))x=doc(p,{chatLabel:sf(uid)});
 else if(p.endsWith(':commit')){
  a.equal(payload.writes.length,4);
  for(const w of payload.writes){const fields={...w.update.fields};for(const t of w.updateTransforms)fields[t.fieldPath]={timestampValue:new Date().toISOString()};fsDocs.set(w.update.name,doc(w.update.name,fields));}
 }else if(p.endsWith('/company:runQuery'))x=[...fsDocs.values()].filter(d=>d.name.includes('/messages/')).map(document=>({document}));
 else if(fsDocs.has(p))x=fsDocs.get(p);else status=404;
 return {ok:status===200,status,json:async()=>x};
};
let state=createLocalProfile(access.initialState(),'local-pdf-test-1234','Profil');
state=access.createCompany(state,{id:'org',name:'Entreprise de recette'});state=access.createFarm(state,'org',{id:'farm',name:'Ferme'});state=access.createBand(state,'org','farm',{id:'band',name:'Janvier',received:100,arrivalDate:'2026-12-01',type:'Chair'});
let root,route={name:'company-chat-pdf',orgId:'org',farmId:'farm',bandId:'band',pdfUri,pdfName:'Bilan Janvier.pdf',sourceKind:'all'},Component;
const pause=()=>new Promise(r=>setImmediate(r)),text=n=>typeof n==='string'?n:n?.children?.map(text).join(' ')??'';
const has=s=>a(root.root.findAllByType('Text').some(n=>text(n).includes(s)),s);
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(t=>text(t)===label));
const props=()=>({key:route.name,state,route,go:next=>{route=next;root.update(R.createElement(Component,props()));},back(){},commit(){throw Error('Envoi en ligne ne doit pas modifier SQLite');}});
async function tap(label){const n=button(label);a(n,'Bouton absent : '+label);a(!n.props.disabled);await act(async()=>{await n.props.onPress();await pause();await pause();});}
async function settle(){for(let i=0;i<6;i++)await act(async()=>pause());}
async function run(){
 const built=await build({entryPoints:[path.resolve(__dirname,'../../mobile/features/companyChat/CompanyChat.js')],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],define:{'process.env.EXPO_PUBLIC_FRAMMANAGER_SHARED_CHAT':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_SHARED_PDF':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID':'"demo-frammanager"'},plugins:[{name:'test-only-auth',setup(b){b.onResolve({filter:/^\.\.\/cloudBackup\/services$/},()=>({path:'fixture-auth',external:true}));}}]});
 const Module=require('node:module'),old=Module._load,m=new Module(__filename+'.bundle',module);m.filename=__filename+'.bundle';m.paths=[...module.paths,path.resolve(__dirname,'../../mobile/node_modules')];
 Module._load=function(x,...args){if(x in mocks)return mocks[x];if(x==='fixture-auth')return {cloudServices:{auth}};if(x.startsWith('expo-'))return {};return old.apply(this,[x,...args]);};
 try{
  m._compile(built.outputFiles[0].text,m.filename);Component=m.exports.default;
  const initial=JSON.stringify(state);
  await act(async()=>{root=create(R.createElement(Component,props()));await pause();});
  has('données financières privées');await tap('Envoyer le PDF en ligne');await settle();
  a.equal(route.sharedOrgId,'org');has('Bilan Janvier.pdf');
  a.equal([...fsDocs.keys()].filter(k=>k.includes('/nativeChatFiles/')).length,1);
  await act(async()=>{uid='bob';epoch++;for(const f of watchers)f();await pause();});await settle();
  has('Bilan Janvier.pdf');await tap('Ouvrir ou partager le PDF');
  a(shared);a.deepEqual(shared.data,bytes);a(!files.has(shared.uri));a.equal(JSON.stringify(state),initial);
  console.log('Parcours PDF chat privé simulé : export autorisé, confirmation en ligne dans l’entreprise d’origine, fichier reçu et partagé par un second compte, nettoyage du cache, aucun octet dans SQLite.');
 }finally{Module._load=old;if(root)await act(async()=>root.unmount());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
