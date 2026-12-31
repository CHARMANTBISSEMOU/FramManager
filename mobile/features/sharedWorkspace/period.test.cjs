'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),p=require('./period.cjs');
const scope={orgId:'org',farmId:'farm',bandId:'band'},uid='qa-user',band={arrivalDate:'2026-12-01'};
const period=p.selectedPeriod(band,'2026-12-03','2026-12-05');
const storage=(rows={})=>{const map=new Map(Object.entries(rows));return {getAllKeys:async()=>[...map.keys()],getItem:async k=>map.get(k)??null,setItem:async(k,v)=>map.set(k,v),removeItem:async k=>map.delete(k),put:(k,v)=>map.set(k,v),map};};
const prefix=p.draftPrefix(uid,scope,'report'),key=d=>p.dateKey(prefix,d);
const draft=(payload,baseRevision=null,mutationId='fixture-mutation')=>JSON.stringify({payload,baseRevision,mutationId});
test('calendrier commun : dates réelles renseignées, période inclusive et navigation bornée',()=>{
 assert.deepEqual(p.recordedDates([{date:'2026-12-03'},{date:'pas-une-date'},{date:'2026-12-05'}]),{'2026-12-03':true,'2026-12-05':true});
 assert.deepEqual(p.dayMoves(band,period,'2026-12-03'),{period,number:3,index:1,previous:null,next:'2026-12-04'});
 assert.deepEqual(p.dayMoves(band,period,'2026-12-05'),{period,number:5,index:3,previous:'2026-12-04',next:null});
 assert.throws(()=>p.dayMoves(band,period,'2026-12-06'),/hors/);
 assert.throws(()=>p.selectedPeriod(band,'2026-11-30','2026-12-01'),/arrivée/);
 assert.throws(()=>p.selectedPeriod(band,'2026-12-05','2026-12-03'),/Vérifiez/);
});
test('tout enregistrer : jours non saisis ignorés, conflits gardés, droits et bande exacts',async()=>{
 const s=storage({[key('2026-12-03')]:draft({deaths:'0',sacks:'1.5'}),[key('2026-12-04')]:draft({deaths:'2'},4),
  [key('2026-12-05')]:draft({deaths:'',sacks:''}),[key('2026-12-07')]:draft({deaths:'1'}),[p.dateKey(p.draftPrefix('other',scope,'report'),'2026-12-03')]:draft({deaths:'2'})});
 const calls=[],api={save:async(scp,kind,date,payload,mutation,rev,who)=>{calls.push({scp,kind,date,payload,mutation,rev,who});if(date==='2026-12-04')throw Object.assign(Error('Révision modifiée'),{code:'conflict',record:{revision:5}});return {date,payload,revision:1};}};
 const r=await p.savePeriodDrafts({storage:s,api,scope,kind:'report',uid,band,period});
 assert.equal(r.saved.length,1);assert.deepEqual(r.empty,['2026-12-05']);assert.equal(r.failed[0].conflict,true);
 assert.equal(calls.length,2);assert.equal(calls[0].who,uid);assert.deepEqual(calls[0].scp,scope);assert.equal(calls[1].rev,4);
 assert(!s.map.has(key('2026-12-03')));assert(s.map.has(key('2026-12-04')));assert(s.map.has(key('2026-12-05')));assert(s.map.has(key('2026-12-07')));
 assert.equal(s.map.size,4);
});
test('vente multi-jours : remise zéro n’est pas une vraie vente, brouillon modifié après transmission conservé',async()=>{
 const pref=p.draftPrefix(uid,scope,'sale'),a=p.dateKey(pref,'2026-12-03'),b=p.dateKey(pref,'2026-12-04'),c=p.dateKey(pref,'2026-12-05');
 const line={id:'fixture-line',label:'Client',quantity:'10',unitPrice:'3500',discount:'0'};
 const s=storage({[a]:draft({lines:[line]}),[b]:draft({lines:[{id:'empty-line',label:'',quantity:'',unitPrice:'',discount:'0'}]},2),[c]:'malformed'});
 const r=await p.savePeriodDrafts({storage:s,scope,uid,kind:'sale',band,period,api:{save:async(_scope,_kind,date,payload)=>{s.put(a,draft({lines:[{...line,quantity:'11'}]}));return {date,payload,revision:1};}}});
 assert.equal(r.saved.length,1);assert.deepEqual(r.empty,['2026-12-04']);assert.equal(r.failed[0].date,'2026-12-05');
 assert(s.map.has(a));assert(s.map.has(b));assert(s.map.has(c));
});
test('droits retirés ou navigation interrompue : aucun autre brouillon envoyé ni perdu',async()=>{
 const s=storage({[key('2026-12-03')]:draft({deaths:'1'}),[key('2026-12-04')]:draft({deaths:'2'})});
 let active=true,n=0;
 const r=await p.savePeriodDrafts({storage:s,scope,uid,kind:'report',band,period,alive:()=>active,api:{save:async(_scope,_kind,date,payload)=>{n++;active=false;return {date,payload,revision:1};}}});
 assert.equal(n,1);assert.equal(r.saved.length,1);assert(s.map.has(key('2026-12-04')));
});

test('repeated polling of blank or unchanged sales retains the native row identity and mutation',()=>{
 const {refreshedDraft}=require('./period.cjs');let ids=0;
 const makeId=()=>String(++ids),blank=()=>({lines:[{id:makeId(),label:''}]});
 const first=refreshedDraft(null,null,blank,makeId);
 for(let i=0;i<20;i++)assert.strictEqual(refreshedDraft(first,null,blank,makeId),first);
 assert.equal(ids,2);
 const remote={revision:1,payload:{lines:[{id:'server-row',label:'Client'}]}};
 const next=refreshedDraft(first,remote,blank,makeId);
 assert.equal(next.payload.lines[0].id,'server-row');assert.notStrictEqual(next,first);
 assert.strictEqual(refreshedDraft(next,{...remote},blank,makeId),next);
});
