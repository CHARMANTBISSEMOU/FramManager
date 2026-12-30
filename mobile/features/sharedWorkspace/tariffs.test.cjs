'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),f=require('../feed/model.cjs'),r=require('../feed/recipes.cjs'),reports=require('../reports/model.cjs');
const {createLocalProfile}=require('../access/local-profile.cjs');
const {bandTariffCatalog,cleanCatalog,applyTariffRequest,normalizeTariffRequest,syncTariffRequests,tariffWriterAllowed,tariffScopesFor}=require('./tariffs.cjs');
const scope={orgId:'org',farmId:'farm',bandId:'band'},other={...scope,bandId:'band-other'};
const b=(s,x=scope)=>a.orgOf(s,x.orgId).farms.find(q=>q.id===x.farmId).bands.find(q=>q.id===x.bandId);
function fixture(){
 let s=createLocalProfile(a.initialState(),'local-owner-tariff','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise fictive'});
 s=a.updatePublicProfile(s,'org',{published:true,description:'Fiche fictive',onlineUid:'owner-online'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme fictive'});
 for(const id of ['band','band-other'])s=a.createBand(s,'org','farm',{id,name:'Bande '+id,type:'chair',arrivalDate:'2026-12-01',received:100});
 for(const id of ['store','private-store']){
  s=f.create(s,{id,name:'Magasin '+id});
  s=r.saveRecipe(s,id,{id:'formula',name:'Formule test',ingredients:[{id:'maize',name:'Maïs',packKg:1}],stages:[{id:'start',name:'Démarrage',from:1,to:15,quantities:{maize:100}},{id:'finish',name:'Finition',from:16,to:'',quantities:{maize:100}}]});
 }
 s=r.saveTariff(s,'store',{id:'tariff-1',formulaId:'formula',prices:{maize:'100'},effectiveDate:'2026-12-01',targets:[scope]});
 s=r.saveTariff(s,'store',{id:'tariff-2',formulaId:'formula',prices:{maize:'120'},effectiveDate:'2026-12-20',targets:[]});
 s=r.saveTariff(s,'private-store',{id:'secret-tariff',formulaId:'formula',prices:{maize:'999'},effectiveDate:'2026-12-01',targets:[other]});
 for(const d of ['2026-12-02','2026-12-04','2026-12-21'])s=a.updateBand(s,'org','farm','band',x=>reports.saveReport(x,d,{sacks:2},'report-'+d,[],s),'band.reports.write');
 return s;
}
const cmd={id:'remote-tariff-01',writerUid:'employee',payload:normalizeTariffRequest({storeId:'store',tariffId:'tariff-2',date:'2026-12-03'})};
test('catalog exposes only band-scoped store, actual stage amounts and no ingredient data',()=>{
 const s=fixture(),catalog=bandTariffCatalog(s,scope);
 assert.deepEqual(catalog.tariffs.map(t=>t.tariffId),['tariff-1','tariff-2']);
 assert.equal(catalog.tariffs[1].stages[0].amount,6000);
 assert.equal(catalog.tariffs[0].inputs,undefined);assert.equal(catalog.tariffs[0].stages[0].quantities,undefined);
 assert.deepEqual(cleanCatalog(catalog),catalog);
 assert.throws(()=>applyTariffRequest(s,scope,{...cmd,payload:{...cmd.payload,storeId:'private-store',tariffId:'secret-tariff'}}),/non autorisé/);
});
test('remote association can predate reference, changes only this band and never doubles',()=>{
 const s=fixture(),next=applyTariffRequest(s,scope,cmd);
 assert.equal(b(next).reports['2026-12-02'].feedRate.price,5000);
 assert.equal(b(next).reports['2026-12-04'].feedRate.price,6000);
 assert.equal(b(next).reports['2026-12-21'].feedRate.price,6000);
 assert.equal(b(next).reports['2026-12-04'].sacks,2);
 assert.strictEqual(b(next,other),b(s,other));assert.deepEqual(next.feedStores,s.feedStores);
 assert.strictEqual(applyTariffRequest(next,scope,cmd),next);
 assert.throws(()=>applyTariffRequest(next,scope,{...cmd,payload:{...cmd.payload,date:'2026-12-04'}}),/Identifiant/);
});
test('manual override and manual mode are respected; queued revoked permissions never apply',async()=>{
 let s=fixture();s=a.updateBand(s,'org','farm','band',x=>({...x,feedOverrides:[{from:4,to:4,price:42}],reports:{...x.reports,'2026-12-04':{...x.reports['2026-12-04'],feedRate:{price:42,source:'band'}}}}));
 assert.equal(b(applyTariffRequest(s,scope,cmd)).reports['2026-12-04'].feedRate.price,42);
 const manual=a.updateBand(s,'org','farm','band',x=>({...x,feedCostMode:'manual'}));
 assert.throws(()=>applyTariffRequest(manual,scope,cmd),/manuelles/);
 let ack;
 const api={listTariffCommands:async()=>({items:[cmd]}),acknowledgeTariffCommand:async(_s,_id,status)=>ack=status};
 assert.equal((await syncTariffRequests({api,scope,uid:'owner-online',getState:()=>s,commit:async f=>s=f(s),authorized:()=>false})).needsReview,1);
 assert.equal(ack,'needs_review');assert.equal(b(s).sharedTariffOperations,undefined);
});
test('only exact band grants with expense read and write scope can manage prices',()=>{
 const request={orgId:'org',requesterUid:'employee',status:'accepted',grant:{rights:['band.expenses','band.expenses.write'],farms:{farm:{bands:{band:{name:'Bande'}}}}}};
 const s=fixture();assert.deepEqual(tariffScopesFor(s,[request],'owner-online'),[scope]);
 assert.equal(tariffWriterAllowed([request],scope,'employee'),true);
 assert.equal(tariffWriterAllowed([request],other,'employee'),false);
 assert.equal(tariffWriterAllowed([{...request,status:'revoked'}],scope,'employee'),false);
 assert.equal(tariffWriterAllowed([{...request,grant:{...request.grant,rights:['band.expenses']}}],scope,'employee'),false);
});
test('a failed acknowledgement after committed tariff retries without applying twice',async()=>{
 let state=fixture(),fail=true;
 const api={listTariffCommands:async()=>({items:[cmd]}),acknowledgeTariffCommand:async()=>{if(fail)throw Error('réseau');}};
 const sync=authorized=>syncTariffRequests({api,scope,uid:'owner-online',getState:()=>state,commit:async f=>state=f(state),authorized:()=>authorized});
 await assert.rejects(sync(true),/réseau/);
 assert.equal(b(state).sharedTariffOperations.length,1);
 fail=false;assert.equal((await sync(false)).applied,1); // already committed before revocation; acknowledge only.
 assert.equal(b(state).sharedTariffOperations.length,1);
 assert.equal(b(state).datedFeedTariffs.filter(x=>x.id==='tariff-2').length,1);
});
