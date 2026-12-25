'use strict';
const test=require('node:test'),a=require('node:assert/strict'),m=require('./model.cjs'),files=require('./files.cjs');
const profile=require('../access/local-profile.cjs'), access=require('../access/model.cjs'),reports=require('../reports/model.cjs'),sales=require('../sales/model.cjs');
const {createLocalState}=require('../storage/local-state.cjs'),{DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function fixture(){let s=profile.createLocalProfile(access.initialState(),'local-qa-portable','Élevage fictif 🚀');
 s=access.createCompany(s,{id:'org1',name:'Entreprise QA'});
 s=access.createFarm(s,'org1',{id:'farm1',name:'Ferme QA'});
 s=access.createBand(s,'org1','farm1',{id:'band1',name:'Bande QA',type:'Chair',arrivalDate:'2026-01-01',received:100});
 s=access.updateBand(s,'org1','farm1','band1',b=>sales.saveSale(reports.saveReport(b,'2026-01-01',{deaths:'2',sacks:'1',products:[]},'report1'),'2026-01-02',[{id:'row1',quantity:'5',unitPrice:'5000'}],'sale1'));
 return s;}
const date='2026-01-02T00:00:00.000Z';
test('JSON portable preserve business fields; sensitive and private account metadata excluded',()=>{
 const s=fixture(), o=s.organisations[0], band=o.farms[0].bands[0];
 o.photo='file:///private/photo.jpg';o.companyChat=[{text:'private chat'}];o.invitations=[{code:'123456'}];o.members.push({id:'other',name:'Nom privé',role:'director',active:true});
 s.cloudBackupMeta={uid:'private-uid'};s.requests=[{text:'private request'}];band.internal={refreshToken:'secret-token'};
 const copy=m.exportFile(s,date), read=m.readFile(copy.content),r=read.state;
 a.equal(r.organisations[0].farms[0].bands[0].live,93);
 a.deepEqual(r.organisations[0].farms[0].bands[0].localOutbox,[]);
 a.equal(r.organisations[0].farms[0].bands[0].salesRecords['2026-01-02'].net,25000);
 a.deepEqual(read.summary,{organisations:1,fermes:1,bandes:1,magasins:0});
 for(const v of ['123456','private chat','private request','private-uid','Nom privé','secret-token','file:///private'])a(!copy.content.includes(v));
 a.deepEqual(read.omission,{membres:1,invitations:1,messages:1,demandes:1,liaisons:0,fichiers:1});
});
test('import rejects truncation, CRC mismatch, unsupported format, poisoned keys and another owner',()=>{
 const copy=m.exportFile(fixture(),date).content;
 a.throws(()=>m.readFile(copy.slice(0,-3)),/tronqué/);
 const edited=JSON.parse(copy);edited.data.organisations[0].farms[0].bands[0].received=200;a.throws(()=>m.readFile(JSON.stringify(edited)),/modifié/);
 const rewrite=(fn)=>{const obj=JSON.parse(copy);fn(obj);obj.checksum=m.checksum(JSON.stringify(obj.data));return JSON.stringify(obj);};
 a.throws(()=>m.readFile(rewrite(o=>o.version=2)),/incompatible/);
 a.throws(()=>m.readFile(rewrite(o=>o.data.organisations[0].owner='another')),/incompatible/);
 a.throws(()=>m.readFile(rewrite(o=>o.data.organisations[0].farms[0].bands[0].reports={'2026-01-01':{products:null}})),/incompatible/);
 a.throws(()=>m.readFile(rewrite(o=>Object.defineProperty(o.data.organisations[0],'__proto__',{enumerable:true,value:{polluted:true}}))),/incompatible/);
 a.throws(()=>m.exportFile({...fixture(),cloudWorkspace:true},date),/partagés/);
 const mixed=fixture();mixed.organisations[0].owner='other';a.throws(()=>m.exportFile(mixed,date),/autre compte/);
});
test('real SQLite transaction: restore on empty, persist reopening, existing data never overwritten',async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'portable-'));const db=new DatabaseSync(path.join(dir,'data.sqlite'));
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});db.exec('CREATE TABLE kv (k TEXT PRIMARY KEY,v TEXT)');
 let fail=false;
 const storage={getItem:async k=>db.prepare('SELECT v FROM kv WHERE k=?').get(k)?.v??null,setItem:async(k,v)=>{if(fail)throw Error('disk failure');db.prepare('INSERT OR REPLACE INTO kv VALUES (?,?)').run(k,v);}};
 const raw=m.exportFile(fixture(),date).content;let store=createLocalState(storage);await store.load();
 fail=true;await a.rejects(store.commit(s=>m.restore(s,raw)),/échoué/);a.equal(db.prepare('SELECT count(*) AS n FROM kv').get().n,0);
 fail=false;const saved=await store.commit(s=>m.restore(s,raw));a.equal(saved.session,'local-qa-portable');
 store=createLocalState(storage);a.equal((await store.load()).organisations[0].farms[0].bands[0].live,93);
 await a.rejects(store.commit(s=>m.restore(s,raw)),/aucun remplacement/);
 const now=await store.commit(s=>s);a.equal(now.organisations[0].farms[0].bands[0].live,93);a.equal(now.cloudBackupMeta,undefined);
});
test('Android SAF mocked: scope chosen, save verified, list JSON, import reads only selected bounded content',async()=>{
 const raw=m.exportFile(fixture(),date);let written;
 const uri='content://doc/primary%3AFramManager-test.frammanager.json';
 const saf={requestDirectoryPermissionsAsync:async()=>({granted:true,directoryUri:'content://folder/'}),createFileAsync:async(d,n,type)=>{a.equal(d,'content://folder/');a.equal(type,'application/json');return uri;},writeAsStringAsync:async(f,x)=>{a.equal(f,uri);written=x;},readAsStringAsync:async()=>written,readDirectoryAsync:async()=>[uri,'content://doc/irrelevant.pdf']};
 a.equal(await files.savePortable(saf,raw),true);a.deepEqual(await files.listPortable(saf),[{uri,name:'FramManager-test.frammanager.json'}]);
 a.equal((await files.readPortable(saf,async()=>({exists:true,size:raw.content.length,isDirectory:false}),uri)).summary.bandes,1);
 await a.rejects(files.readPortable(saf,async()=>({exists:true,size:m.LIMIT_BYTES+1}),uri),/Taille/);
 await a.rejects(files.savePortable({...saf,readAsStringAsync:async()=>''},raw),/confirmé/);
 a.equal(await files.savePortable({...saf,requestDirectoryPermissionsAsync:async()=>({granted:false})},raw),false);
});

test('transfert complet: tarif par âge, rapport chauffage et vétérinaire, vente et participant',()=>{
 const feed=require('../feed/model.cjs'),recipe=require('../feed/recipes.cjs'),bandSettings=require('../bandSettings/model.cjs');
 let s=profile.createLocalProfile(access.initialState(),'local-qa-complet','Test indépendant');
 s=access.createCompany(s,{id:'org1',name:'Entreprise test'});
 s=access.createFarm(s,'org1',{id:'farm1',name:'Ferme test'});
 s=access.createBand(s,'org1','farm1',{id:'band1',name:'Bande test',type:'Chair',arrivalDate:'2026-10-10',received:100});
 s=feed.create(s,{id:'mag',name:'Magasin test'});
 s=recipe.saveRecipe(s,'mag',{id:'belgo',name:'Belgo test',ingredients:[{id:'mais',name:'Maïs',packKg:1},{id:'son',name:'Son',packKg:40}],stages:[
  {id:'pre',name:'Pré-démarrage',from:1,to:15,quantities:{mais:100,son:''}},
  {id:'fin',name:'Finition',from:16,to:'',quantities:{mais:80,son:20}}]});
 s=recipe.saveTariff(s,'mag',{id:'tarif1',formulaId:'belgo',prices:{mais:'150',son:'4500'},effectiveDate:'2026-10-05',targets:[{orgId:'org1',farmId:'farm1',bandId:'band1'}]});
 s=access.updateBand(s,'org1','farm1','band1',b=>{
  b=bandSettings.changeParticipants(b,[{id:'part1',name:'Participant test',subjects:'100'}]);
  b=reports.saveReport(b,'2026-10-10',{deaths:'1',sacks:'2',fuel:{type:'Bois',quantity:'2',price:'1000'},products:[{id:'prod1',name:'Produit test',quantity:'20',price:'2.5'}]},'rep1',[],s);
  return sales.saveSale(b,'2026-10-11',[{id:'row1',quantity:'5',unitPrice:'3000'}],'s1');
 });
 const copy=m.exportFile(s,'2026-10-12T00:00:00Z'),restored=m.restore(access.initialState(),copy.content),b=restored.organisations[0].farms[0].bands[0];
 a.equal(b.live,94);a.equal(feed.reference(restored,b,'2026-10-10').price,7500);
 a.equal(b.reports['2026-10-10'].heating,2000);a.equal(b.reports['2026-10-10'].products[0].price,2.5);
 a.equal(b.salesRecords['2026-10-11'].net,15000);a.equal(b.participants.length,1);
});

test('déclarations excédentaires survivent à export et restauration',()=>{
 const state=access.updateBand(fixture(),'org1','farm1','band1',b=>sales.saveSale(b,'2026-01-03',[{id:'oversold',quantity:100,unitPrice:20}],'extra'));
 const copy=m.exportFile(state,date),restored=m.restore(access.initialState(),copy.content);
 const b=restored.organisations[0].farms[0].bands[0];a.equal(b.live,-7);a.equal(b.salesRecords['2026-01-03'].quantity,100);a.equal(require('../sales/result.cjs').getResult(b).stock,-7);
});
