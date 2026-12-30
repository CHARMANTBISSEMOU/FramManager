'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),reports=require('../reports/model.cjs'),{summarizeCosts,validateCostSummary}=require('./cost-summary.cjs');
test('cost sharing keeps age tariff and grouped products identical to the private owner ledger',()=>{
 const b={arrivalDate:'2026-12-01',costs:1000,feedCostMode:'formula',manualExpenses:[{id:'m',date:'2026-12-01',category:'misc',label:'Transport',amount:5000}],reports:{
  '2026-12-01':{date:'2026-12-01',sacks:2,feedRate:{price:10000,stageName:'Démarrage',formulaName:'Formule A',tariffId:'t1',tariffCode:1},heating:400,products:[{id:'v1',name:'Vitamine',quantity:5,price:2,unit:'g'}]},
  '2026-12-02':{date:'2026-12-02',sacks:1,feedRate:{price:10000,stageName:'Démarrage',formulaName:'Formule A',tariffId:'t1',tariffCode:1},heating:600,products:[{id:'v2',name:'Vitamine',quantity:2,price:2,unit:'g'}]},
  '2026-12-03':{date:'2026-12-03',sacks:1,feedRate:{price:null,stageName:'Croissance',formulaName:'Formule A',tariffId:'t1',tariffCode:1},heating:null,products:[{id:'v3',name:'Produit inconnu',quantity:1,price:null,unit:'g'}]},
 }};
 const r=summarizeCosts(b);assert.equal(r.total,reports.totalCharges(b));assert.equal(r.feed[0].quantity,3);assert.equal(r.feed[0].amount,30000);assert.equal(r.feed[1].missingQuantity,1);
 assert.equal(r.vet.find(x=>x.label==='Vitamine').amount,14);assert.equal(r.vet.find(x=>x.label==='Vitamine').pricedCount,2);assert.equal(r.heating[0].amount,1000);assert.equal(r.missing,2);
 assert.equal(r.total,37014);assert.equal(r.manual,5000);assert.equal(r.initial,1000);assert.throws(()=>validateCostSummary({...r,total:0}),/correspond/);
});
