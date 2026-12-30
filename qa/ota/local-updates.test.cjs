'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {runtime,origin,packageName,prepare,server}=require('./local-updates.cjs');
const config={android:{package:packageName},runtimeVersion:runtime,updates:{enabled:true,url:origin+'/manifest'},extra:{frammanagerQa:true}};
test('local update offers only matching Android QA runtime and immutable hashed assets',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fram-ota-fixture-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'assets'));
 fs.writeFileSync(path.join(root,'assets/testimage'),'fake asset');
 fs.writeFileSync(path.join(root,'entry.hbc'),'fake bundle');
 fs.writeFileSync(path.join(root,'metadata.json'),JSON.stringify({fileMetadata:{android:{bundle:'entry.hbc',assets:[{path:'assets/testimage',ext:'png'}]}}}));
 assert.throws(()=>prepare(root,{...config,android:{package:'production'}}),/Unsafe/);
 assert.throws(()=>prepare(root,{...config,extra:{frammanagerQa:true,eas:{projectId:'prod'}}}),/Unsafe/);
 const p=prepare(root,config);
 let ready=false;
 const s=server(p,()=>ready);await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));t.after(()=>s.close());
 const url='http://127.0.0.1:'+s.address().port,headers={'expo-runtime-version':runtime,'expo-platform':'android','expo-protocol-version':'1'};
 assert.equal((await fetch(url+'/manifest',{headers})).status,204);
 ready=true;assert.equal((await fetch(url+'/manifest')).status,406);
 assert.equal((await fetch(url+'/manifest',{headers:{...headers,'expo-runtime-version':'prod'}})).status,406);
 const res=await fetch(url+'/manifest',{headers});assert.equal(res.status,200);const m=await res.json();
 assert.equal(m.runtimeVersion,runtime);assert.equal(m.assets[0].key,'testimage');
 for(const asset of [m.launchAsset,...m.assets]){
  const body=Buffer.from(await(await fetch(url+new URL(asset.url).pathname)).arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(body).digest('base64url'),asset.hash);
 }
 assert.equal((await fetch(url+'/asset/unknown')).status,404);
});
