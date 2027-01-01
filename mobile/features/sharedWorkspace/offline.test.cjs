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

function historyFixture({size=45,bands=['band','band2']}={}){
 let time=1000000,online=true,limited=false,closed=false,revision=1;const data=new Map(),requests=[],writes=[];
 const rowsByBand=new Map(bands.map(b=>[b,Array.from({length:size},(_,i)=>({kind:'report',date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),revision:1,mutationId:'history-'+i,writerUid:'owner',payload:{deaths:0,consumed:0,sacks:1,products:[],observations:'',ration:'',heating:null,fuel:null}}))]));
 const auth={getOfflineUid:()=> 'alice',getCurrentUser:()=>online?{uid:'alice',emailVerified:true}:null};
 const row={orgId:'org',requesterUid:'alice',status:'accepted',updatedAt:'2026-12-31T00:00:00Z',grant:{role:'Employée',rights:['band.reports','band.reports.write'],farms:{farm:{name:'Ferme',bands:Object.fromEntries(bands.map(b=>[b,{name:b,arrivalDate:'2025-01-01'}]))}}}};
 const network=()=>{if(!online)throw Error('Réseau coupé');};
 const join={listMine:async()=>{network();return {items:[row],next:null};},mine:async()=>{network();return row;}};
 const storage={getItem:async k=>data.get(k)??null,setItem:async(k,v)=>data.set(k,v),removeItem:async k=>data.delete(k)};
 const records={getBandStatus:async()=>{network();return closed?'archived':'active';},getCatalog:async()=>[],list:async(s,k,after)=>{
  network();const all=rowsByBand.get(s.bandId).filter(x=>!after||x.date>after),items=all.slice(0,30);
  requests.push({band:s.bandId,after,documents:limited?0:items.length,limited});if(limited)throw Object.assign(Error('Quota'),{status:429});
  return {items,invalid:[],next:items.length===30?items.at(-1).date:null};
 },get:async(s,k,d)=>{network();return rowsByBand.get(s.bandId).find(r=>r.date===d)??null;},save:async(s,k,d,p,id,base,u)=>{network();if(limited)throw Object.assign(Error('Quota'),{status:429});writes.push(id);return {kind:k,date:d,payload:p,mutationId:id,writerUid:u,revision:++revision};}};
 const make=()=>createOfflineWorkspace({storage,auth,join,records,now:()=>time});
 const first=rowsByBand.get(bands[0])[0];
 return {make,requests,writes,row,advance:minutes=>time+=minutes*60000,cut:()=>online=false,reconnect:()=>online=true,limit:b=>limited=b,close:()=>closed=true,editOld:()=>{first.revision=++revision;first.payload={...first.payload,deaths:2};},old:()=>first.date,firstBand:{...scope,bandId:bands[0]}};
}

test('history warm-up: five independent phones, 90 documents each, four hours synthetic idle',async()=>{
 let documents=0,queries=0;
 for(let phone=0;phone<5;phone++){
  const f=historyFixture();let w=f.make();await w.refreshMemberships('alice');
  for(let i=0;i<120;i++){
   await w.prime('alice',[f.row]);f.advance(2);
   if(i===1){w=f.make();await w.refreshMemberships('alice');}
  }
  documents+=f.requests.reduce((n,r)=>n+r.documents,0);queries+=f.requests.length;
 }
 assert.equal(documents,6750);assert.equal(queries,300);
 console.log('HISTORY_SYNTHETIC_READS',{legacyDocuments:54000,documents,queries,reduction:87.5});
});

test('history warm-up keeps direct online reads current, refreshes old edits after reconnect, survives cold restart',async()=>{
 const f=historyFixture(),s=f.firstBand;let w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,4);
 f.advance(2);w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,4);
 f.editOld();assert.equal((await w.records.get(s,'report',f.old(),'alice')).payload.deaths,2);
 f.cut();await w.refreshMemberships('alice');assert.equal((await w.records.get(s,'report',f.old(),'alice')).payload.deaths,2);
 f.reconnect();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,8);
 f.cut();await w.refreshMemberships('alice');assert.equal((await w.records.list(s,'report',null,'alice')).items[0].payload.deaths,2);
});

test('history 429 stops background queries without deleting outbox; retry respects permission check',async()=>{
 const f=historyFixture(),s=f.firstBand;let w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);f.advance(16);
 f.limit(true);await w.prime('alice',[f.row]);assert.equal(f.requests.length,5);
 const draft={deaths:0,consumed:0,sacks:2,products:[],observations:'',ration:'',heating:null,fuel:null};
 const saved=await w.records.save(s,'report','2025-03-01',draft,'offline-429-001',null,'alice',{});
 assert(saved.localPending);assert.equal((await w.pending('alice')).length,1);
 f.advance(2);w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,5);
 f.limit(false);await w.flush('alice');assert.equal(f.writes.length,1);await w.flush('alice');assert.equal(f.writes.length,1);
 f.advance(4);await w.prime('alice',[f.row]);assert.equal(f.requests.length,9);
 f.cut();await w.refreshMemberships('alice');await w.records.save(s,'report','2025-03-02',draft,'offline-429-002',null,'alice',{});f.close();f.reconnect();
 await w.refreshMemberships('alice');await w.flush('alice');assert.equal(f.writes.length,1);assert.match((await w.pending('alice'))[0].blocked,/Bande fermée/);
});

test('new grant triggers preparation without waiting for a full history interval',async()=>{
 const f=historyFixture(),w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,4);
 f.row.updatedAt='2026-12-31T00:01:00Z';await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,8);
});

test('large history resumes from saved cursor instead of repeating first 20 pages',async()=>{
 const f=historyFixture({size:630,bands:['band']});let w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,20);
 const lastPage=f.requests.at(-1);assert.notEqual(lastPage.after,null);
 f.advance(2);w=f.make();await w.refreshMemberships('alice');await w.prime('alice',[f.row]);assert.equal(f.requests.length,22);assert.notEqual(f.requests[20].after,null);assert.equal(f.requests[20].documents,30);assert.equal(f.requests[21].documents,0);
 f.advance(2);await w.prime('alice',[f.row]);assert.equal(f.requests.length,22);
});
