'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),m=require('./model.cjs'),b=require('../bandSettings/model.cjs'),r=require('../reports/model.cjs'),p=require('../reports/pharmacy.cjs');
const d='2024-01-01',e='2024-01-21',scope={farmId:'farm',bandId:'band'};
const band=(s,id)=>a.orgOf(s,id).farms[0].bands[0];
function make(){
 let s={...a.initialState(),session:'owner'};
 for(const o of ['a','b','c']){
  s=a.createCompany(s,{id:o,name:'Organisation '+o});
  s=a.createFarm(s,o,{id:'farm',name:'Ferme test'});
  s=a.createBand(s,o,'farm',{id:'band',name:'Bande test',arrivalDate:d,received:100,type:'Type test'});
 }
 s=m.create(s,{id:'store',name:'Magasin partagé'});
 s=m.saveIngredient(s,'store',{id:'ingredient-a',name:'Ingrédient A',unit:'kg',price:'200',effectiveDate:d});
 s=m.saveIngredient(s,'store',{id:'ingredient-b',name:'Ingrédient B',unit:'kg',price:'300',effectiveDate:d});
 return m.saveFormula(s,'store',{id:'formula',name:'Formule test',effectiveDate:d,bags:'4',rows:[{ingredientId:'ingredient-a',quantity:'50'},{ingredientId:'ingredient-b',quantity:'20'}]});
}
function save(s,o,date,qty,tx){
 const before=a.updateBand(s,o,'farm','band',x=>r.saveDraft(x,date,{sacks:qty}),'band.reports.write');
 return p.save(before,{orgId:o,...scope},date,()=>tx);
}
const costs=(s,o)=>r.totalCharges(band(s,o));
test('recette sur plusieurs ingrédients, tarifs datés et anciennes versions',()=>{
 let s=make();
 assert.equal(m.quote(m.mine(s)[0],'formula',d).amount,4000);
 s=m.saveIngredient(s,'store',{id:'ingredient-a',name:'Ingrédient A',unit:'kg',price:'240',effectiveDate:e});
 assert.equal(m.quote(m.mine(s)[0],'formula',d).amount,4000);
 assert.equal(m.quote(m.mine(s)[0],'formula',e).amount,4500);
 s=m.saveFormula(s,'store',{id:'formula',name:'Formule test',effectiveDate:e,direct:'3900'});
 assert.equal(m.quote(m.mine(s)[0],'formula',e).amount,3900);
 assert.equal(m.mine(s)[0].formulas[0].versions.length,2);
 assert.equal(m.quote(m.mine(s)[0],'formula',d).amount,4000);
 assert.throws(()=>m.saveFormula(s,'store',{id:'bad',name:'Formule invalide',effectiveDate:d,bags:'0',rows:[{ingredientId:'ingredient-a',quantity:'1'}]}),/quantité/);
});
test('un Magasin dessert deux entreprises, pas une troisième ; prix propre à une bande et à un âge',()=>{
 let s=make();
 for(const o of ['a','b'])s=m.assign(s,o,'farm','band',{id:'link',storeId:'store',formulaId:'formula',from:d,to:e});
 for(const o of ['a','b','c'])s=save(s,o,d,'2','r');
 assert.deepEqual(['a','b','c'].map(o=>costs(s,o)),[8000,8000,0]);
 assert.equal(r.journal(band(s,'c'))[0].amount,null);
 let preview=b.previewOverride(s,band(s,'a'),{id:'override',from:1,to:1,price:'4500'});
 assert.deepEqual(preview.rows.map(x=>[x.before,x.after]),[[8000,9000]]);
 s=a.updateBand(s,'a','farm','band',()=>preview.band,'band.expenses.write');
 assert.deepEqual(['a','b'].map(o=>costs(s,o)),[9000,8000]);
 assert.equal(b.bandReference(s,band(s,'a'),2,'2024-01-02').price,4000);
 assert.equal(b.bandReference(s,band(s,'a'),22,'2024-01-22'),null);
});
test('la dépense d’aliment manuelle ne se cumule pas avec la valorisation des rapports',()=>{
 let s=m.assign(make(),'a','farm','band',{id:'link',storeId:'store',formulaId:'formula',from:d,to:e});
 s=save(s,'a',d,'2','r');
 let x=band(s,'a');
 const purchase={category:'feedManual',label:'Aliment',id:'p',date:d,amount:'7000'};
 assert.throws(()=>r.addExpense(x,purchase),/d’abord/);
 x=r.addExpense({...x,feedCostMode:'manual'},purchase);
 assert.equal(r.totalCharges(x),7000);
 assert.equal(r.records(x)[d].sacks,2);
 assert.equal(r.totalCharges({...x,feedCostMode:'computed'}),8000);
});
