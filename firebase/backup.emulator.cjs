'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createFirestoreBackup}=require('../mobile/features/cloudBackup/firestore.cjs');
const {createLocalProfile}=require('../mobile/features/access/local-profile.cjs');
const access=require('../mobile/features/access/model.cjs');
const projectId='demo-frammanager';
const A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
const envOk=process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099'&&process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8080'&&process.env.GCLOUD_PROJECT===projectId;
if(!envOk)throw Error('Cette recette refuse de fonctionner hors des émulateurs locaux.');
function auth(){return createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});}
function cloud(a){return createFirestoreBackup({projectId,auth:a,emulatorOrigin:F});}
async function codes(){
 const r=await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes');assert.equal(r.ok,true);
 return (await r.json()).oobCodes;
}
async function verify(email,password){
 const a=auth(),created=await a.signUp(email,password);assert.equal(created.emailVerified,false);
 await assert.rejects(cloud(a).status(),e=>e.code==='auth');
 const headers={Authorization:'Bearer '+await a.getIdToken()};
 const base=F+'/v1/projects/'+projectId+'/databases/(default)/documents';
 const unverified=await fetch(base+'/backupVaults/'+created.uid,{headers});
 assert.equal(unverified.status,403,'Firestore refuse directement le propriétaire non vérifié');

 await a.sendVerification();
 const code=(await codes()).find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.equal(typeof code,'string');
 const r=await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})
 });
 assert.equal(r.ok,true);
 assert.equal(await a.recheckVerification(),true);
 assert.equal(a.getCurrentUser().emailVerified,true);
 assert.equal(await cloud(a).status(),null,'Le jeton renouvelé permet la sauvegarde après vérification sans reconnexion');

 return a;
}
test('authentification, mot de passe oublié, règles inter-comptes, restauration et conflit sur Firebase local',async()=>{
 const email='receipt@example.invalid', password='Fictif-test-782!',a=await verify(email,password),other=await verify('autre@example.invalid',password);
 const before=await codes();
 const reset=await a.requestPasswordReset(email);
 assert.equal(reset,await a.requestPasswordReset('aucun-compte@example.invalid'));
 const resetCode=(await codes()).find(x=>!before.some(y=>y.oobCode===x.oobCode)&&x.email===email&&x.requestType==='PASSWORD_RESET')?.oobCode;
 assert.equal(typeof resetCode,'string');
 const newPassword='Nouveau-fictif-167!';
 const applied=await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=fake-only-emulator',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:resetCode,newPassword})
 });
 assert.equal(applied.ok,true);
 a.signOut();
 await assert.rejects(a.signIn(email,password),/incorrect/);
 await a.signIn(email,newPassword);
 let local=createLocalProfile(access.initialState(),'local-fake-receipt','Profil de recette');
 local=access.createCompany(local,{id:'org',name:'Entreprise fictive',registered:'Décembre 2026'});
 local=access.createFarm(local,'org',{id:'ferme',name:'Ferme fictive'});
 local=access.createBand(local,'org','ferme',{id:'bande',name:'Bande fictive',received:250,arrivalDate:'2026-12-01',type:'Chair'});
 const repo=cloud(a);
 const one=await repo.save(local,null);assert.equal(one.revision,1);
 assert.equal(await cloud(other).read(),null);
 const forbidden=await fetch(F+'/v1/projects/'+projectId+'/databases/(default)/documents/backupVaults/'+a.getCurrentUser().uid,{
  headers:{Authorization:'Bearer '+await other.getIdToken()}
 });
 assert.equal(forbidden.status,403);
 const documents=F+'/v1/projects/'+projectId+'/databases/(default)/documents';
 const ownerToken=await a.getIdToken();
 const headers={Authorization:'Bearer '+ownerToken};
 assert.equal((await fetch(documents+'/backupVaults/'+a.getCurrentUser().uid)).status,403,'Le public ne lit pas une sauvegarde privée');
 assert.equal((await fetch(documents+'/backupVaults',{headers})).status,403,'Un utilisateur ne peut pas énumérer les coffres');
 assert.equal((await fetch(documents+'/publicOrganisations/fictive',{headers})).status,403,'Les projections hors sauvegarde restent fermées');

 const phone2=auth();await phone2.signIn(email,newPassword);
 const r=await cloud(phone2).read();assert.equal(r.state.organisations[0].farms[0].bands[0].received,250);
 const writes=await Promise.allSettled([repo.save(local,1),cloud(phone2).save(local,1)]);
 assert.equal(writes.filter(x=>x.status==='fulfilled').length,1);
 assert.equal((await cloud(phone2).status()).revision,2);
});

test('réinitialisation autorisée par les règles existantes ; anciens fragments absents et second compte intact',async()=>{
 const p='Fictif-reset-782!',a=await verify('reset-owner@example.invalid',p),other=await verify('reset-other@example.invalid',p);
 const repo=cloud(a),otherRepo=cloud(other);
 let state=createLocalProfile(access.initialState(),'local-reset-owner','Recette reset');
 state=access.createCompany(state,{id:'fake',name:'Fictive à effacer'});
 state.organisations[0].note='ancienne donnée fictive'.repeat(18000);
 const first=await repo.save(state,null,a.getCurrentUser().uid);
 let independent=createLocalProfile(access.initialState(),'local-reset-other','Autre recette');
 independent=access.createCompany(independent,{id:'other',name:'Entreprise également fictive'});
 await otherRepo.save(independent,null,other.getCurrentUser().uid);
 const {createBackupSync}=require('../mobile/features/cloudBackup/sync.cjs');
 const {createLocalState}=require('../mobile/features/storage/local-state.cjs');
 let local={...state,cloudBackupMeta:{...first,localMutation:0}};
 const db=createLocalState({getItem:async()=>JSON.stringify(local),setItem:async(_,raw)=>{local=JSON.parse(raw);}});
 await db.load();const sync=createBackupSync({auth:a,backup:repo});
 const uid=a.getCurrentUser().uid;
 const params={getState:()=>local,commit:f=>db.commit(f),expectedUid:uid,confirmation:'EFFACER',operationId:'reset-firebase-test',newProfileId:'local-blank-test',expectedMutation:0};
 await sync.resetWorkspace(params);
 assert.equal(local.organisations.length,0);
 assert.equal((await repo.read()).state.organisations.length,0);
 assert.equal((await otherRepo.read()).state.organisations[0].id,'other');
 for(let i=1;i<12;i++){
  const resp=await fetch(F+'/v1/projects/'+projectId+'/databases/(default)/documents/backupVaults/'+uid+'/pieces/p'+String(i).padStart(2,'0'),{headers:{Authorization:'Bearer '+await a.getIdToken()}});
  assert.equal(resp.status,404);
 }
 const secondPhone=auth();await secondPhone.signIn('reset-owner@example.invalid',p);
 assert.deepEqual((await cloud(secondPhone).read()).state.organisations,[]);
 await assert.rejects(cloud(secondPhone).save(state,first.revision,uid),e=>e.code==='conflict');
});

test('connexion persistante : authentification Firebase locale, fermeture simulée, restauration privée et déconnexion',async()=>{
 const email='persisted-recette@example.invalid',password='Fictif-persistence-431!';
 await verify(email,password);
 let record=null;
 const secureStore={read:async()=>record,write:async value=>{record=value;},clear:async()=>{record=null;}};
 const create=()=>createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A,sessionStore:secureStore});
 const first=create();const user=await first.signIn(email,password);
 assert.equal(user.emailVerified,true);assert.equal(JSON.parse(record).uid,user.uid);
 assert.equal(Object.keys(JSON.parse(record)).sort().join(','),'projectId,refreshToken,uid,version');
 const state=createLocalProfile(access.initialState(),'local-restart-owner','Recette redémarrage');
 await cloud(first).save(state,null,user.uid);
 const restarted=create();
 assert.equal(restarted.getCurrentUser(),null);
 assert.equal((await restarted.restoreSession()).uid,user.uid);
 assert.equal((await cloud(restarted).status()).revision,1);
 assert.equal((await cloud(restarted).read()).state.localProfile.id,'local-restart-owner');
 await restarted.signOut();
 assert.equal(record,null);
 const afterLogout=create();
 assert.equal(await afterLogout.restoreSession(),null);
 await assert.rejects(cloud(afterLogout).status(),err=>err.code==='auth');
});
