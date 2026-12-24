'use strict';
const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),a=require('node:assert/strict'),path=require('node:path');
const {moduleLinkServer}=require('../../firebase/module-link-server.cjs');
const access=require('../../mobile/features/access/model.cjs'),{createLocalProfile}=require('../../mobile/features/access/local-profile.cjs'),feed=require('../../mobile/features/feed/model.cjs');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=n=>R.forwardRef((props,ref)=>R.createElement(n,{...props,ref}));
const rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:x=>x,flatten:x=>x,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:360,height:720,fontScale:1}),AppState:{currentState:'active',addEventListener:()=>({remove(){}})},Alert:{alert(){}}};
const db=new Map(Object.entries({
 'feedStores/store':{ownerUid:'sender',active:true,name:'Magasin de recette'},
 'organisations/target':{ownerUid:'pdg',active:true,name:'Entreprise cible',stockModules:{vet:true}},
 'organisations/target/members/pdg':{active:true},
 'publicOrganisations/target':{published:true,name:'Entreprise cible'}
}));
const store={transaction:fn=>fn({
 get:async p=>db.get(p),set:(p,v)=>db.set(p,v),create:(p,v)=>{a(!db.has(p));db.set(p,v);},update:(p,v)=>db.set(p,{...db.get(p),...v}),
 listLinkRefs:async p=>[...db].filter(([k])=>k.startsWith(p+'/')).map(([,v])=>v),
 listPublicTargets:async()=>[{id:'target'}],listMemberTargets:async()=>[],listTargetFarms:async()=>[]
})};
const server=moduleLinkServer({store});let uid='sender',epoch=1,networkFail=false;
const watchers=new Set(),auth={getCurrentUser:()=>({uid,emailVerified:true}),getSessionVersion:()=>epoch,getIdToken:async()=>uid,subscribe:f=>{watchers.add(f);return()=>watchers.delete(f);}};
globalThis.fetch=async(url,opt)=>{
 const u=new URL(url);a.equal(u.origin,'https://workspace.example.invalid');if(networkFail)throw Error('simulated outage');
 try{return {ok:true,status:200,json:async()=>server.handle({uid:opt.headers.Authorization.slice(7),method:opt.method,route:u.pathname,body:opt.body?JSON.parse(opt.body):{},key:opt.headers['Idempotency-Key']})};}
 catch(e){return {ok:false,status:e.status??503,json:async()=>({error:'unavailable'})};}
};
let state=createLocalProfile(access.initialState(),'local-recipe-1234','Profil de recette');
state=feed.create(state,{id:'store',name:'Magasin de recette'});
let root,route={name:'module-link-create',kind:'feed',storeId:'store'},Component;
const pause=()=>new Promise(r=>setImmediate(r)),text=n=>typeof n==='string'?n:n?.children?.map(text).join(' ')??'';
const has=s=>a(root.root.findAllByType('Text').some(n=>text(n).includes(s)),s);
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(t=>text(t)===label));
const props=()=>({state,route,go:next=>{route=next;root.update(R.createElement(Component,props()));},back(){}});
async function tap(label){const n=button(label);a(n,'Bouton absent : '+label);a(!n.props.disabled);await act(async()=>{await n.props.onPress();await pause();await pause();});}
async function switchUser(value){await act(async()=>{uid=value;epoch++;for(const f of watchers)f();await pause();await pause();});}
async function run(){
 const built=await build({entryPoints:[path.resolve(__dirname,'../../mobile/features/moduleLinks/RemoteLinks.js')],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],define:{'process.env.EXPO_PUBLIC_FRAMMANAGER_REMOTE_LINKS':'"true"','process.env.EXPO_PUBLIC_FRAMMANAGER_WORKSPACE_API_ORIGIN':'"https://workspace.example.invalid"'},plugins:[{name:'test-only-auth',setup(b){b.onResolve({filter:/^\.\.\/cloudBackup\/services$/},()=>({path:'fixture-auth',external:true}));}}]});
 const Module=require('node:module'),old=Module._load,m=new Module(__filename+'.bundle',module);m.filename=__filename+'.bundle';m.paths=[...module.paths,path.resolve(__dirname,'../../mobile/node_modules')];
 Module._load=function(x,...args){if(x==='react-native')return rn;if(x==='fixture-auth')return {cloudServices:{auth}};if(x.startsWith('expo-'))return {};return old.apply(this,[x,...args]);};
 try{
  m._compile(built.outputFiles[0].text,m.filename);Component=m.exports.default;
  const initial=JSON.stringify(state);
  await act(async()=>{root=create(R.createElement(Component,props()));await pause();await pause();});
  has('Entreprise cible');await tap('Entreprise cible');
  networkFail=true;await tap('Demander pour cette entreprise');has('Aucune demande n’a été confirmée.');
  a.equal([...db.keys()].filter(p=>p.includes('/moduleLinkRequests/')).length,0);
  networkFail=false;await tap('Demander pour cette entreprise');has('Demande confirmée par le serveur');
  await tap('Voir les demandes en ligne');has('En attente');has('Magasin de recette');
  await switchUser('pdg');has('À traiter en tant que PDG');await tap('Accepter');has('Approuvée');
  await switchUser('sender');has('Approuvée');a.equal(JSON.stringify(state),initial);
  console.log('Parcours de liaison en ligne simulé : annuaire, panne explicite, demande confirmée, PDG distinct, décision et affichage chez l’émetteur, sans mutation des stocks locaux.');
 }finally{Module._load=old;if(root)await act(async()=>root.unmount());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
