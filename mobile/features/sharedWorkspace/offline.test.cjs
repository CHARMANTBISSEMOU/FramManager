'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createOfflineWorkspace}=require('./offline.cjs');
const scope={orgId:'org',farmId:'farm',bandId:'band'},day='2026-12-31';
const payload=n=>({lines:[{id:'sale-line-1',label:'',quantity:String(n),unitPrice:'3500',discount:'0'}]});
const grant={role:'Employée',rights:['band.sales','band.sales.write','band.reports','band.reports.write','band.expenses','band.expenses.write','farm.inventory.view'],farms:{farm:{name:'Ferme',bands:{band:{name:'Bande',arrivalDate:'2026-12-01'}}}}};
function fixture(){
 const data=new Map(),writes=[],proposals=[];let online=true,uid='alice',member=true,status='active',cloud=null,delivery=true;
 const storage={getItem:async k=>data.get(k)??null,setItem:async(k,v)=>data.set(k,v),removeItem:async k=>data.delete(k),getAllKeys:async()=>[...data.keys()]};
 const auth={getOfflineUid:()=>uid,getCurrentUser:()=>online&&uid?{uid,emailVerified:true}:null};
 const network=()=>{if(!online||!delivery)throw Error('réseau coupé');};
 const row=()=>({id:'org~alice',orgId:'org',requesterUid:'alice',companyName:'Ferme société',status:member?'accepted':'revoked',grant:member?grant:null});
 const join={listMine:async()=>{network();return {items:uid==='alice'?[row()]:[],next:null};},mine:async()=>{network();return uid==='alice'?row():null;}};
 const records={getBandStatus:async()=>{network();return status;},get:async()=>{network();return cloud;},list:async()=>{network();return {items:cloud?[cloud]:[],invalid:[],next:null};},save:async(s,k,d,p,id,base,u)=>{
  network();if(writes.includes(id))return cloud;
  writes.push(id);
  const r={kind:k,date:d,payload:p,mutationId:id,writerUid:u,revision:(cloud?.revision??0)+1};
  if(cloud){const proposal={id,status:'pending',payload:p,observedRevision:cloud.revision};proposals.push(proposal);return {...cloud,reviewPending:true,proposal};}
  cloud=r;return r;
 },getCatalog:async()=>[],getFarmStock:async()=>({vet:{enabled:true,items:[]}})};
 const make=()=>createOfflineWorkspace({storage,auth,join,records});
 return {make,storage,writes,proposals,get cloud(){return cloud;},cut:()=>{online=false;},join:()=>{online=true;},badNetwork:()=>delivery=false,restoreNetwork:()=>delivery=true,revoke:()=>{member=false;},archive:()=>status='archived',as:v=>uid=v};
}
test('adhésion et saisie survivent à froid hors ligne, envoi automatique plus tard, pas de doublon',async()=>{
 const f=fixture();let a=f.make();await a.refreshMemberships('alice');await a.records.getBandStatus(scope,'alice');f.cut();a=f.make();
 assert.equal((await a.refreshMemberships('alice')).rows[0].companyName,'Ferme société');
 assert.equal((await a.mine('org','alice')).status,'accepted');
 assert.equal(await a.records.getBandStatus(scope,'alice'),'active');
 assert.equal(await a.records.get(scope,'sale',day,'alice'),null);
 const first=await a.records.save(scope,'sale',day,payload(5),'offline-001',null,'alice',{reviewExisting:true});assert.equal(first.localPending,true);
 await a.records.save(scope,'sale',day,payload(5),'offline-002',null,'alice',{reviewExisting:true});
 assert.equal((await a.pending('alice')).length,1);
 await a.records.save(scope,'sale',day,payload(6),'offline-003',null,'alice',{reviewExisting:true});
 a=f.make();assert.equal((await a.records.get(scope,'sale',day,'alice')).payload.lines[0].quantity,'6');
 assert.equal((await a.records.list(scope,'sale',null,'alice')).items.length,1);
 f.join();await a.flush('alice');assert.deepEqual(f.writes,['offline-001','offline-003']);assert.equal(f.cloud.payload.lines[0].quantity,'5');assert.equal(f.proposals[0].payload.lines[0].quantity,'6');assert.equal((await a.pending('alice')).length,0);await a.flush('alice');assert.equal(f.writes.length,2);
});
test('droits retirés ou compte changé : refus en ligne, aucune fuite, saisie préservée',async()=>{
 const f=fixture(),a=f.make();await a.refreshMemberships('alice');await a.records.getBandStatus(scope,'alice');f.cut();await a.records.save(scope,'sale',day,payload(5),'offline-004',null,'alice',{});f.as('bob');
 assert.deepEqual(await a.membershipRows('bob'),[]);await assert.rejects(a.records.get(scope,'sale',day,'bob'));await assert.rejects(a.pending('alice'));
 f.as('alice');f.revoke();f.join();await a.refreshMemberships('alice');await a.flush('alice');assert.equal(f.writes.length,0);assert.equal((await a.pending('alice'))[0].blocked.includes('Droits'),true);await assert.rejects(a.records.get(scope,'sale',day,'alice'));
});
test('bande archivée pendant la coupure : ne transmet pas et conserve la déclaration',async()=>{
 const f=fixture(),a=f.make();await a.refreshMemberships('alice');await a.records.getBandStatus(scope,'alice');f.cut();await a.records.save(scope,'sale',day,payload(5),'offline-005',null,'alice',{});f.archive();f.join();await a.flush('alice');assert.equal(f.writes.length,0);assert.match((await a.pending('alice'))[0].blocked,/Bande fermée/);
});
test('perte réseau avec compte authentifié : garde cache et données de l’utilisateur',async()=>{
 const f=fixture(),a=f.make();await a.refreshMemberships('alice');await a.records.getBandStatus(scope,'alice');f.badNetwork();
 assert.equal((await a.refreshMemberships('alice')).rows.length,1);assert.equal(await a.records.getBandStatus(scope,'alice'),'active');
 const r=await a.records.save(scope,'sale',day,payload(2),'offline-006',null,'alice',{});assert(r.localPending);f.restoreNetwork();await a.flush('alice');assert.equal(f.writes.length,1);
});
test('rapport avec photo locale rend la main avant synchronisation, file vérifiée à froid et livraison unique',async()=>{
 const f=fixture();let a=f.make();await a.refreshMemberships('alice');await a.records.getBandStatus(scope,'alice');
 const photoPayload={products:[{id:'local-vet-row',photoId:'photo-deferred-1',photoPending:'member-alice.jpg'}]};
 const saved=await a.records.save(scope,'report',day,photoPayload,'offline-photo-1',null,'alice',{});
 assert(saved.localPending);assert.equal(f.writes.length,0);assert.equal((await a.pending('alice')).length,1);
 f.cut();a=f.make();const restored=await a.records.get(scope,'report',day,'alice');assert.equal(restored.payload.products[0].photoPending,'member-alice.jpg');
 f.join();await a.flush('alice');assert.deepEqual(f.writes,['offline-photo-1']);assert.equal((await a.pending('alice')).length,0);
 await a.flush('alice');assert.equal(f.writes.length,1);
});
