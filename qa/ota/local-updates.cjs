'use strict';
// Isolated emulator-only Expo Updates v1 server. It cannot serve production.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const runtime='frammanager-ota-qa-1.0.7',origin='http://127.0.0.1:8765',packageName='com.charmantbissemou.frammanagerrecette';
const MIME={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp3:'audio/mpeg',wav:'audio/wav',ttf:'font/ttf',otf:'font/otf',json:'application/json',hbc:'application/javascript',js:'application/javascript'};
function safeConfig(c){
 if(c?.android?.package!==packageName||c?.runtimeVersion!==runtime||c?.updates?.url!==origin+'/manifest'||c?.updates?.enabled!==true||c?.extra?.eas||c?.extra?.frammanagerQa!==true)throw Error('Unsafe OTA test configuration');
 return c;
}
function prepare(root,config,now=new Date()){
 root=fs.realpathSync(root);safeConfig(config);
 const metadata=JSON.parse(fs.readFileSync(path.join(root,'metadata.json'),'utf8'));
 const android=metadata.fileMetadata?.android;
 if(!android||!Array.isArray(android.assets)||typeof android.bundle!=='string')throw Error('Android Expo export not found');
 const files=new Map();
 function asset(file,extension,launch=false){
  if(typeof file!=='string'||path.isAbsolute(file))throw Error('Invalid asset path');
  const filename=fs.realpathSync(path.join(root,file));
  if(!filename.startsWith(root+path.sep)||!fs.statSync(filename).isFile())throw Error('Asset escapes isolated export');
  const data=fs.readFileSync(filename),hash=crypto.createHash('sha256').update(data).digest('base64url');
  const ext=String(extension||path.extname(file).slice(1)).toLowerCase().replace(/^\./,'');
  if(!launch&&!/^[a-z0-9]{1,10}$/.test(ext))throw Error('Invalid asset extension');
  const contentType=launch?'application/javascript':MIME[ext]??'application/octet-stream';
  // Expo export file names under assets/ are the Metro asset keys.
  const key=launch?crypto.createHash('md5').update(data).digest('hex'):path.basename(file,path.extname(file));
  files.set(hash,{data,contentType});
  return {hash,key,contentType,...(launch?{}:{fileExtension:'.'+ext}),url:origin+'/asset/'+hash};
 }
 const launchAsset=asset(android.bundle,'hbc',true);
 const assets=android.assets.map(a=>asset(a.path,a.ext));
 return {manifest:{id:crypto.randomUUID(),createdAt:now.toISOString(),runtimeVersion:runtime,launchAsset,assets,metadata:{},extra:{expoClient:config}},files};
}
const headers={'expo-protocol-version':'1','expo-sfv-version':'0','expo-manifest-filters':'','expo-server-defined-headers':'','cache-control':'private, max-age=0'};
function server(prepared,enabled,logger=()=>{}){
 return http.createServer((req,res)=>{
  const respond=(status,extra={},body)=>{res.writeHead(status,{...headers,...extra});res.end(body);};
  if(req.method!=='GET'){respond(405);return;}
  if(req.url==='/manifest'){
   if(req.headers['expo-runtime-version']!==runtime||req.headers['expo-platform']!=='android'||String(req.headers['expo-protocol-version'])!=='1'||req.headers['expo-expect-signature']){respond(406);return;}
   if(!enabled()){respond(204);return;}
   logger('manifest '+prepared.manifest.id);
   respond(200,{'content-type':'application/expo+json'},JSON.stringify(prepared.manifest));return;
  }
  const match=/^\/asset\/([A-Za-z0-9_-]{43})$/.exec(req.url??''),entry=match&&prepared.files.get(match[1]);
  if(!entry){respond(404);return;}
  logger('asset '+match[1]);
  respond(200,{'content-type':entry.contentType,'content-length':entry.data.length,'cache-control':'immutable, max-age=31536000'},entry.data);
 });
}
if(require.main===module){
 if(process.env.FRAMMANAGER_QA_BUILD!=='1'||process.env.FRAMMANAGER_QA_OTA!=='1'||process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID!=='demo-frammanager')throw Error('Only the test emulator may start this server');
 const [, ,root,configPath,ready]=process.argv;
 const prepared=prepare(root,JSON.parse(fs.readFileSync(configPath,'utf8')));
 server(prepared,()=>fs.existsSync(ready),x=>console.log(x)).listen(8765,'127.0.0.1',()=>console.log('OTA QA ready; manifest disabled until marker'));
}
module.exports={runtime,origin,packageName,safeConfig,prepare,server};
