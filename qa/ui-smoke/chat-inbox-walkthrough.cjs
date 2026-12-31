'use strict';
const {build}=require('esbuild'),R=require('react'),{create,act}=require('react-test-renderer'),a=require('node:assert/strict'),path=require('node:path');
const access=require('../../mobile/features/access/model.cjs'),ctx=require('../../mobile/features/companyChat/context.cjs');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=n=>R.forwardRef((props,ref)=>R.createElement(n,{...props,ref})),rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:x=>x,flatten:x=>x,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:360,height:720,fontScale:1}),AppState:{currentState:'active',addEventListener:()=>({remove(){}})}};
const state0=()=>{let s={...access.initialState(),session:'owner'};s=access.createCompany(s,{id:'org-qa',name:'Entreprise QA'});s=access.createFarm(s,'org-qa',{id:'farm-qa',name:'Ferme QA'});s=access.createBand(s,'org-qa','farm-qa',{id:'band-qa',name:'Bande QA',type:'Chair',received:100,arrivalDate:'2026-12-01'});return {...s,organisations:s.organisations.map(o=>({...o,directoryOnlineUid:'online-owner'}))};};
let state=state0(),uid='online-owner',epoch=1,route={name:'home'},view=null;
const watchers=new Set(),auth={getCurrentUser:()=>({uid,emailVerified:true}),getSessionVersion:()=>epoch,subscribe:f=>{watchers.add(f);return()=>watchers.delete(f);}};
const mem=new Map(),storage={getItem:async k=>mem.get(k),setItem:async(k,v)=>mem.set(k,v)};
const inboxData=new Map(),calls=[];
const contextChat={list:async(s,who,limit)=>{a.equal(who,uid);calls.push({kind:s.kind,limit});return (inboxData.get(ctx.scopeId(s))??[]).slice(-limit);}};
const mocks={'react-native':rn,'expo-sqlite/kv-store':storage};
const code=`import React from 'react';import {Text} from 'react-native';import useChatInbox from '../../mobile/features/companyChat/useChatInbox';import ChatInbox from '../../mobile/features/companyChat/ChatInbox';export default function Harness({state,route,go,onInbox}){const inbox=useChatInbox(state,{uid:'online-owner',sent:[]},true,route);onInbox(inbox);return route.name==='home'?<Text>{inbox.unread}</Text>:<ChatInbox state={state} route={route} go={go} inbox={inbox}/>;}`;
const realSetInterval=global.setInterval,realClearInterval=global.clearInterval,intervals=new Map();let index=0;
global.setInterval=(fn,ms)=>{const id=++index;intervals.set(id,{fn,ms});return id;};
global.clearInterval=id=>intervals.delete(id);
const pause=()=>new Promise(r=>setImmediate(r)),flat=n=>typeof n==='string'?n:n?.children?.map(flat).join(' ')??'';
let App,root;const props=()=>({state,route,go:next=>{route=next;root.update(R.createElement(App,props()));},onInbox:v=>{view=v;}});
async function settle(){for(let j=0;j<4;j++)await act(async()=>pause());}
async function tick(){await act(async()=>{for(const {fn} of intervals.values())fn();await pause();});await settle();}
async function render(){await act(async()=>{if(root)root.update(R.createElement(App,props()));else root=create(R.createElement(App,props()));await pause();});await settle();}
function contains(s){return root.root.findAllByType('Text').some(t=>flat(t).includes(s));}
async function tap(label){const button=root.root.findAllByType('Pressable').find(n=>n.findAllByType('Text').some(t=>flat(t)===label));a(button,label);await act(async()=>{await button.props.onPress();await pause();});await settle();}
async function run(){
 const built=await build({stdin:{contents:code,loader:'jsx',resolveDir:__dirname},bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],plugins:[{name:'test-auth',setup(b){b.onResolve({filter:/^\.\.\/cloudBackup\/services$/},()=>({path:'fixture-auth',external:true}));}}]});
 const Module=require('node:module'),old=Module._load,m=new Module(__filename+'.bundle',module);m.filename=__filename+'.bundle';m.paths=module.paths;
 Module._load=function(x,...args){if(x in mocks)return mocks[x];if(x==='fixture-auth')return {cloudServices:{auth,contextChat}};return old.apply(this,[x,...args]);};
 try{
  m._compile(built.outputFiles[0].text,m.filename);App=m.exports.default;
  await render();a.equal(view.unread,0);
  const scope={orgId:'org-qa',farmId:'farm-qa',bandId:'band-qa',kind:'sale',date:'2026-12-04'};
  inboxData.set(ctx.scopeId(scope),[{id:'test-message-one',writerUid:'employee',writerLabel:'Solange QA',text:'Vente à vérifier',context:scope,at:'2026-12-04T10:00:00Z'}]);
  await tick();a.equal(view.unread,1,'Reception pendant Accueil');
  route={name:'company-chat'};await render();a(contains('Messages'));a(contains('Vente à vérifier'));a(contains('Solange QA'));a(!contains('Choisir une bande'));
  await tap('Vente du 2026-12-04 · Voir la journée');a.equal(route.name,'sales-edit');a.equal(route.saleDate,scope.date);a.equal(view.unread,0,'Lecture retire le badge');
  await act(async()=>root.unmount());root=null;route={name:'home'};await render();a.equal(view.unread,0,'Relance conserve lecture');
  await act(async()=>{uid='other-account';epoch++;for(const f of watchers)f();await pause();});await settle();a.equal(view.rows.length,0,'Changement compte retire messages distants');
  console.log('Parcours UI simulé : réception depuis Accueil, inbox unique, accès direct journée, lecture persistante, isolation compte.');
 }finally{if(root)await act(async()=>root.unmount());Module._load=old;}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{global.setInterval=realSetInterval;global.clearInterval=realClearInterval;});
