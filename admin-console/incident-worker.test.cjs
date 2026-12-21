'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('./incident-worker.cjs');
const sample={event:'pdf-failed',surface:'mobile',release:'preview',count:3};
const input=(...groups)=>({version:1,total:groups.reduce((n,x)=>n+x.count,0),groups});
const coded=(r,code)=>({event:r.event,surface:r.surface,release:r.release,code});
test('seuil, groupement ordonné, port fermé, hypothèse distincte de l’observation',async()=>{
 let seen;
 const w=m.createWorker({analyze:async request=>{seen=request;return {version:1,hypotheses:[coded(sample,'storage-quota')]};}});
 const data=await w.run(input({...sample,release:'stable',count:2},sample));
 assert.deepEqual(seen,{version:1,signals:[sample]});
 assert.equal(Object.isFrozen(seen.signals[0]),true);
 assert.equal(data.status,'analyse');
 assert.match(data.incidents[0].observation,/3 occurrence/);
 assert.match(data.incidents[0].hypothesis.texte,/Hypothèse non vérifiée/);
});
test('aucun appel pour doublon, champ libre, total incohérent ou code inconnu',async()=>{
 let calls=0;
 const w=m.createWorker({analyze:async()=>{calls++;}});
 for(const bad of [input(sample,sample),input({...sample,uid:'secret'}),{...input(sample),total:10},input({...sample,event:'inconnu'})])
  await assert.rejects(()=>w.run(bad),/invalide/);
 assert.equal(calls,0);
 assert.equal((await w.run(input({...sample,count:1}))).status,'aucun-signal');
 assert.equal(calls,0);
});
test('sortie stricte : aucun détail libre, hors sujet ou hypothèse incompatible',async()=>{
 const wrong=[{...coded(sample,'storage-quota'),text:'secret'},coded({...sample,release:'stable'},'storage-quota'),
  coded(sample,'session-expired'),coded(sample,'interdit')];
 for(const row of wrong){
  const w=m.createWorker({analyze:async()=>({version:1,hypotheses:[row]})});
  const out=await w.run(input(sample));
  assert.equal(out.status,'reponse-invalide');assert.equal(out.incidents[0].hypothesis,null);
  assert.doesNotMatch(JSON.stringify(out),/secret|interdit/);
 }
});
test('budget : concurrence unique, plafond du lot et délai entre tentatives',async()=>{
 let calls=0,resolve,time=0;
 const w=m.createWorker({now:()=>time,analyze:async request=>{
  calls++;assert.ok(request.signals.length<=m.maxSignals);
  return new Promise(r=>{resolve=r;});
 }});
 const rows=m.events.flatMap(event=>m.surfaces.map(surface=>({event,surface,release:'stable',count:10})));
 const first=w.run(input(...rows));
 assert.equal((await w.run(input(...rows))).status,'en-cours');
 resolve({version:1,hypotheses:[]});
 assert.equal((await first).incidents.length,m.maxSignals);
 time++;
 assert.equal((await w.run(input(...rows))).status,'temporise');
 assert.equal(calls,1);
 time=m.runCooldownMs;
 const second=w.run(input(...rows));await Promise.resolve();resolve({version:1,hypotheses:[]});
 assert.equal((await second).incidents.length,m.maxSignals);
 assert.equal(calls,2);
});
test('expiration et réponse tardive : annulation, pas de réessai automatique',async()=>{
 let time=0,signal;
 const w=m.createWorker({now:()=>time,timeoutMs:10,analyze:async(_,{signal:s})=>{signal=s;return new Promise(()=>{});}});
 const failed=await w.run(input(sample));
 assert.equal(signal.aborted,true);assert.equal(failed.status,'indisponible');
 time=m.runCooldownMs;
 assert.equal((await w.run(input(sample))).status,'aucun-signal');
 assert.equal((await m.createWorker().run(input(sample))).status,'sans-adaptateur');
});
