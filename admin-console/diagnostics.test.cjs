'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('./diagnostics.cjs');
const a={event:'pdf-failed',surface:'mobile',release:'preview'};
const b={event:'sync-conflict',surface:'server',release:'stable'};
test('agrégats stables, aucun identifiant ni texte transposé',()=>{
 const first=m.summarize([a,b,a]);
 assert.deepEqual(first,{version:1,total:3,groups:[{...a,count:2},{...b,count:1}]});
 assert.equal(m.exportJson([a,b,a]),m.exportJson([a,a,b]));
 assert.deepEqual(m.exportPdf([a,b,a]),m.exportPdf([b,a,a]));
});
test('schéma fermé : interdit texte, stack, identité, accesseurs, dates et enums libres',()=>{
 for(const bad of [{...a,message:'texte@example.invalid'},{...a,stack:'ligne'},{...a,userId:'personne'},{...a,entityId:'entite'},
  {...a,at:'2026-12-18T12:30Z'},{...a,event:'inconnue'},{...a,surface:'fournisseur'},{...a,release:'1.3.555'},
  {...a,get release(){throw Error('inattendu');}},null,{}]){
  assert.throws(()=>m.exportJson([a,bad]),/diagnostic/);
  assert.throws(()=>m.exportPdf([a,bad]),/diagnostic/);
 }
 assert.throws(()=>m.summarize(Array(10001).fill(a)),/Lot/);
});
test('PDF borné et structure xref vérifiable',()=>{
 const events=['startup-failed','storage-read-failed','storage-write-failed','sync-deferred','sync-conflict','auth-denied','pdf-failed','update-failed'];
 const rows=events.flatMap(event=>['mobile','admin','server'].flatMap(surface=>['stable','preview','unknown'].map(release=>({event,surface,release}))));
 const s=m.exportPdf(rows).toString('ascii');
 assert.match(s,/^%PDF-1\.4/);
 assert.match(s,/\/Count 3/);
 assert.match(s,/Total des signaux : 72/);
 assert.equal(s.slice(Number(s.match(/startxref\n(\d+)/)[1]),).startsWith('xref'),true);
 assert.match(m.exportPdf([]).toString('ascii'),/Aucun signal/);
});
