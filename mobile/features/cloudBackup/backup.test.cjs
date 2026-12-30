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
 const docs=new Map();let seq=0, network=true, badUid=false, acknowledgement="normal";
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
  if(acknowledgement==='fake')return send({});
  for(const w of writes){
   if(w.delete)docs.delete(w.delete.split('/documents')[1]);else
    docs.set(w.update.name.split('/documents')[1],{fields:w.update.fields,updateTime:String(++seq)});
  }
  if(acknowledgement==='lost')throw Error('response lost');
  if(acknowledgement==='lost-offline'){network=false;throw Error('response lost');}
  if(acknowledgement==='corrupt')docs.get('/backupVaults/userA/pieces/p00').fields.body.stringValue='{}';
  return send({});
 };
 const account={getCurrentUser:()=>({uid:'userA',emailVerified:!badUid}),getIdToken:async()=> 'fake'};
 const service=createFirestoreBackup({projectId:'demo-frammanager',auth:account,fetchImpl});
 return {service,docs,offline:()=>network=false,online:()=>network=true,ack:v=>acknowledgement=v,unverified:()=>badUid=true};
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

test('une réponse de commit seule ne constitue pas une sauvegarde vérifiée',async()=>{
 for(const mode of ['fake','corrupt']){
  const t=testApi();t.ack(mode);
  await assert.rejects(t.service.save(fixture(),null,'userA'),e=>e.code==='unconfirmed');
 }
});
test('réponse de commit perdue : lecture exacte confirme, jamais le code HTTP seul',async()=>{
 const t=testApi();t.ack('lost');
 const receipt=await t.service.save(fixture(),null,'userA');
 assert.equal(receipt.revision,1);assert.ok(receipt.verifiedAt);
});
test('réponse perdue et réseau coupé : pas de reçu vert, contrôle manuel réassocie copie identique',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),events=[];
 const auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 let state=fixture();const sync=createBackupSync({auth,backup:t.service,onDiagnostic:x=>events.push(x)});
 const io={getState:()=>state,commit:async f=>{state=f(state);},expectedUid:'userA'};
 t.ack('lost-offline');await assert.rejects(sync.flush(io),e=>e.code==='unconfirmed');
 assert.equal(state.cloudBackupMeta,undefined);
 assert.deepEqual(events,[{event:'sync-verification-failed',surface:'mobile',release:'unknown'}]);
 t.online();const verified=await sync.verify({...io,reconcile:true});
 assert.equal(verified.matched,true);assert.equal(state.cloudBackupMeta.revision,1);
 const stateBefore=state;
 state={...state,organisations:[{...state.organisations[0],name:'autre'}],backupMutation:1};
 assert.equal((await sync.verify({...io,reconcile:true})).matched,false);
 assert.equal(state.cloudBackupMeta,stateBefore.cloudBackupMeta);
});
test('absence de réseau ordinaire avant envoi n’est pas rapportée comme incident',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),events=[];
 const auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 const sync=createBackupSync({auth,backup:t.service,onDiagnostic:x=>events.push(x)});
 t.offline();
 await assert.rejects(sync.flush({getState:fixture,commit:async()=>{},expectedUid:'userA'}),e=>e.code==='offline');
 assert.deepEqual(events,[]);
});
test('diagnostics techniques de session : aucun texte brut, répétition passive et changement de compte',()=>{
 const {createLocalSyncDiagnostics}=require('./local-diagnostics.cjs');
 let identity='A:1';const d=createLocalSyncDiagnostics({getIdentity:()=>identity});
 const event={event:'sync-verification-failed',surface:'mobile',release:'unknown',body:'secret'};
 assert.equal(d.add(event),true);assert.equal(d.add(event),false);
 assert.deepEqual(d.snapshot(),[{event:'sync-verification-failed',surface:'mobile',release:'unknown'}]);
 identity='A:2';assert.equal(d.snapshot().length,0);
 identity=null;assert.equal(d.add(event),false);
});

test('réinitialisation : efface les données métier de l’appareil et tous les fragments Firebase, conserve le compte',async()=>{
 const {createBackupSync}=require('./sync.cjs'), t=testApi(),auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 const origin=fixture();origin.organisations[0].note='FICTIF'.repeat(50000);origin.feedStores=[{id:'fictif'}];
 origin.organisations[0].farms[0].trashedBands=[{band:{name:'ancienne bande test'}}];
 const first=await t.service.save(origin,null,'userA');assert(t.docs.size>2);
 let local={...origin,backupMutation:5,cloudBackupMeta:{...first,localMutation:5},cloudBackupPreference:{uid:'userA',enabled:true}};
 const db=createLocalState({getItem:async()=>JSON.stringify(local),setItem:async(_,raw)=>{local=JSON.parse(raw);}});await db.load();
 const sync=createBackupSync({auth,backup:t.service});
 const io={getState:()=>local,commit:f=>db.commit(f),expectedUid:'userA',expectedMutation:5,confirmation:'EFFACER',operationId:'test-reset-1',newProfileId:'local-reset-test'};
 await sync.resetWorkspace(io);
 assert.deepEqual(local.organisations,[]);assert.deepEqual(local.requests,[]);assert.equal(local.feedStores,undefined);
 assert.equal(local.localProfile.name,origin.localProfile.name);assert.equal(local.cloudBackupPreference.enabled,false);
 assert.equal(local.cloudResetPending,undefined);assert.equal(local.cloudBackupMeta.localMutation,local.backupMutation);
 assert.equal(t.docs.size,2);assert.deepEqual((await t.service.read()).state.organisations,[]);
 assert.deepEqual((await t.service.read()).state.requests,[]);
 assert.equal((await t.service.verify(local,'userA')).matched,true);
 await assert.rejects(t.service.save(origin,1,'userA'),e=>e.code==='conflict');
 const next=createCompany(local,{id:'real',name:'Vraie entreprise'});
 await db.commit(()=>next);
 await sync.flush({getState:()=>local,commit:f=>db.commit(f),expectedUid:'userA'});
 assert.equal((await t.service.read()).state.organisations[0].name,'Vraie entreprise');
});
test('annulation, mauvais compte, réseau coupé : aucun effacement local; retry sécurisé',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),origin=fixture();let uid='userA',local=origin;
 const auth={getCurrentUser:()=>({uid,emailVerified:true})};
 const cloud=await t.service.save(origin,null,'userA');
 local={...origin,cloudBackupMeta:{...cloud,localMutation:0},cloudBackupPreference:{uid:'userA',enabled:true}};
 const db=createLocalState({getItem:async()=>JSON.stringify(local),setItem:async(_,raw)=>{local=JSON.parse(raw);}});await db.load();
 const sync=createBackupSync({auth,backup:t.service});
 const io={getState:()=>local,commit:f=>db.commit(f),expectedUid:'userA',expectedMutation:0,confirmation:'EFFACER',operationId:'test-reset-2',newProfileId:'local-reset-test'};
 await assert.rejects(sync.resetWorkspace({...io,confirmation:'NON'}),/EFFACER/);assert(!local.cloudResetPending);
 uid='userB';await assert.rejects(sync.resetWorkspace(io),/compte Firebase/);uid='userA';assert(!local.cloudResetPending);
 t.offline();await assert.rejects(sync.resetWorkspace(io));assert(local.organisations.length===1);
 assert(local.cloudResetPending);assert.equal(local.cloudBackupPreference.enabled,false);
 assert.equal(await sync.flush({...io,automatic:true}),null);
 await assert.rejects(sync.flush(io),/Réinitialisation interrompue/);
 t.online();assert.equal((await t.service.read()).state.organisations.length,1);
 await sync.resetWorkspace({...io,operationId:'test-reset-3'});
 assert.deepEqual(local.organisations,[]);assert.equal(local.cloudResetPending,undefined);
});
test('un reçu distant incertain ne vide pas le téléphone',async()=>{
 const {createBackupSync}=require('./sync.cjs'), t=testApi(), origin=fixture();
 await t.service.save(origin,null,'userA');t.ack('fake');let local=origin;
 const db=createLocalState({getItem:async()=>JSON.stringify(local),setItem:async(_,raw)=>{local=JSON.parse(raw);}});await db.load();
 const sync=createBackupSync({auth:{getCurrentUser:()=>({uid:'userA',emailVerified:true})},backup:t.service});
 await assert.rejects(sync.resetWorkspace({getState:()=>local,commit:f=>db.commit(f),expectedUid:'userA',expectedMutation:0,confirmation:'EFFACER',operationId:'test-reset-4',newProfileId:'local-reset-test'}),e=>e.code==='unconfirmed');
 assert(local.organisations.length);assert(local.cloudResetPending);assert.equal((await t.service.read()).state.organisations.length,1);
});
test('conflit : affiche les rapports et ventes par date, archive intégrale avant remplacement, annulation et reprise',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 const origin=fixture(),remote=structuredClone(origin);
 remote.organisations[0].farms[0].bands[0].salesRecords={'2026-12-23':{quantity:12,date:'2026-12-23'}};
 const receipt=await t.service.save(remote,null,'userA');
 let local=structuredClone(origin);
 local.organisations[0].farms[0].bands[0].reports={'2026-12-25':{deaths:2,date:'2026-12-25'}};
 local.backupMutation=3;
 const sync=createBackupSync({auth,backup:t.service});
 const io={getState:()=>local,commit:async f=>{local=f(local);},expectedUid:'userA'};
 await assert.rejects(sync.flush(io),e=>e.code==='conflict');
 const inspection=await sync.inspect(io);
 assert.equal(inspection.knownRevision,false);
 assert(inspection.rows.some(r=>r.kind==='local'&&r.label.includes('rapport du 2026-12-25')));
 assert(inspection.rows.some(r=>r.kind==='online'&&r.label.includes('vente du 2026-12-23')));
 const result=await sync.replaceAfterArchive({...io,inspection,saveArchive:async()=>false});
 assert.equal(result,null);assert.equal((await t.service.status()).revision,receipt.revision);
 let archive;
 const updated=await sync.replaceAfterArchive({...io,inspection,saveArchive:async file=>{archive=JSON.parse(file.content);return true;}});
 assert.equal(updated.revision,2);assert.equal(archive.revision,1);
 assert.equal(archive.data.organisations[0].farms[0].bands[0].salesRecords['2026-12-23'].quantity,12);
 assert.equal((await t.service.verify(local,'userA')).matched,true);
 assert.equal(local.cloudBackupMeta.localMutation,3);
 assert.equal(local.organisations[0].farms[0].bands[0].reports['2026-12-25'].deaths,2);
});
test('conflit périmé ou archive échouée : aucun remplacement, aucune adoption sans preuve',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),origin=fixture();
 const auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 let local=structuredClone(origin);local.organisations[0].name='Local récent';
 await t.service.save(origin,null,'userA');
 const sync=createBackupSync({auth,backup:t.service}),io={getState:()=>local,commit:async f=>{local=f(local);},expectedUid:'userA'};
 let inspection=await sync.inspect(io);
 await assert.rejects(sync.replaceAfterArchive({...io,inspection,saveArchive:async()=>{throw Error('Archive non vérifiée');}}),/Archive non vérifiée/);
 assert.equal((await t.service.status()).revision,1);
 await t.service.save(origin,1,'userA');
 await assert.rejects(sync.replaceAfterArchive({...io,inspection,saveArchive:async()=>true}),/copie Firebase a changé/);
 inspection=await sync.inspect(io);
 await assert.rejects(sync.replaceAfterArchive({...io,inspection,saveArchive:async()=>{local={...local,backupMutation:1};return true;}}),/données ou le compte ont changé/);
 assert.equal((await t.service.status()).revision,2);
});
test('écriture précédente sans reçu : même copie reconnue, aucune nouvelle écriture et ordre des clés toléré',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),origin=fixture(),auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 await t.service.save(origin,null,'userA');
 let local={...origin,organisations:origin.organisations.map(o=>Object.fromEntries(Object.entries(o).reverse()))};
 const sync=createBackupSync({auth,backup:t.service}),io={getState:()=>local,commit:async f=>{local=f(local);},expectedUid:'userA'};
 assert.equal((await sync.flush(io)).revision,1);
 assert.equal(local.cloudBackupMeta.revision,1);
 assert.equal((await t.service.verify(local,'userA')).matched,true);
});
test('archive précédente récupérable seulement sur un appareil vide du même compte, sans reçu Firebase',()=>{
 const {archive,readArchive,recoverArchive}=require('./conflict.cjs'),origin=fixture();
 const raw=archive({state:origin,meta:{uid:'userA',revision:3,savedAt:'2026-12-25T12:00:00.000Z'}}).content;
 assert.equal(readArchive(raw,'userA').revision,3);
 assert.equal(recoverArchive(initialState(),raw,'userA').organisations[0].name,'Société de test');
 assert.equal(recoverArchive(initialState(),raw,'userA').cloudBackupMeta,undefined);
 assert.throws(()=>recoverArchive(origin,raw,'userA'),/contient déjà/);
 assert.throws(()=>readArchive(raw,'userB'),/autre compte/);
 assert.throws(()=>readArchive(raw.replace('Société de test','société altérée'),'userA'),/invalide/);
});
test('copie distante absente après suppression : recrée uniquement si elle reste absente',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),origin=fixture(),auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 const previous=await t.service.save(origin,null,'userA');t.docs.clear();
 let local={...origin,cloudBackupMeta:{...previous,localMutation:0},backupMutation:1};
 const sync=createBackupSync({auth,backup:t.service}),io={getState:()=>local,commit:async f=>{local=f(local);},expectedUid:'userA'};
 assert.equal((await sync.flush(io)).revision,1);
 assert.equal((await t.service.verify(local,'userA')).matched,true);
});
test('réinitialisation retire uniquement les fiches publiées sous le compte courant',async()=>{
 const {createBackupSync}=require('./sync.cjs'),t=testApi(),auth={getCurrentUser:()=>({uid:'userA',emailVerified:true})};
 let origin=fixture();origin.organisations[0].published=true;origin.organisations[0].directoryOnlineUid='userA';
 origin=createCompany(origin,{id:'private-fake',name:'Entreprise privée'});
 const receipt=await t.service.save(origin,null,'userA');let local={...origin,cloudBackupMeta:{...receipt,localMutation:0}};
 const db=createLocalState({getItem:async()=>JSON.stringify(local),setItem:async(_,raw)=>{local=JSON.parse(raw);}});await db.load();
 const cleared=[];let fail=true;
 const publicDirectory={remove:async(id,uid)=>{cleared.push([id,uid]);if(fail)throw Error('Annuaire inaccessible');return true;}};
 const sync=createBackupSync({auth,backup:t.service,publicDirectory});
 const io={getState:()=>local,commit:f=>db.commit(f),expectedUid:'userA',expectedMutation:0,confirmation:'EFFACER',operationId:'test-reset-public',newProfileId:'local-reset-test'};
 await assert.rejects(sync.resetWorkspace(io),/Annuaire inaccessible/);
 assert.equal(local.organisations.length,2);assert.equal((await t.service.read()).state.organisations.length,2);
 fail=false;await sync.resetWorkspace({...io,operationId:'test-reset-public-retry'});
 assert.deepEqual(local.organisations,[]);
 assert.deepEqual(cleared,[['org','userA'],['org','userA']]);
});
