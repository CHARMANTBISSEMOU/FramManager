'use strict';
const {build}=require('esbuild'),React=require('react'),{create,act}=require('react-test-renderer'),assert=require('node:assert/strict'),path=require('node:path');
const {randomBytes}=require('crypto');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const fake=name=>React.forwardRef((props,ref)=>React.createElement(name,{...props,ref}));
let alert,root,saved=false,enabled=false,shared=false,pdf='';
const rn={...Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','Image','Switch'].map(x=>[x,fake(x)])),StyleSheet:{create:v=>v,flatten:v=>v,hairlineWidth:1},Platform:{OS:'android'},useWindowDimensions:()=>({width:400,height:800,fontScale:1}),Alert:{alert:(title,body,actions)=>{alert={title,body,actions};}}};
const mocks={'react-native':rn,'expo-print':{printToFileAsync:async ({html})=>{pdf=html;return {uri:'fixture.pdf'}}},'expo-sharing':{isAvailableAsync:async()=>true,shareAsync:async()=>{shared=true}}};
const wait=()=>new Promise(resolve=>setImmediate(resolve));
const text=n=>typeof n==='string'?n:n?.children?.map(text).join(' ')??'';
const button=label=>root.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label||n.findAllByType('Text').some(x=>text(x)===label));
async function tap(label){const b=button(label);assert(b,'Bouton absent : '+label);assert(!b.props.disabled);await act(async()=>{b.props.onPress();await wait();});}
async function run(){
 const program=await build({entryPoints:[path.resolve(__dirname,'../../mobile/features/support/NativeSparkReview.js')],bundle:true,write:false,platform:'node',format:'cjs',loader:{'.js':'jsx'},external:['react','react-native','expo-*'],define:{'process.env.EXPO_PUBLIC_FRAMMANAGER_SPARK_RELAY':'"true"'}});
 const Module=require('module'),old=Module._load,compiled=new Module(__filename+'.bundle',module);compiled.filename=__filename+'.bundle';compiled.paths=module.paths;
 Module._load=function(m,...args){if(m in mocks)return mocks[m];return old.apply(this,[m,...args]);};
 try{compiled._compile(program.outputFiles[0].text,compiled.filename);}finally{Module._load=old;}
 const end=Date.UTC(2026,11,24,12),r={start:end-3600000,end,events:1,complete:true,enabled:1,scanned:1,groups:[{code:'sync-conflict',label:'Conflit de synchronisation',count:1}],status:'Signaux à examiner'};
 const api={sparkSettings:async()=>168,sparkScheduledReview:async()=>r,sparkAutoConfig:async()=>({enabled}),sparkAutoResult:async()=>enabled?{stage:'analysed',answer:'Hypothèse de test.'}:null,assertSpark:async()=> 'admin',sparkAutoSet:async (x,prepare,random)=>{if(x){assert.deepEqual(await prepare('admin','a'.repeat(32)),{sealed:true});}enabled=x;return {enabled:x};}};
 const localAi={prepareAutomatic:async(uid,pem,pid,id)=>{assert.equal(uid,'admin');assert.equal(pem,'nonsecret-public-fixture');assert.equal(pid,'demo-frammanager');return {sealed:true}},ask:async()=> 'analyse manuelle'};
 try{
  await act(async()=>{root=create(React.createElement(compiled.exports.default,{api,localAi,autoPem:'nonsecret-public-fixture',projectId:'demo-frammanager',random:async n=>Uint8Array.from(randomBytes(n))}));await wait();});
  await tap('Activer avec la clé affectée aux incidents');assert.match(alert.body,/plafond de facturation de 0/);assert.equal(enabled,false);
  await act(async()=>{alert.actions.find(x=>x.text==='Quota gratuit confirmé').onPress();await wait();});assert(enabled);assert(button('Désactiver la revue IA distante'));
  await tap('Consulter le dernier bilan planifié');assert.match(JSON.stringify(root.toJSON()),/Hypothèse de test/);
  await tap('Exporter le rapport PDF');assert(shared);assert.match(pdf,/Hypothèse de test/);
  await tap('Désactiver la revue IA distante');assert.equal(enabled,false);
  console.log('Parcours JSX : accord explicite, activation, bilan distant, PDF et désactivation confirmés sur mocks.');
 }finally{if(root)await act(async()=>root.unmount());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
