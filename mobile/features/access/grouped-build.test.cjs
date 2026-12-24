'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const configPath=require.resolve('../../app.config.js');
const buildProfile=require('../../eas.json').build['preview-groupee'];
const packageName='com.charmantbissemou.frammanagerv2';
const fixture={project_info:{project_id:'frammanager-565e6',project_number:'1063857274269'},
 client:[{client_info:{mobilesdk_app_id:'1:1063857274269:android:3efb38e2d65df0b4cbc374',
 android_client_info:{package_name:packageName}},api_key:[{current_key:'fictif-not-real-key'}]}]};
function config(){delete require.cache[configPath];return require(configPath).expo;}
test('APK groupée : même package Android, version supérieure, SecureStore et configuration cliente FCM stricte',()=>{
 const oldFlag=process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE,oldFile=process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'frammanager-config-test-')),file=path.join(dir,'synthetic.json');
 try{
  delete process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE;
  delete process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE;
  const normal=config();assert.equal(normal.android.package,packageName);assert.equal(normal.version,'1.0.7');assert.equal(normal.android.versionCode,8);
  assert(normal.plugins.includes('expo-secure-store'));
  assert.equal(buildProfile.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE,'1');
  process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE='1';
  assert.throws(config,/Fichier Firebase Android/);
  process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE=file;
  for(const bad of [
   {...fixture,project_info:{project_id:'wrong',project_number:'1063857274269'}},
   {...fixture,project_info:{project_id:'frammanager-565e6',project_number:'1'}},
   {...fixture,type:'service_account'},{...fixture,private_key:'fictif'},
   {...fixture,client:[{...fixture.client[0],client_info:{...fixture.client[0].client_info,mobilesdk_app_id:'wrong'}}]},
   {...fixture,client:[{...fixture.client[0],api_key:[]}]}
  ]){
   fs.writeFileSync(file,JSON.stringify(bad));assert.throws(config,/ne correspond pas/);
  }
  fs.writeFileSync(file,JSON.stringify(fixture));
  const grouped=config();assert.equal(grouped.extra.frammanagerAndroidPushReady,true);
  assert.equal(grouped.android.googleServicesFile,file);
  assert(grouped.plugins.some(p=>Array.isArray(p)&&p[0]==='expo-notifications'));
 }finally{
  if(oldFlag===undefined)delete process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE;else process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE=oldFlag;
  if(oldFile===undefined)delete process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE;else process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE=oldFile;
  delete require.cache[configPath];fs.rmSync(dir,{recursive:true,force:true});
 }
});
