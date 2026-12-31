'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),profile=require('../access/local-profile.cjs'),reports=require('../reports/model.cjs');
const {syncOwnerScope}=require('./owner-sync.cjs'),{getBand}=require('./reconcile.cjs');
const {groups,markSeen,canRestore,currentEntryStatus}=require('./audit.cjs');
const scope={orgId:'org',farmId:'farm',bandId:'band'},uid='owner',d1='2026-12-02',d2='2026-12-03';
function fixture(){
 let s=profile.createLocalProfile(a.initialState(),'local-owner-001','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise',published:true,description:'Fiche',registered:'2026'});
 s=a.updatePublicProfile(s,'org',{published:true,description:'Fiche',onlineUid:uid});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});
 return a.createBand(s,'org','farm',{id:'band',name:'Bande',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
}
const row=(date,revision,writerUid,deaths)=>({kind:'report',date,revision,mutationId:'audit-'+date+'-'+revision,writerUid,payload:{deaths,sacks:2,products:[]},updatedAt:'2026-12-04T12:00:0'+revision+'Z'});
test('recover all immutable revisions, group unique days by author, preserve prior value and replay safely',async()=>{
 let s=fixture(),history=[row(d1,1,uid,1),row(d1,2,'member',2),row(d1,3,'member',3),row(d2,1,'member',4)];
 const api={list:async()=>({items:[history[2],history[3]],next:null}),listVersions:async(sc,k,d,from,through)=>({items:history.filter(r=>r.date===d&&r.revision>=from&&r.revision<=through),next:null})};
 const requests=[{orgId:'org',requesterUid:'member',name:'Membre QA'}];
 const sync=()=>syncOwnerScope({api,scope,kind:'report',uid,requests,getState:()=>s,commit:async f=>s=f(s)});
 await sync();await sync();
 const g=groups(s)[0];
 assert.equal(g.author,'Membre QA');assert.equal(g.rows.length,3);assert.deepEqual(g.unreadDays,[d1,d2]);
 assert.equal(g.rows.find(r=>r.revision===3).previous.deaths,2);assert.equal(getBand(s,scope).live,93);
 const last=g.rows.find(r=>r.revision===3);assert.equal(canRestore(getBand(s,scope),last,history[2]),true);
 assert.equal(canRestore(getBand(s,scope),last, row(d1,4,'member',5)),false);
 s=markSeen(s,scope,g.rows.map(r=>r.id));assert.deepEqual(groups(s)[0].unreadDays,[]);
 s=a.updateBand(s,'org','farm','band',b=>reports.saveDraft(b,d1,{deaths:5}),'band.reports.write');
 assert.equal(canRestore(getBand(s,scope),last,history[2]),false);
});
test('a missing server revision cannot silently acknowledge the latest record',async()=>{
 let s=fixture();const latest=row(d1,3,'member',3);
 const api={list:async()=>({items:[latest],next:null}),listVersions:async()=>({items:[latest],next:null})};
 const result=await syncOwnerScope({api,scope,kind:'report',uid,getState:()=>s,commit:async f=>s=f(s)});
 assert.match(result.conflicts[0].error,/Historique distant incomplet/);
 assert.equal(getBand(s,scope).live,100);assert.equal(groups(s).length,0);
});
test('restoring an overwritten report publishes a new revision; newly declared report is reversed with no active record',async()=>{
 let s=fixture(),history=[row(d1,1,uid,1),row(d1,2,'member',2),row(d2,1,'member',4)];
 const latest=new Map([[d1,history[1]],[d2,history[2]]]);
 const api={list:async()=>({items:[...latest.values()],next:null}),listVersions:async(sc,k,d,from,through)=>({items:history.filter(r=>r.date===d&&r.revision>=from&&r.revision<=through),next:null}),
 get:async(sc,k,d)=>latest.get(d),save:async(sc,k,d,p,m,rev,writerUid)=>{assert.equal(latest.get(d).revision,rev);const r={kind:k,date:d,revision:rev+1,mutationId:m,writerUid,payload:p,updatedAt:'2026-12-05T00:00:00Z'};history.push(r);latest.set(d,r);return r;}};
 const commit=async f=>s=f(s);
 const sync=()=>syncOwnerScope({api,scope,kind:'report',uid,getState:()=>s,commit});
 await sync();assert.equal(getBand(s,scope).live,94);
 const opts={api,scope,uid,commit},g=groups(s)[0];
 await require('./audit.cjs').restoreChange({...opts,state:s,row:g.rows.find(x=>x.date===d1),mutationId:'restore-one'});
 assert.equal(getBand(s,scope).live,95);assert.equal(latest.get(d1).revision,3);
 await require('./audit.cjs').restoreChange({...opts,state:s,row:g.rows.find(x=>x.date===d2),mutationId:'restore-two'});
 assert.equal(getBand(s,scope).live,99);assert.equal(getBand(s,scope).reports[d2],undefined);assert.equal(latest.get(d2).payload.deleted,true);
 await sync();assert.equal(getBand(s,scope).live,99);
 await assert.rejects(require('./audit.cjs').restoreChange({...opts,state:s,row:g.rows.find(x=>x.date===d1),mutationId:'restore-three'}),/changé/);
 assert.equal(groups(s)[0].rows.filter(x=>x.restoredBy).length,2);
});

test('read alerts and pending decisions remain separate and opening one entry does not mark every day',()=>{
 let s=fixture();
 const props=[{id:'p1',kind:'report',date:d1,observedRevision:1,baseRevision:1,writerUid:'member',payload:{deaths:3,sacks:1,products:[]},previous:{deaths:2,sacks:1,products:[]},status:'pending',createdAt:'2026-12-05T01:00:00Z'},{id:'p2',kind:'report',date:d2,observedRevision:1,baseRevision:1,writerUid:'member',payload:{deaths:4,sacks:1,products:[]},previous:{deaths:2,sacks:1,products:[]},status:'pending',createdAt:'2026-12-06T01:00:00Z'}];
 s=require('./audit.cjs').auditProposals(s,scope,props,uid,[{orgId:'org',requesterUid:'member',name:'Solange'}]);
 let g=groups(s)[0];assert.equal(g.author,'Solange');assert.equal(g.pendingCount,2);assert.deepEqual(g.unreadDays,[d1,d2]);
 assert.equal(require('../alerts/model.cjs').alertSummary(s).count,1);
 s=markSeen(s,scope,[g.rows.find(r=>r.day===d1).id]);
 g=groups(s)[0];assert.deepEqual(g.unreadDays,[d2]);assert.equal(g.pendingCount,2);
 s=markSeen(s,scope,[g.rows.find(r=>r.day===d2).id]);
 g=groups(s)[0];assert.deepEqual(g.unreadDays,[]);assert.equal(g.pendingCount,2);
 assert.equal(require('../alerts/model.cjs').alertSummary(s).count,0);
});
test('alert route opens only an actual locally integrated revision',async()=>{
 let s=fixture();const sale={kind:'sale',date:d1,revision:1,mutationId:'test-sale-1',writerUid:'member',payload:{lines:[{id:'sale-1',quantity:5,unitPrice:3500,discount:0,net:17500}]}};
 s=require('./audit.cjs').auditVersions(s,scope,[sale],uid,[{orgId:'org',requesterUid:'member',name:'Solange'}],0);
 const r=groups(s)[0].rows[0];assert.equal(currentEntryStatus(getBand(s,scope),r),'missing');
 s=require('./reconcile.cjs').receiveRecord(s,scope,sale);
 assert.equal(currentEntryStatus(getBand(s,scope),r),'ready');
 const deleted={...sale,revision:2,mutationId:'test-sale-deleted',payload:{deleted:true}};
 s=require('./reconcile.cjs').receiveRecord(s,scope,deleted);
 assert.equal(currentEntryStatus(getBand(s,scope),r),'deleted');
});
