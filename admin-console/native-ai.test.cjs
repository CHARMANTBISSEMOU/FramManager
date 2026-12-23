'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createNativeAiHandler,ROOT}=require('./native-ai-routes.cjs');
const {createEncryptedVault,COLLECTION}=require('./ai-encrypted-vault.cjs');
const {startServer}=require('./local.cjs');
const {createAiKeys}=require('./ai-keys.cjs');
const sample='synthetic-not-real-key-4321',id='a'.repeat(32),other='b'.repeat(32);
function memoryDb(){
 const rows=new Map();
 const db={collection:c=>({doc:i=>{const path=c+'/'+i;return {
  get:async()=>({data:()=>rows.get(path)}),
  create:async v=>{if(rows.has(path))throw Error('duplicate');rows.set(path,v);},
  delete:async()=>rows.delete(path)
 };}})};
 return {rows,db};
}
test('coffre AES-GCM : aucun texte brut, authentifie le projet et le document, pas de remplacement',async()=>{
 const {rows,db}=memoryDb(),key=Buffer.alloc(32,7).toString('base64');
 a.throws(()=>createEncryptedVault({db,projectId:'demo-frammanager'}));
 const v=createEncryptedVault({db,projectId:'demo-frammanager',masterKey:key});
 await v.put(id,sample);const saved=rows.get(COLLECTION+'/'+id);
 a.doesNotMatch(JSON.stringify(saved),new RegExp(sample));
 a.equal(await v.read(id),sample);await a.rejects(v.put(id,'other-fake-key-456'));
 rows.set(COLLECTION+'/'+other,saved);await a.rejects(v.read(other));
 await a.rejects(createEncryptedVault({db,projectId:'demo-other',masterKey:key}).read(id));
 await a.rejects(createEncryptedVault({db,projectId:'demo-frammanager',masterKey:Buffer.alloc(32,8).toString('base64')}).read(id));
 rows.set(COLLECTION+'/'+id,{...saved,tag:Buffer.alloc(16).toString('base64')});await a.rejects(v.read(id));
 await v.remove(id);await a.rejects(v.read(id));
});
test('routes mobiles réelles : MFA TOTP récent, email confirmé, révocation, droits, aucune clé dans les retours',async()=>{
 const {rows,db}=memoryDb(),vault=createEncryptedVault({db,projectId:'demo-frammanager',masterKey:Buffer.alloc(32,9).toString('base64')});
 const ts=1760000000000,now=()=>ts;
 const base={uid:'alice',email_verified:true,frammanagerGlobalAdmin:true,firebase:{sign_in_second_factor:'totp'},auth_time:ts/1000,exp:ts/1000+600};
 let identity=base,reads=0;
 const auth={verifyIdToken:async(token,revoked)=>{a.equal(token,'abc.def.ghi');a.equal(revoked,true);if(identity instanceof Error)throw identity;return identity;}};
 const grant={uid:'alice',role:'super-admin',active:true,capabilities:['ai.keys','ai.keys.write'],expiresAt:{toMillis:()=>ts+600000}};
 rows.set('frammanagerAdminGrants/alice',grant);
 const metadata=new Map(),purposes={},store={readPurposes:async()=>({...purposes}),assignPurpose:async(k,p)=>{if(!metadata.get(k)?.active)throw Object.assign(Error(),{status:409});purposes[p]=k;},list:async()=>{reads++;return [...metadata.values()];},get:async k=>metadata.get(k),reserve:async row=>metadata.set(row.id,row),mutate:async(k,_info,fn)=>{const v=fn(metadata.get(k));metadata.set(k,v);return v;},remove:async k=>metadata.delete(k)};
 const service=createAiKeys({store,vault,transport:{list:async(provider,key)=>{a.equal(provider,'gemini');a.equal(key,sample);return [{id:'fixture-text-model'}];}},newId:()=>id,now});
 a.equal(createNativeAiHandler({auth,db,service}),null);
 const api=createNativeAiHandler({auth,db,service,enabled:true,now}),server=startServer({nativeAiApi:api});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root='http://127.0.0.1:'+server.address().port+ROOT;
 async function call(suffix='',method='GET',body,extra={}){
  const r=await fetch(root+suffix,{method,headers:{Authorization:'Bearer abc.def.ghi',...(body?{'Content-Type':'application/json'}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})});
  const raw=await r.text();a.doesNotMatch(raw,new RegExp(sample));return [r.status,raw?JSON.parse(raw):null];
 }
 try{
  for(const t of [new Error('revoked'),{...base,email_verified:false},{...base,frammanagerGlobalAdmin:false},{...base,firebase:{}},{...base,auth_time:base.auth_time-301}]){
   identity=t;a.equal((await call())[0],403);
  }
  identity=base;
  a.equal((await call('','GET',null,{Cookie:'old-session=1'}))[0],403);
  a.equal((await call('','GET',null,{Origin:'https://example.invalid'}))[0],403);
  a.equal(reads,0);
  rows.set('frammanagerAdminGrants/alice',{...grant,capabilities:['ai.keys']});
  a.equal((await call('', 'POST',{provider:'gemini',label:'Recette',apiKey:sample}))[0],403);
  rows.set('frammanagerAdminGrants/alice',grant);
  a.equal((await call('', 'POST',{provider:'gemini',label:'Recette',apiKey:sample}))[0],201);
  a.equal((await call())[1].keys[0].active,false);
  a.equal((await call('/'+id+'/test','POST'))[1].models[0].id,'fixture-text-model');
  a.equal((await call('/'+id+'/model','POST',{model:'fixture-text-model'}))[0],200);
  a.equal((await call('/'+id+'/purpose','POST',{purpose:'incidents'}))[0],409);
  a.equal((await call('/'+id+'/activation','POST',{active:true}))[1].key.active,true);
  a.equal((await call('/'+id+'/purpose','POST',{purpose:'incidents'}))[0],200);a.equal((await call())[1].purposes.incidents,id);
  rows.set('frammanagerAdminGrants/alice',{...grant,active:false});
  a.equal((await call())[0],403);
  rows.set('frammanagerAdminGrants/alice',grant);
  a.equal((await call('/'+id,'DELETE'))[0],204);await a.rejects(vault.read(id));
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
test('écoute externe explicite uniquement avec mode Firebase et frontal HTTPS déclaré',()=>{
 const {bindFromEnv}=require('./local.cjs');
 a.equal(bindFromEnv({}),'127.0.0.1');a.throws(()=>bindFromEnv({FRAM_ADMIN_BIND:'0.0.0.0'}));
 a.throws(()=>bindFromEnv({FRAM_ADMIN_BIND:'0.0.0.0',FRAM_ADMIN_MODE:'firebase',FRAM_ADMIN_SESSION_ORIGIN:'http://example.invalid'}));
 a.equal(bindFromEnv({FRAM_ADMIN_BIND:'0.0.0.0',FRAM_ADMIN_MODE:'firebase',FRAM_ADMIN_SESSION_ORIGIN:'https://example.invalid'}),'0.0.0.0');
});
