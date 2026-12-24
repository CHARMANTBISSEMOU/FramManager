'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{generateKeyPairSync,randomBytes}=require('node:crypto');
const {seal}=require('../mobile/features/support/relay-envelope.cjs'),{fieldsOfConfig}=require('../mobile/features/support/spark-auto-ai.cjs'),{analyse}=require('./spark-auto-ai.cjs');
const projectId='demo-frammanager',adminUid='admin',end=Date.UTC(2026,11,24,12),configId='a'.repeat(32),doc='projects/'+projectId+'/databases/(default)/documents',key='test-key-never-real-abc123';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
const report={events:3,complete:true,end,groups:[{code:'sync-conflict',count:3}]};
async function fixture(){
 const box=await seal({pem:publicKey,projectId,uid:adminUid,requestId:configId,random:n=>Uint8Array.from(randomBytes(n)),payload:{provider:'gemini',model:'gemini-test',key,freeConfirmed:true}});
 const cfg='/frammanagerSparkAiConfig/'+adminUid,docs=new Map([[cfg,{fields:{...fieldsOfConfig({enabled:true,configId,box}),updatedAt:{timestampValue:new Date(end-1).toISOString()}}}]]);
 let calls=0;
 const client={doc,call:async(path,body)=>{
  if(path!==':commit')return docs.get(path)??null;
  for(const w of body.writes)if(w.currentDocument?.exists===false&&docs.has(w.update.name.slice(doc.length)))throw Error('already reserved');
  for(const w of body.writes){const p=w.update.name.slice(doc.length);docs.set(p,{fields:{...(docs.get(p)?.fields??{}),...w.update.fields}});}return {};
 }};
 const options={client,adminUid,projectId,privatePem:privateKey,report,now:()=>end,fetchImpl:async(url,opts)=>{
  calls++;assert.match(url,/^https:\/\/generativelanguage.googleapis.com/);assert.equal(opts.headers['x-goog-api-key'],key);assert(!opts.body.includes(key));assert(!opts.body.includes(adminUid));
  return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'Hypothèse : conflit. Vérifier la révision.'}]}}]})};
 }};
 return {cfg,docs,options,calls:()=>calls};
}
test('Scellé, appel unique et contrôles des données envoyées',async()=>{
 const f=await fixture();assert.equal((await analyse(f.options)).status,'analysed');assert.equal(f.calls(),1);
 assert.equal((await analyse(f.options)).status,'already-reserved');assert.equal(f.calls(),1);
 assert.equal((await analyse({...f.options,report:{...report,end:end+3600000}})).status,'daily-cap');assert.equal(f.calls(),1);
 assert(!JSON.stringify([...f.docs]).includes(key));
});
test('Aucun modèle si zéro signal, couverture incomplète, clé désactivée ou non valide',async()=>{
 const f=await fixture();assert.equal((await analyse({...f.options,report:{...report,events:0}})).status,'no-signal');
 assert.equal((await analyse({...f.options,report:{...report,complete:false}})).status,'not-enabled-or-incomplete');
 assert.equal((await analyse({...f.options,privatePem:''})).status,'not-enabled-or-incomplete');
 f.docs.get(f.cfg).fields.enabled.booleanValue=false;assert.equal((await analyse(f.options)).status,'not-enabled');assert.equal(f.calls(),0);
});
test('Erreur fournisseur, jamais de relance ; le contenu inattendu n’est pas propagé',async()=>{
 const f=await fixture();assert.equal((await analyse({...f.options,fetchImpl:async()=>{throw Error(key)}})).status,'failed');
 assert.equal((await analyse(f.options)).status,'already-reserved');assert.equal(f.calls(),0);
 assert(!JSON.stringify([...f.docs]).includes(key));
});
