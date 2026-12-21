const test=require('node:test'),assert=require('node:assert/strict');
const {syncStatus}=require('./settings-sync.cjs');
const now=Date.parse('2026-12-21T12:00:00Z'), user={uid:'firebase-1',emailVerified:true};
const receipt={savedAt:'2026-12-21T11:00:00Z',uid:user.uid,revision:2,localMutation:9};
const state={session:'local',localProfile:{id:'local'},backupMutation:9,cloudBackupMeta:receipt};
test('vert seulement pour le reçu récent, bon compte et aucune écriture locale en attente',()=>{
 assert.equal(syncStatus(state,user,true,now).synced,true);
 for(const bad of [
  {...state,backupMutation:10},{...state,session:null},{...state,cloudBackupMeta:null},
  {...state,cloudBackupMeta:{...receipt,uid:'other'}},
  {...state,cloudBackupMeta:{...receipt,savedAt:'2026-12-20T11:59:59Z'}},
  {...state,cloudBackupMeta:{...receipt,savedAt:'2026-12-22T00:00:00Z'}},
 ])assert.equal(syncStatus(bad,user,true,now).synced,false);
 assert.equal(syncStatus(state,null,true,now).synced,false);
 assert.equal(syncStatus(state,{...user,emailVerified:false},true,now).synced,false);
 assert.equal(syncStatus(state,user,false,now).synced,false);
});
