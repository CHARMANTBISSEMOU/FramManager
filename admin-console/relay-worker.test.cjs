'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{generateKeyPairSync,randomBytes}=require('node:crypto');
const {seal}=require('../mobile/features/support/relay-envelope.cjs'),{createRelayDecryptor}=require('./relay-crypto.cjs'),{createRelayWorker,root,group,projection}=require('./relay-worker.cjs');
const {createAiKeys}=require('./ai-keys.cjs');
const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
const projectId='demo-frammanager',uid='fictitious-admin',id='1'.repeat(32),secret='fake-only-provider-key-009872';
const decryptor=createRelayDecryptor({privatePem:pair.privateKey,projectId});
const encrypt=(requestId,payload,actor=uid)=>seal({pem:pair.publicKey,projectId,uid:actor,requestId,payload,random:async n=>new Uint8Array(randomBytes(n))});
test('mobile → Node : RSA-OAEP SHA-256 + AES-GCM, nonce OS, secret jamais en clair et enveloppe liée à son UID/id',async()=>{
 const payload={operation:'add',params:{provider:'gemini',label:'Recette',apiKey:secret}},box=await encrypt(id,payload);
 a.equal(box.kid,decryptor.kid);a.doesNotMatch(JSON.stringify(box),new RegExp(secret));a.deepEqual(decryptor.open(box,uid,id),payload);
 a.throws(()=>decryptor.open(box,'other-admin',id));a.throws(()=>decryptor.open(box,uid,'2'.repeat(32)));
 a.throws(()=>decryptor.open({...box,data:Buffer.alloc(40).toString('base64')},uid,id));
 a.notEqual((await encrypt(id,payload)).data,box.data);
 await a.rejects(seal({pem:pair.publicKey,projectId,uid,requestId:id,payload,random:async()=>new Uint8Array(1)}),/sécurisé/);
});
test('relai sans HTTP : demande chiffrée, grant encore actif, traitement unique, reçu sans secret',async()=>{
 const rows=new Map(),meta=new Map(),secrets=new Map(),purposes={},time=1760000000000,now=()=>time;
 const ref=path=>({path,get:async()=>({data:()=>rows.get(path)}),set:async value=>rows.set(path,value),update:async value=>rows.set(path,{...rows.get(path),...value})});
 let chain=Promise.resolve();
 const db={doc:ref,collectionGroup:g=>({orderBy:()=>({limit:()=>({get:async()=>({docs:[...rows.keys()].filter(p=>p.includes('/'+g+'/')).map(p=>({ref:ref(p)}))})})})}),runTransaction:fn=>{const job=chain.then(()=>fn({get:r=>r.get(),create:(r,v)=>{a.ok(!rows.has(r.path));rows.set(r.path,v);},set:(r,v)=>rows.set(r.path,v),delete:r=>rows.delete(r.path)}));chain=job.catch(()=>{});return job;}};
 const g={uid,role:'super-admin',active:true,capabilities:['tickets','ai.keys','ai.keys.write'],expiresAt:{toMillis:()=>time+3600000}};
 rows.set('frammanagerAdminGrants/'+uid,g);
 const store={list:async()=>[...meta.values()],readPurposes:async()=>({...purposes}),assignPurpose:async(key,p)=>{purposes[p]=key;},get:async k=>meta.get(k),reserve:async r=>meta.set(r.id,r),mutate:async(k,_,fn)=>{const row=fn(meta.get(k));meta.set(k,row);return row;},remove:async k=>meta.delete(k)};
 const keyId='a'.repeat(32),keys=createAiKeys({store,vault:{put:async(k,v)=>secrets.set(k,v),read:async k=>secrets.get(k),remove:async k=>secrets.delete(k)},transport:{list:async()=>[{id:'model-fixture'}]},newId:()=>keyId,now}),worker=createRelayWorker({db,keys,decryptor,now,enabled:true});
 async function enqueue(n,operation,params){const requestId=n.repeat(32),path=root+'/'+uid+'/'+group+'/'+requestId;rows.set(path,{...await encrypt(requestId,{operation,params}),requestedAt:{toMillis:()=>time-1000}});const receipt=root+'/'+uid+'/receipts/'+requestId;rows.set(receipt,{status:'pending',requestedAt:{toMillis:()=>time-1000}});return receipt;}
 const receipt=await enqueue('1','add',{provider:'gemini',label:'Recette',apiKey:secret});
 const [x,y]=await Promise.all([worker.run(),worker.run()]);a.equal(x.processed+y.processed,1);a.equal(secrets.get(keyId),secret);a.equal(rows.get(receipt).status,'termine');
 const tested=await enqueue('2','test',{id:keyId});await worker.run();a.deepEqual(rows.get(tested).models,['model-fixture']);
 const model=await enqueue('3','model',{id:keyId,model:'model-fixture'});await worker.run();a.equal(rows.get(model).status,'termine');
 await enqueue('4','activation',{id:keyId,active:true});await worker.run();
 await enqueue('5','purpose',{id:keyId,purpose:'incidents'});await worker.run();a.equal(rows.get(projection).purposes.incidents,keyId);
 const refused=await enqueue('6','delete',{id:keyId});rows.set('frammanagerAdminGrants/'+uid,{...g,active:false});await worker.run();a.equal(rows.get(refused).status,'refuse');a.equal(secrets.get(keyId),secret);
 a.doesNotMatch(JSON.stringify([...rows.values()]),new RegExp(secret));
});
