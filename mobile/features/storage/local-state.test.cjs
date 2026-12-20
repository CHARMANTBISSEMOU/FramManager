'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createLocalState}=require('./local-state.cjs');
const a=require('../access/model.cjs'),profile=require('../access/local-profile.cjs'),inv=require('../inventory/model.cjs');
const bs=require('../bandSettings/model.cjs'),r=require('../reports/model.cjs'),rp=require('../reports/pharmacy.cjs');
const s=require('../sales/model.cjs'),result=require('../sales/result.cjs'),pdf=require('../sales/pdf.cjs');
const id={orgId:'organisation',farmId:'farm',bandId:'band'}, {orgId:o,farmId:f,bandId:b}=id;
const d1='2024-03-01',d2='2024-03-02',d3='2024-03-03',range={start:d1,end:d3};
const band=x=>a.orgOf(x,o).farms[0].bands[0];
const edit=(store,transform,right)=>store.commit(x=>a.updateBand(x,o,f,b,transform,right));
const sql=file=>{
 const db=new DatabaseSync(file);
 db.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
 return {getItem:async key=>db.prepare('SELECT value FROM kv WHERE key=?').get(key)?.value??null,
  setItem:async(key,value)=>db.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,value),
  close:()=>db.close()};
};
test('recette locale : de la première ouverture aux trois bilans, avec fermeture SQLite et archivage',async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'farem-test-')), file=path.join(dir,'state.sqlite');
 let adapter=sql(file); t.after(()=>{adapter.close();fs.rmSync(dir,{recursive:true,force:true});});
 let store=createLocalState(adapter);
 assert.equal((await store.load()).session,null);
 await store.commit(x=>profile.createLocalProfile(x,'local-test-bande','Compte fictif'));
 await store.commit(x=>a.createCompany(x,{id:o,name:'Entreprise fictive'}));
 await store.commit(x=>a.createFarm(x,o,{id:f,name:'Ferme fictive'}));
 await store.commit(x=>a.createBand(x,o,f,{id:b,name:'Bande fictive',type:'Type fictif',arrivalDate:d1,received:100}));
 for(const [kind,unit,price] of [['feed','sac',100],['vet','flacon',60]]){
  await store.commit(x=>inv.setModuleEnabled(x,o,kind,true));
  await store.commit(x=>inv.addItem(x,o,f,kind,{id:kind,name:'Article '+kind,unit}));
  await store.commit(x=>inv.setPrice(x,o,f,kind,kind,{id:'price',effectiveDate:d1,amount:price}));
  await store.commit(x=>inv.recordMovement(x,o,f,kind,kind,{id:'in',date:d1,quantity:'5',direction:'in',reason:'Stock de vérification'}));
 }
 await store.commit(x=>a.updateBand(x,o,f,b,current=>bs.confirmFormula(current,{id:'formula',name:'Formule de vérification',day:1,stages:[{from:1,itemId:'feed'}]},inv.list(x,o,f,'feed').items)));
 await edit(store,x=>bs.changeParticipants(x,[{id:'p1',name:'Participant test A',subjects:60},{id:'p2',name:'Participant test B',subjects:40}]));
 await edit(store,x=>s.participantFinance(s.participantFinance(x,'p1',{capital:600,withdrawn:40}),'p2',{capital:400,withdrawn:0}),'band.result.finance');
 const current=await store.commit(x=>x);
 const vet=rp.select({id:'vet-row',quantity:'1'},rp.choices(current,id)[0],d2);
 await edit(store,x=>r.saveDraft(x,d1,{deaths:'2',sacks:'1,5',fuel:{type:'Bois',quantity:'3',price:'10'}}),'band.reports.write');
 await edit(store,x=>r.saveDraft(x,d2,{deaths:'0',consumed:'1',products:[vet]}),'band.reports.write');
 await edit(store,x=>r.saveDraft(x,d3,{deaths:''}),'band.reports.write');
 let count=0;
 const recorded=await store.commit(x=>rp.save(x,id,range,()=>`report-${++count}`));
 assert.deepEqual(Object.keys(band(recorded).reports),[d1,d2]);
 assert.equal(band(recorded).reports[d2].deaths,0);
 await edit(store,x=>r.saveDraft(x,d2,r.draftShape(x,d2)),'band.reports.write');
 assert.equal(band(await store.commit(x=>rp.save(x,id,d2,()=>`report-${++count}`))).reports[d2].rev,1);
 const lines=Array.from({length:50},(_,i)=>({id:'row-'+i,quantity:1,unitPrice:10}));
 await edit(store,x=>s.saveDraft(s.saveDraft(s.saveDraft(x,d1,lines),d2,[{id:'next',quantity:2,unitPrice:100,discount:10}]),d3,[{id:'empty'}]),'band.sales.write');
 await edit(store,x=>s.saveSalePeriod(x,range,s.allDrafts(x),()=>`sale-${++count}`),'band.sales.write');
 await edit(store,x=>s.saveSale(x,d1,lines,'sale-replay'),'band.sales.write');
 await edit(store,x=>r.addExpense(x,{id:'misc',date:d2,category:'misc',label:'Autre charge',amount:50}),'band.expenses.write');
 await edit(store,x=>r.saveDraft(x,d3,{deaths:'1'}),'band.reports.write');
 adapter.close();adapter=sql(file);store=createLocalState(adapter);
 const reopened=await store.load();const br=band(reopened),res=result.getResult(br);
 assert.equal(reopened.session,'local-test-bande');
 assert.equal(r.reportDrafts(br)[d3].deaths,'1');
 assert.equal(br.salesRecords[d1].revision,1);
 assert.deepEqual([res.stock,res.recettes,res.chargesConfirmees,res.resultat],[45,690,290,400]);
 assert.deepEqual(res.participants.map(x=>x.soldeRestant),[800,560]);
 assert.equal(inv.availableMilli(inv.list(reopened,o,f,'feed'),'feed'),3500);
 assert.equal(inv.availableMilli(inv.list(reopened,o,f,'vet'),'vet'),4000);
 for(const [kind,person] of [['band',null],['part','p1'],['all',null]]){
  const doc=pdf.buildDocument(br,kind,person,{orgName:'Entreprise fictive',farmName:'Ferme fictive',issuedDate:d3});
  assert.match(pdf.documentHtml(doc),/<html lang="fr">/);
  assert.match(JSON.stringify(doc.areas),kind==='part'?/800 FCFA/:/400 FCFA/);
 }
 await store.commit(x=>a.archiveBand(x,o,f,b,d3));
 await assert.rejects(edit(store,x=>r.saveDraft(x,d3,{deaths:'2'}),'band.reports.write'),/non modifiable/);
 assert.equal(result.getResult(band(await store.commit(x=>x))).archived,true);
});
test('une écriture échouée ne remplace pas la dernière version et les suivantes restent possibles',async()=>{
 let raw=null,fail=false;
 const store=createLocalState({getItem:async()=>raw,setItem:async(_key,value)=>{if(fail)throw Error('disk');raw=value;}});
 await store.load();fail=true;
 await assert.rejects(store.commit(x=>({...x,session:'failed'})),/échoué/);
 assert.equal(raw,null);fail=false;
 const one=store.commit(x=>({...x,session:'good'}));
 const two=store.commit(x=>({...x,requests:[x.session]}));
 await one;assert.deepEqual((await two).requests,['good']);
 const broken=createLocalState({getItem:async()=>'{',setItem:async()=>assert.fail('ne doit jamais écraser')});
 await assert.rejects(broken.load(),/indisponible/);
 await assert.rejects(broken.commit(x=>x),/indisponible/);
});
test('un ancien espace fermé se rouvre à froid avec les mêmes entreprises, sans écriture destructrice',async()=>{
 const seed=profile.createLocalProfile(a.initialState(),'local-recovery-test','Profil fictif');
 const old=a.createCompany(seed,{id:'recover',name:'Entreprise conservée'});
 const closed=JSON.stringify({...old,session:null});
 let raw=closed;
 const storage={getItem:async()=>raw,setItem:async(_k,v)=>{raw=v;}};
 const reopened=createLocalState(storage),state=await reopened.load();
 assert.equal(state.session,seed.localProfile.id);
 assert.deepEqual(a.companies(state).map(x=>x.id),['recover']);
 assert.equal(raw,closed);
 const added=await reopened.commit(x=>a.createCompany(x,{id:'new',name:'Autre entreprise'}));
 assert.equal(added.organisations.length,2);
 const relaunch=await createLocalState(storage).load();
 assert.equal(relaunch.session,seed.localProfile.id);
 assert.equal(relaunch.organisations.length,2);
});
