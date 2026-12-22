'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDiagnosticsTransport,createDiagnosticDelivery}=require('./diagnostics-transport.cjs');
const row={event:'sync-verification-failed',surface:'mobile',release:'unknown',secret:'not transmitted'};
test('accord explicite, envoi limité, relance même ID, révocation et changement de compte',async()=>{
 let uid='a',version=1,time=0,fail=true,serial=0;
 const sent=[],consents=[],auth={getCurrentUser:()=>({uid,emailVerified:true}),getSessionVersion:()=>version};
 const transport={setConsent:async(...a)=>{consents.push(a);return true;},send:async(...a)=>{sent.push(a.slice(0,3));return !fail;}};
 const d=createDiagnosticDelivery({auth,transport,makeId:()=>String(++serial).padStart(32,'0'),now:()=>time});
 assert.equal(d.add(row),false);await d.setEnabled(true);
 assert.equal(d.add(row),true);assert.equal(d.add(row),false);
 assert.equal(await d.flush(),false);assert.equal(d.snapshot().pending,1);
 assert.equal(await d.flush(),false);time=60000;fail=false;
 assert.equal(await d.flush(),true);assert.equal(d.snapshot().pending,0);
 assert.deepEqual(sent[0],sent[1]);assert.deepEqual(Object.keys(sent[0][2]),['id','event']);
 d.resolved();assert.equal(d.add(row),true);
 await d.setEnabled(false);assert.equal(d.snapshot().pending,0);assert.equal(d.add(row),false);
 await d.setEnabled(true);d.add(row);uid='b';version++;
 assert.equal(d.snapshot().pending,0);assert.equal(d.snapshot().enabled,false);
 assert.equal(await d.flush(),false);assert.equal(consents.length,3);
});
test('Firestore : horodatage serveur, chemin propriétaire, aucun texte brut, réponse perdue dédupliquée',async()=>{
 const docs=new Map(), requests=[], auth={getCurrentUser:()=>({uid:'userA',emailVerified:true}),getSessionVersion:()=>1,getIdToken:async()=> 'test'};
 let failNextCommit=false;
 const emit=(status,data)=>({ok:status===200,status,json:async()=>data});
 const t=createDiagnosticsTransport({projectId:'demo-frammanager',auth,fetchImpl:async(url,opt)=>{
  const path=url.split('/documents')[1];requests.push({path,body:opt.body});
  if(path!==':commit')return docs.has(path)?emit(200,docs.get(path)):emit(404,{});
  for(const w of JSON.parse(opt.body).writes){
   const key=w.update.name.split('/documents')[1];
   if(w.currentDocument?.exists===false&&docs.has(key))return emit(409,{});
   const fields={...w.update.fields};fields[w.updateTransforms[0].fieldPath]={timestampValue:'2026-12-21T12:00:00Z'};docs.set(key,{fields});
  }
  if(failNextCommit){failNextCommit=false;throw Error('lost');}
  return emit(200,{});
 }});
 await t.setConsent('userA',1,true);failNextCommit=true;
 const e={id:'a'.repeat(32),event:'sync-verification-failed',secret:'private'};
 assert.equal(await t.send('userA',1,e),true);
 assert.equal(await t.send('userA',1,e),true);
 assert.equal(requests.filter(x=>x.path===':commit').length,2);
 assert.ok(!JSON.stringify(requests).includes('private'));
 const path='/frammanagerSyncDiagnosticOwners/userA/syncDiagnosticEvents/'+e.id;
 assert.deepEqual(Object.keys(docs.get(path).fields),['event','surface','release','createdAt']);
 await assert.rejects(t.send('userB',1,e));
 await t.setConsent('userA',1,false);
 await assert.rejects(t.send('userA',1,{...e,id:'b'.repeat(32)}));
});
