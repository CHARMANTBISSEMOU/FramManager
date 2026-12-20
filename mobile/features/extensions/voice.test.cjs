const test=require('node:test');
const assert=require('node:assert/strict');
const {guideCommand,createVoice}=require('./voice.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(perm={granted:true}){
 const listeners=new Map(),calls=[];
 const native={
  supportsOnDeviceRecognition:()=>true,
  requestMicrophonePermissionsAsync:async()=>{calls.push('permission');return perm;},
  addListener(k,f){listeners.set(k,f);return {remove:()=>listeners.delete(k)};},
  start:o=>calls.push(o),abort:()=>calls.push('abort'),
 };
 return {native,calls,emit:(k,e)=>listeners.get(k)?.(e),listeners};
}
test('guide: seules les commandes entières sont interprétées',()=>{
 for(const term of ['D’accord !','ÉTAPE SUIVANTE','J’ai compris','Suivant.'])assert.equal(guideCommand(term),'next');
 assert.equal(guideCommand('Passer le guide'),'skip');
 for(const term of ['ne pas passer','ouvrir les ventes','suivant puis passer','enregistrer','',{}])assert.equal(guideCommand(term),null);
});
test('guide: pas de micro sur API plus ancienne ni sans service local',async()=>{
 const f=fixture(),out=[];
 createVoice(f.native,{android:true,api:32}).listen({onOutcome:x=>out.push(x)});
 f.native.supportsOnDeviceRecognition=()=>false;
 createVoice(f.native,{android:true,api:33}).listen({onOutcome:x=>out.push(x)});
 await tick();
 assert.deepEqual(out,['unavailable','unavailable']);assert.deepEqual(f.calls,[]);
});
test('guide: reconnaissance ponctuelle, locale et sans résultat partiel',async()=>{
 const f=fixture(),out=[],v=createVoice(f.native,{android:true,api:35});
 v.listen({beforeStart:()=>f.calls.push('stop narration'),onOutcome:x=>out.push(x)});
 await tick();
 assert.deepEqual(f.calls.slice(0,2),['permission','stop narration']);
 assert.deepEqual(f.calls[2],{lang:'fr-FR',requiresOnDeviceRecognition:true,continuous:false,interimResults:false,maxAlternatives:1,addsPunctuation:false});
 f.emit('result',{isFinal:false,results:[{transcript:'passer'}]});
 assert.deepEqual(out,[]);
 f.emit('result',{isFinal:true,results:[{transcript:'d’accord'}]});
 f.emit('end');
 assert.deepEqual(out,['next']);assert.equal(f.listeners.size,0);
});
test('guide: refus de permission et retour au texte',async()=>{
 const f=fixture({granted:false}),out=[];
 createVoice(f.native,{android:true,api:33}).listen({onOutcome:x=>out.push(x)});
 await tick();assert.deepEqual(out,['denied']);assert.deepEqual(f.calls,['permission']);
});
test('guide: annulation et fin native isolent les écrans',async()=>{
 const f=fixture(),out=[],v=createVoice(f.native,{android:true,api:34});
 const stop=v.listen({onOutcome:x=>out.push(x)});
 await tick();stop();
 v.listen({onOutcome:x=>out.push(x)});
 f.emit('result',{isFinal:true,results:[{transcript:'passer'}]});f.emit('end');
 v.listen({onOutcome:x=>out.push(x)});
 await tick();stop();
 assert.equal(f.calls.filter(x=>x==='abort').length,1);
 f.emit('end');assert.deepEqual(out,['busy','unknown']);
});
test('guide: quitter pendant la demande de permission ne lance pas le micro',async()=>{
 const f=fixture(),out=[],v=createVoice(f.native,{android:true,api:34});
 let allow;
 f.native.requestMicrophonePermissionsAsync=()=>new Promise(resolve=>{allow=resolve;});
 const stop=v.listen({onOutcome:x=>out.push(x)});await tick();
 stop();allow({granted:true});await tick();
 assert.deepEqual(out,[]);assert.deepEqual(f.calls,[]);
});
