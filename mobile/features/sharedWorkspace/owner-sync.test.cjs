'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),profile=require('../access/local-profile.cjs'),reports=require('../reports/model.cjs');
const {scopesFor,syncOwnerScope}=require('./owner-sync.cjs');
const {getBand}=require('./reconcile.cjs');
const scope={orgId:'org',farmId:'farm',bandId:'band'},date='2026-12-02';
function fixture(){
 let s=profile.createLocalProfile(a.initialState(),'local-owner-001','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise',published:true,description:'Fiche',registered:'2026'});
 s=a.updatePublicProfile(s,'org',{published:true,description:'Fiche',onlineUid:'owner'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});
 return a.createBand(s,'org','farm',{id:'band',name:'Bande',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
}
test('owner sync receives remote once, shares local edits using version, and never overwrites a conflicting draft',async()=>{
 let s=fixture(),row={kind:'report',date,revision:1,mutationId:'remote-001',writerUid:'member',payload:{deaths:5,sacks:2,products:[]}};
 const api={list:async()=>({items:[row],next:null}),save:async(s,k,d,p,id,base)=>{assert.equal(base,row.revision);row={kind:k,date:d,revision:base+1,mutationId:id,writerUid:'owner',payload:p};return row;}};
 const sync=()=>syncOwnerScope({api,scope,kind:'report',uid:'owner',getState:()=>s,commit:async f=>{s=f(s);return s;}});
 assert.equal((await sync()).received,1);assert.equal(getBand(s,scope).live,95);
 assert.equal((await sync()).received,0);assert.equal(getBand(s,scope).live,95);
 s=a.updateBand(s,'org','farm','band',b=>reports.saveReport(b,date,{deaths:7,sacks:2,products:[]},'local-edit-001'),'band.reports.write');
 assert.equal((await sync()).sent,1);assert.equal(row.revision,2);
 row={...row,revision:3,mutationId:'remote-002',writerUid:'member',payload:{deaths:8,sacks:2,products:[]}};
 s=a.updateBand(s,'org','farm','band',b=>reports.saveDraft(b,date,{deaths:10,sacks:2,products:[]}),'band.reports.write');
 assert.equal((await sync()).conflicts.length,1);assert.equal(getBand(s,scope).deaths,7);assert.equal(getBand(s,scope).reportDrafts[date].deaths,10);
});
test('only explicitly accepted scopes owned by the current linked account are synchronized',()=>{
 const s=fixture(),r={orgId:'org',status:'accepted',grant:{role:'Gestionnaire',rights:['band.reports'],farms:{farm:{name:'Ferme',bands:{band:{name:'Bande',arrivalDate:'2026-12-01'}}}}}};
 assert.deepEqual(scopesFor(s,[r], 'owner'),[{scope,kinds:['report']}]);
 assert.deepEqual(scopesFor(s,[r], 'outsider'),[]);
 assert.deepEqual(scopesFor(s,[{...r,status:'revoked'}], 'owner'),[]);
});
test('incremental cache keeps unchanged rows, rereads only last timestamp, and preserves watermark on failure',async()=>{
 const {loadScope}=require('./owner-sync.cjs'),cache={};
 const rows=[{date:'2026-12-01',revision:1},{date:'2026-12-02',revision:1}];
 let calls=[],phase=0;
 const api={listChanges:async(s,k,since,after)=>{
  calls.push({since,after});
  if(phase===0)return after?{items:[rows[1]],invalid:[],last:{stamp:'2026-12-02T00:00:00Z',date:rows[1].date},next:null}:{items:[rows[0]],invalid:[],last:{stamp:'2026-12-01T00:00:00Z',date:rows[0].date},next:{stamp:'2026-12-01T00:00:00Z',date:rows[0].date}};
  if(phase===1)throw Error('offline');
  return {items:[{...rows[0],revision:2}],invalid:[],last:{stamp:'2026-12-03T00:00:00Z',date:rows[0].date},next:null};
 }};
 assert.equal((await loadScope(api,scope,'report','owner',cache)).items.length,2);
 assert.equal(cache.watermark,'2026-12-02T00:00:00Z');
 phase=1;await assert.rejects(loadScope(api,scope,'report','owner',cache),/offline/);assert.equal(cache.watermark,'2026-12-02T00:00:00Z');
 phase=2;const next=await loadScope(api,scope,'report','owner',cache);
 assert.equal(next.items.length,2);assert.equal(next.items.find(r=>r.date===rows[0].date).revision,2);assert.equal(cache.watermark,'2026-12-03T00:00:00Z');assert.equal(calls.at(-1).since,'2026-12-02T00:00:00Z');
});
test('status closes only explicit archived or trashed bands, never missing data on a device',()=>{
 const {statusScopesFor}=require('./owner-sync.cjs');let s=fixture();
 const r={orgId:'org',status:'accepted',grant:{role:'Gestionnaire',rights:['band.reports'],farms:{farm:{name:'Ferme',bands:{band:{name:'Bande',arrivalDate:'2026-12-01'}}}}}};
 assert.deepEqual(statusScopesFor(s,[r],'owner'),[{scope,status:'active'}]);
 s=a.archiveBand(s,'org','farm','band','2026-12-03T00:00:00Z');
 assert.deepEqual(statusScopesFor(s,[r],'owner'),[{scope,status:'archived'}]);
 s=a.trashBand(s,'org','farm','band','Bande','2026-12-03T00:00:00Z');
 assert.deepEqual(statusScopesFor(s,[r],'owner'),[{scope,status:'removed'}]);
 assert.deepEqual(statusScopesFor({...s,organisations:[]},[r],'owner'),[]);
});
test('new employee sale is applied in the same local commit as the alert, even after an empty placeholder draft',async()=>{
 const sales=require('../sales/model.cjs');
 let s=fixture(),seen=[];
 s=a.updateBand(s,'org','farm','band',b=>sales.saveDraft(b,date,[{id:'blank-line',quantity:'',unitPrice:'',discount:'',label:''}]),'band.sales.write');
 const row={kind:'sale',date,revision:1,mutationId:'sale-mut-001',writerUid:'member',payload:{lines:[{id:'line-001',label:'',quantity:5,unitPrice:3500,discount:0}]},updatedAt:'2026-12-02T10:00:00Z'};
 const api={list:async()=>({items:[row],next:null}),listVersions:async()=>({items:[row],next:null})};
 const sync=()=>syncOwnerScope({api,scope,kind:'sale',uid:'owner',requests:[{orgId:'org',requesterUid:'member',name:'Collaborateur fictif'}],getState:()=>s,commit:async f=>{s=f(s);const b=getBand(s,scope);seen.push({audit:Object.keys(b.sharedAudit??{}).length,sale:b.salesRecords?.[date]?.net});return s;}});
 assert.equal((await sync()).received,1);assert.equal(getBand(s,scope).live,95);
 assert.ok(seen.every(x=>!x.audit||x.sale===17500));assert.equal(getBand(s,scope).saleDrafts[date],undefined);
 assert.equal((await sync()).received,0);assert.equal(getBand(s,scope).live,95);
});
test('the active band and activity come first and a pending local declaration has a stable trigger',()=>{
 const {prioritizeScopes,pendingSignature}=require('./owner-sync.cjs'),sales=require('../sales/model.cjs');
 let s=fixture(),request={orgId:'org',status:'accepted',grant:{rights:['band.sales'],farms:{farm:{bands:{band:{}}}}}};
 const other={...scope,bandId:'other'};
 const ordered=prioritizeScopes([{scope:other,kinds:['result','report']},{scope,kinds:['report','result','sale']}],{name:'sales-edit',...scope});
 assert.deepEqual(ordered[0],{scope,kinds:['sale','report','result']});
 const before=pendingSignature(s,[request],'owner');
 s=a.updateBand(s,'org','farm','band',b=>sales.saveSale(b,date,[{id:'line-001',quantity:5,unitPrice:3500,discount:0}],'local-sale-001'),'band.sales.write');
 const after=pendingSignature(s,[request],'owner');
 assert.notEqual(before,after);assert.equal(after,pendingSignature({...s},[request],'owner'));
});
