'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),path=require('node:path');
const config=path.resolve(__dirname,'../../app.config.js');
function result(extra={}){
 const env={...process.env};
 for(const k of ['FRAMMANAGER_QA_BUILD','EXPO_PUBLIC_FRAMMANAGER_QA_BUILD','EXPO_PUBLIC_FRAMMANAGER_QA_EMULATOR','EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID','EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY','FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE','FRAMMANAGER_EAS_PROJECT_ID'])delete env[k];
 return spawnSync(process.execPath,['-e','console.log(JSON.stringify(require('+JSON.stringify(config)+').expo))'],{env:{...env,...extra},encoding:'utf8'});
}
test('QA uses isolated native package and disables production updates; normal build unchanged',()=>{
 const normal=JSON.parse(result().stdout);assert.equal(normal.android.package,'com.charmantbissemou.frammanagerv2');assert.ok(normal.updates.url.includes('f957f71d'));
 const qa=JSON.parse(result({FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID:'frammanager-recette-android',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY:'fake-public-key'}).stdout);
 assert.equal(qa.android.package,'com.charmantbissemou.frammanagerrecette');assert.equal(qa.updates.enabled,false);assert.equal(qa.updates.url,undefined);assert.equal(qa.extra.eas,undefined);
});
test('mixed project or push configurations cannot build',()=>{
 for(const env of [{FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID:'frammanager-565e6',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY:'fake-public-key'},{EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID:'frammanager-recette-android'},{FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID:'frammanager-recette-android',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY:'fake-public-key',FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE:'1'}])assert.notEqual(result(env).status,0);
});

test('native emulator recipe is strictly demo-only and never enables updates',()=>{
 const qa=JSON.parse(result({FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_QA_BUILD:'1',EXPO_PUBLIC_FRAMMANAGER_QA_EMULATOR:'1',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID:'demo-frammanager',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY:'fake-only-emulator'}).stdout);
 assert.equal(qa.android.package,'com.charmantbissemou.frammanagerrecette');assert.equal(qa.updates.enabled,false);
 assert.notEqual(result({EXPO_PUBLIC_FRAMMANAGER_QA_EMULATOR:'1',EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID:'demo-frammanager'}).status,0);
});
