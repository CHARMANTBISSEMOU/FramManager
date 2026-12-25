'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),links=require('./model.cjs'),data=require('./linked-data.cjs'),inv=require('../inventory/model.cjs');
const {alertSummary}=require('../alerts/model.cjs');
const at='2026-03-02T10:00:00.000Z',scope={orgId:'target',farmId:'north',bandId:'band'};
function fixture(){
 let s=a.createCompany({...a.initialState(),session:'owner-a'},{id:'source',name:'Source de test'});
 s=a.createFarm(s,'source',{id:'farm-source',name:'Ferme source'});
 s=inv.setModuleEnabled(s,'source','vet',true);
 s=inv.createVetProduct(s,'source','farm-source',{
  id:'test-vet',name:'Produit fictif',type:'flacon',measure:'ml',capacity:10,count:5,amount:100,
  effectiveDate:'2026-03-02',boughtOn:'2026-03-02',
 });
 s=a.createCompany({...s,session:'owner-b'},{id:'target',name:'Entreprise test',description:'Fiche publique de vérification',published:true});
 s=a.createFarm(s,'target',{id:'north',name:'Ferme nord'});
 s=a.createFarm(s,'target',{id:'south',name:'Ferme sud'});
 s=a.createBand(s,'target','north',{id:'band',name:'Bande nord',type:'Poulets de chair',arrivalDate:'2026-03-01',received:10});
 s=inv.setModuleEnabled(s,'target','vet',true);
 return {...s,feedStores:[{id:'local-store',name:'Magasin fictif',owner:'owner-a',formulas:[],ingredients:[],tariffs:[
  {id:'tariff-1',code:1,formulaId:'recipe',formulaName:'Recette',effectiveDate:'2026-03-02',
   totals:[{id:'age',name:'Finition',from:1,to:null,amount:12000}]}
 ]}]};
}
test('les demandes sont signalées uniquement au PDG et le tarif accepté s’applique explicitement à une seule bande',()=>{
 let s=fixture();
 s=links.request({...s,session:'owner-a'},{id:'request-feed',kind:'feed',source:{storeId:'local-store'},target:{orgId:'target'},at});
 assert.equal(alertSummary(s).count,0);
 s={...s,session:'owner-b'};
 assert.equal(alertSummary(s).count,1);
 assert.deepEqual(data.available(s,scope),[]);
 s=links.decide(s,'request-feed','accepted',at);
 assert.equal(alertSummary(s).count,0);
 assert.equal(data.available(s,scope)[0].title,'Magasin fictif');
 assert.throws(()=>data.attachTariff(s,scope,'request-feed','tariff-1','2026-02-30'),/date/);
 // La date d’origine du tarif est le 2 mars, mais cette bande consomme depuis le 1er.
 s=a.updateBand(s,'target','north','band',b=>({...b,sacks:2,reports:{'2026-03-01':{date:'2026-03-01',sacks:2,heating:null,products:[],feedRate:null}}}));
 const original=JSON.stringify(s.feedStores);
 s=data.attachTariff(s,scope,'request-feed','tariff-1','2026-03-01');
 const band=a.orgOf(s,'target').farms[0].bands[0];
 assert.equal(band.datedFeedTariffs[0].code,1);
 assert.equal(band.datedFeedTariffs[0].from,'2026-03-01');
 assert.equal(band.reports['2026-03-01'].feedRate.price,12000);
 assert.equal(require('../feed/recipes.cjs').bandTariff(band,'2026-03-03').price,12000);
 assert.equal(JSON.stringify(s.feedStores),original);
 assert.deepEqual(data.available({...s,session:'stranger'},scope),[]);
});
test('liaison Pharmacie : stock source lisible par le bon destinataire sans mélange de stocks',()=>{
 let s=fixture();
 s=links.request({...s,session:'owner-a'},{id:'request-vet',kind:'vet',source:{orgId:'source',farmId:'farm-source'},target:{orgId:'target'},at});
 s=links.decide({...s,session:'owner-b'},'request-vet','accepted',at);
 assert.deepEqual(data.available(s,scope)[0].products,[{id:'test-vet',name:'Produit fictif',unit:'ml',stock:50}]);
 assert.deepEqual(inv.list(s,'target','north','vet'),{items:[],movements:[]});
});
