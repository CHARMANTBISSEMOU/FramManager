'use strict';
const {AndroidConfig,withAndroidManifest}=require('expo/config-plugins');
const SERVICE='android.speech.RecognitionService';
module.exports=function withAndroidGuideVoice(config){
 config=AndroidConfig.Permissions.withPermissions(config,['android.permission.RECORD_AUDIO']);
 return withAndroidManifest(config,mod=>{
  const manifest=mod.modResults.manifest;
  const queries=manifest.queries??(manifest.queries=[]);
  if(!queries.some(q=>q.intent?.some(i=>i.action?.some(a=>a.$?.['android:name']===SERVICE)))){
   if(!queries.length)queries.push({});
   const q=queries[0];
   (q.intent??(q.intent=[])).push({action:[{$:{'android:name':SERVICE}}]});
  }
  return mod;
 });
};
