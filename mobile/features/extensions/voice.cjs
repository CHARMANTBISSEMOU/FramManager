'use strict';

const commands=new Map([
 ['d accord','next'],['j ai compris','next'],['suivant','next'],['etape suivante','next'],
 ['passer','skip'],['passer le guide','skip'],
]);
function guideCommand(phrase){
 if(typeof phrase!=='string'||phrase.length>80)return null;
 return commands.get(phrase.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .replace(/['’]/g,' ').replace(/[.!?]+$/g,'').trim().replace(/\s+/g,' '))??null;
}

const options=Object.freeze({lang:'fr-FR',requiresOnDeviceRecognition:true,continuous:false,
 interimResults:false,maxAlternatives:1,addsPunctuation:false});
function createVoice(native,{android=false,api=0,timeoutMs=8000}={}){
 let active=null;
 const available=()=>{
  // The pinned native implementation only selects the on-device API on Android 13+.
  try{return android&&api>=33&&native?.supportsOnDeviceRecognition()===true;}
  catch{return false;}
 };
 function listen({beforeStart=()=>{},canStart=()=>true,onOutcome=()=>{}}={}){
  if(!available()){onOutcome('unavailable');return ()=>{};}
  if(active){onOutcome('busy');return ()=>{};}
  const s={subs:[],started:false,aborting:false,reported:false,cancelled:false};
  active=s;
  function release(){
   clearTimeout(s.timer);
   s.subs.forEach(sub=>sub.remove());
   s.subs=[];
   if(active===s)active=null;
  }
  function report(value){
   if(s.reported||s.cancelled)return;
   s.reported=true;onOutcome(value);
  }
  function abort(){
   if(active!==s)return;
   s.cancelled=true;
   if(!s.started){release();return;}
   clearTimeout(s.timer);
   if(!s.aborting){s.aborting=true;try{native.abort();}catch{}}
   // Wait for native 'end' before allowing another session, even across screens.
  }
  Promise.resolve().then(async()=>{
   if(s.cancelled||active!==s)return;
   const perm=await native.requestMicrophonePermissionsAsync();
   if(s.cancelled||active!==s)return;
   if(!perm?.granted){release();report('denied');return;}
   await beforeStart();
   if(s.cancelled||active!==s)return;
   if(!canStart()){release();report('unavailable');return;}
   s.subs.push(native.addListener('result',e=>{
    if(e.isFinal) s.result=guideCommand(e.results?.[0]?.transcript)??'unknown';
   }));
   s.subs.push(native.addListener('error',e=>{
    s.result=['no-speech','no-match'].includes(e.error)?'unknown':'unavailable';
   }));
   s.subs.push(native.addListener('end',()=>{
    release();report(s.result??'unknown');
   }));
   s.started=true;
   s.timer=setTimeout(()=>{report('timeout');abort();},timeoutMs);
   try{native.start({...options});}
   catch{release();report('unavailable');}
  }).catch(()=>{release();report('unavailable');});
  return abort;
 }
 return {available,listen};
}
module.exports={guideCommand,createVoice};
