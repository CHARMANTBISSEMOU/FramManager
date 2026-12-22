const test=require('node:test'),assert=require('node:assert/strict');
const {syncStatus}=require('./settings-sync.cjs');
const now=Date.parse('2026-12-21T12:00:00Z'),user={uid:'firebase-1',emailVerified:true};
const receipt={savedAt:'2026-12-21T11:00:00Z',uid:user.uid,revision:2,localMutation:9};
const state={session:'local',localProfile:{id:'local'},backupMutation:9,cloudBackupMeta:receipt};
const proof={matched:true,meta:{...receipt,verifiedAt:'2026-12-21T11:59:00Z'},localMutation:9};
test('vert seulement avec preuve distante récente, bon compte et aucune écriture locale en attente',()=>{
 assert.equal(syncStatus(state,user,true,now,proof).synced,true);
 assert.equal(syncStatus(state,user,true,now).synced,false);
 for(const bad of [{...state,backupMutation:10},{...state,session:null}])assert.equal(syncStatus(bad,user,true,now,proof).synced,false);
 for(const bad of [{pending:true},{error:true},{matched:false,reason:'different'},
   {...proof,meta:{...proof.meta,uid:'other'}},
   {...proof,meta:{...proof.meta,verifiedAt:'2026-12-21T11:54:59Z'}},
   {...proof,meta:{...proof.meta,verifiedAt:'2026-12-22T00:00:00Z'}}])assert.equal(syncStatus(state,user,true,now,bad).synced,false);
 assert.equal(syncStatus(state,null,true,now,proof).synced,false);
 assert.equal(syncStatus(state,{...user,emailVerified:false},true,now,proof).synced,false);
 assert.equal(syncStatus(state,user,false,now,proof).synced,false);
});
