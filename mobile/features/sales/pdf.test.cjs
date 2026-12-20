'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildDocument,exportDocument}=require('./pdf.cjs');

const band={id:'internal-long-25',name:'Bande Novembre',arrivalDate:'2026-11-08',received:100,live:100,deaths:0,consumed:0,costs:0,sales:0,
 participants:[{id:'a',name:'Élise',subjects:40},{id:'b',name:'Charles',subjects:60}]};
const doc=(kind='band',person=null,b=band)=>buildDocument(b,kind,person,{orgName:'Entreprise fictive',farmName:'Ferme fictive',issuedDate:'2026-12-21',exportedBy:'Camille Export'});

test('nom de la bande, motif, participant le cas échéant, puis mois et année de la bande',()=>{
 assert.equal(doc().fileName,'Bande Novembre - Bilan de la bande - 11.26.pdf');
 assert.equal(doc('part','b').fileName,'Bande Novembre - Bilan participant - Charles - 11.26.pdf');
 assert.equal(doc('all').fileName,'Bande Novembre - Bilan des participants - 11.26.pdf');
 assert.match(doc('part','a').fileName,/Élise/);
 assert.throws(()=>doc('part','other'),/indisponible/);
});
test('noms lisibles et sûrs pour des fichiers même avec des slashs ou un libellé trop long',()=>{
 const unusual={...band,name:' .. Élevage/Nord : novembre ',participants:[{id:'a',name:'Anne\\Marie',subjects:100}]};
 assert.equal(doc('part','a',unusual).fileName,'Élevage Nord novembre - Bilan participant - Anne Marie - 11.26.pdf');
 assert.equal(doc('band',null,{...band,name:' / .. '}).fileName,'Bande - Bilan de la bande - 11.26.pdf');
 const huge={...band,name:'🐓'.repeat(150),participants:[{id:'a',name:'é'.repeat(150),subjects:100}]};
 const name=doc('part','a',huge).fileName;
 assert.ok(Buffer.byteLength(name,'utf8')<240);
 assert.match(name,/ - Bilan participant - é+ - 11\.26\.pdf$/);
});
test('le téléchargement Android et les deux chemins de partage gardent le bon nom',async()=>{
 const original=doc('part','a');
 const calls=[];
 const deps={
  print:async options=>{calls.push(['print',!!options.base64]);assert.match(options.html,/Bilan du participant/);return {uri:'file:///temp.pdf',base64:'ZmljdGlm'};},
  canShare:async()=>true,pickFolder:async()=>({granted:true,directoryUri:'content://folder'}),
  createFile:async(...args)=>{calls.push(args);return 'content://pdf';},
  writeBase64:async(...args)=>calls.push(args),
  shareNamed:async(...args)=>calls.push(args),
 };
 assert.equal(await exportDocument(original,'save',deps),'saved');
 assert.deepEqual(calls.splice(0),[['print',true],['content://folder','Bande Novembre - Bilan participant - Élise - 11.26','application/pdf'],['content://pdf','ZmljdGlm']]);
 assert.equal(await exportDocument(original,'share',deps),'shared');
 assert.deepEqual(calls.splice(0),[['print',false],['file:///temp.pdf',original.fileName]]);
 assert.equal(await exportDocument(original,'save',{...deps,pickFolder:null}),'shared');
 assert.deepEqual(calls,[['print',false],['file:///temp.pdf',original.fileName]]);
});
test('annuler le choix du dossier ne génère ni fichier ni partage',async()=>{
 assert.equal(await exportDocument(doc(),'save',{pickFolder:async()=>({granted:false}),print:assert.fail,shareNamed:assert.fail}),'cancelled');
});
test('le bilan sépare le titre du nom de la bande et identifie la personne qui répond de l’export',async()=>{
 const d=doc('band',null,{...band,name:'Janvier',sales:1520,costs:520});
 assert.equal(d.title,'Bilan de la bande');
 assert.equal(d.bandName,'Janvier');
 assert.equal(d.exportedBy,'Camille Export');
 assert.equal(d.areas.at(-1).tone,'gain');
 const print=require('./pdf.cjs').documentHtml(d);
 assert.match(print,/<img alt="" src="data:image\/jpeg;base64,[^"]+">FaremManager/);
 assert.match(print,/<h1>Janvier<\/h1>/);
 assert.match(print,/Responsable de la vérification :<\/strong> Camille Export/);
 assert.match(print,/D’après les rapports, ventes et dépenses enregistrés/);
 assert.match(print,/<span class="gain">/);
 await assert.rejects(exportDocument({...d,exportedBy:''},'save',{}),/personne qui exporte/);
});
test('les pertes sont signalées dans les trois formats ; le détail financier global reste dans le bilan de bande',()=>{
 const loss={...band,costs:520,manualExpenses:[{id:'m',category:'misc',date:'2026-11-09',label:'Transport & aide',amount:80}]};
 const all=doc('all',null,loss),part=doc('part','b',loss),total=doc('band',null,loss);
 assert.equal(all.areas.at(-1).tone,'loss');
 assert.equal(part.areas[0].rows.at(-1).tone,'loss');
 assert.equal(total.areas.at(-1).tone,'loss');
 assert.match(require('./pdf.cjs').documentHtml(total),/Transport &amp; aide/);
 assert.deepEqual(all.ledger,[]);assert.deepEqual(part.ledger,[]);
 assert.equal(doc().areas.at(-1).tone,'neutral');
});
