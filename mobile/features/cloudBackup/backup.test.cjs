'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const model=require('./model.cjs'),{createFirestoreBackup}=require('./firestore.cjs');
const {createLocalState}=require('../storage/local-state.cjs');
const {initialState,createCompany,createFarm,createBand}=require('../access/model.cjs');
const {createLocalProfile}=require('../access/local-profile.cjs');
function fixture(){
 let s=createLocalProfile(initialState(),'local-fram-test','QA');
 s=createCompany(s,{id:'org',name:'Société de test',registered:'Décembre 2026'});
 s=createFarm(s,'org',{id:'farm',name:'Ferme de test'});
 s=createBand(s,'org','farm',{id:'band',name:'Bande test',arrivalDate:'2026-12-01',received:250,type:'Chair'});
 return s;
}
function testApi(){
 const docs=new Map();let seq=0, network=true, badUid=false;
 const fetchImpl=async(url,opt)=>{
  if(!network)throw new Error('offline');
  const path=url.split('/documents')[1];
  const send=(body,status=200)=>({ok:status===200,status,json:async()=>body});
  if(path!==':commit'){
   const v=docs.get(path);return send(v,v?200:404);
  }
  const {writes}=JSON.parse(opt.body);
  for(const w of writes){
   const k=w.update?.name.split('/documents')[1],old=docs.get(k),expect=w.currentDocument;
   if(expect&&(expect.exists===false?!!old:old?.updateTime!==expect.updateTime))return send({},412);
  }
  for(const w of writes){
   if(w.delete)docs.delete(w.delete.split('/documents')[1]);else
    docs.set(w.update.name.split('/documents')[1],{fields:w.update.fields,updateTime:String(++seq)});
  }
  return send({});
 };
 const account={getCurrentUser:()=>({uid:'userA',emailVerified:!badUid}),getIdToken:async()=> 'fake'};
 const service=createFirestoreBackup({projectId:'demo-frammanager',auth:account,fetchImpl});
 return {service,docs,offline:()=>network=false,unverified:()=>badUid=true};
}
test('un autre téléphone retrouve entreprises et bande; la réouverture conserve le profil',async()=>{
 const origin=fixture(), restored=testApi();
 const last=await restored.service.save(origin,null);assert.equal(last.revision,1);
 const remote=await restored.service.read();let written;
 const db=createLocalState({getItem:async()=>null,setItem:async(_,p)=>{written=p;}});
 await db.load();await db.commit(s=>model.restoreOnEmpty(s,remote.state,remote.meta));
 const fresh=createLocalState({getItem:async()=>written});
 const s=await fresh.load();
 assert.equal(s.organisations[0].farms[0].bands[0].received,250);
 assert.equal(s.session,origin.session);assert.equal(model.backupMeta(s,'userA'),1);
});
test('conflit, réseau coupé ou compte non vérifié ne remplace pas la sauvegarde',async()=>{
 const origin=fixture(),t=testApi();
 await t.service.save(origin,null);
 await assert.rejects(t.service.save(origin,null),e=>e.code==='conflict');
 const results=await Promise.allSettled([t.service.save(origin,1),t.service.save(origin,1)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await t.service.status()).revision,2);
 assert.throws(()=>model.restoreOnEmpty(origin,origin,{revision:2}),/contient déjà/);
 t.unverified();await assert.rejects(t.service.read(),e=>e.code==='auth');
 const other=testApi();other.offline();await assert.rejects(other.service.save(origin,null),e=>e.code==='offline');assert.equal(other.docs.size,0);
});
test('taille limitée, Unicode conserve les accents et emoji ; photos et secrets ne partent pas',()=>{
 const s=fixture(),o=s.organisations[0];
 o.photo='file:///private/a.png';o.internal={idToken:'token-test',note:'é🚀'.repeat(160000)};
 const a=model.pack(s);assert(a.parts.length>1);
 const data=model.unpack({format:1,count:a.parts.length},a.parts);
 assert.equal(data.organisations[0].internal.note,o.internal.note);
 assert.equal(data.organisations[0].internal.idToken,undefined);
 assert.equal(data.organisations[0].photo,null);assert(a.localFiles>0);
 o.internal.note='a'.repeat(1300000);
 assert.throws(()=>model.pack(s),/trop volumineuse/);
});
test('pièce obsolète rend la copie inutilisable sans écriture locale',async()=>{
 const t=testApi();
 await t.service.save(fixture(),null);
 t.docs.get('/backupVaults/userA/pieces/p00').fields.revision.integerValue='99';
 await assert.rejects(t.service.read(),e=>e.code==='conflict');
});
test('envoi automatique sur opt-in uniquement, copie manuelle puis changement enregistré',async()=>{
 const {createBackupSync}=require('./sync.cjs');
 const auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 const {service,docs}=testApi();let local=fixture();
 const sync=createBackupSync({auth,backup:service});
 const io={getState:()=>local,commit:async f=>{local=f(local);},expectedUid:'userA'};
 assert.equal(await sync.flush({...io,automatic:true}),null);assert.equal(docs.size,0);
 await sync.flush(io);assert.equal(local.cloudBackupMeta.localMutation,0);
 local={...local,backupMutation:1,cloudBackupPreference:{uid:'userA',enabled:true}};
 assert.equal((await sync.flush({...io,automatic:true})).revision,2);
 assert.equal(await sync.flush({...io,automatic:true}),null);
 assert.equal(local.cloudBackupMeta.localMutation,1);
});
test('une confirmation privée mise en attente ne suit jamais un changement de compte',async()=>{
 const {createBackupSync}=require('./sync.cjs');
 let local=fixture(), uid='userA', release, entered;
 const auth={getCurrentUser:()=>({uid,emailVerified:true})};
 const writes=[];
 const started=new Promise(resolve=>{entered=resolve;});
 const blocked=new Promise(resolve=>{release=resolve;});
 const sync=createBackupSync({auth,backup:{save:async(_state,_revision,expectedUid)=>{
  writes.push(expectedUid);entered();await blocked;
  return {uid:expectedUid,revision:1};
 }}});
 const params={getState:()=>local,commit:async f=>{local=f(local);},expectedUid:'userA'};
 const first=assert.rejects(sync.flush(params),/compte a changé/);
 await started;
 const queued=assert.rejects(sync.flush(params),/compte a changé/);
 uid='userB';release();
 await Promise.all([first,queued]);
 assert.deepEqual(writes,['userA']);
 assert.equal(local.cloudBackupMeta,undefined);
});
test('le dépôt refuse un destinataire inattendu avant toute requête Firestore',async()=>{
 const t=testApi();
 await assert.rejects(t.service.save(fixture(),null,'userB'),e=>e.code==='auth');
 assert.equal(t.docs.size,0);
});
