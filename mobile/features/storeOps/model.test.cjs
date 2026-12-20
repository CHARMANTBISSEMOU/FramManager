'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('./model.cjs');
const date='2024-01-01';
const fixture=()=>({session:'owner',feedStores:[{id:'store',owner:'owner',ingredients:[{id:'kg',unit:'kg',prices:[{amount:1}]},{id:'sac',unit:'sac'}],formulas:[]}],organisations:[{id:'org'}]});
const op=(s,kind,data)=>m.record(s,'store',kind,{date,ingredientId:'kg',...data});
test('le montant peut être saisi en total ou au prix unitaire, en kg ou par sac',()=>{
 const state=fixture();
 const a=op(state,'purchase',{id:'a',quantity:'12,5',mode:'total',amount:'2500'});
 const b=op(a,'purchase',{id:'b',ingredientId:'sac',quantity:'5',mode:'unit',amount:'3000'});
 assert.equal(m.stockAt(b.feedStores[0],'kg'),12.5);
 assert.equal(m.stockAt(b.feedStores[0],'sac'),5);
 assert.deepEqual(m.history(b.feedStores[0]).map(i=>[i.total,i.unitPrice]),[[15000,3000],[2500,200]]);
 assert.strictEqual(a.organisations,state.organisations);
 assert.strictEqual(a.feedStores[0].ingredients,state.feedStores[0].ingredients);
});
test('inventaire absolu, daté, séparé des achats ; zéro n’est pas un stock non renseigné',()=>{
 let s=fixture();
 assert.equal(m.stockAt(s.feedStores[0],'kg'),null);
 s=op(s,'purchase',{id:'a',quantity:20,mode:'total',amount:200});
 s=op(s,'count',{id:'count',date:'2024-01-15',quantity:'0'});
 s=op(s,'purchase',{id:'after',date:'2024-01-16',quantity:12,mode:'total',amount:120});
 s=op(s,'purchase',{id:'before',date:'2024-01-14',quantity:50,mode:'total',amount:500});
 assert.equal(m.stockAt(s.feedStores[0],'kg','2024-01-14'),70);
 assert.equal(m.stockAt(s.feedStores[0],'kg','2024-01-15'),0);
 assert.equal(m.stockAt(s.feedStores[0],'kg'),12);
 assert.deepEqual(m.history(s.feedStores[0]).map(x=>x.kind),['purchase','count','purchase','purchase']);
 assert.equal(m.history(s.feedStores[0])[1].total,undefined);
});
test('propriété, idempotence, validation et arrondi de demi-franc',()=>{
 let s=fixture();
 const entry={id:'valid',quantity:'0,145',mode:'unit',amount:100};
 s=op(s,'purchase',entry);
 assert.equal(s.feedStores[0].operations[0].total,15);
 assert.equal(op(s,'purchase',entry),s);
 assert.throws(()=>op(s,'purchase',{...entry,quantity:6}),/référence/);
 assert.throws(()=>op({...s,session:'another-user'},'purchase',entry),/modifier/);
 assert.throws(()=>op(s,'count',{id:'date',date:'2024-02-30',quantity:5}),/date valide/);
 assert.throws(()=>op(s,'count',{id:'minus',quantity:-1}),/quantité valide/);
});
test('une ligne invalide annule tout le lot ; les achats répétés à des prix différents sont licites',()=>{
 const s=fixture();
 const first={ingredientId:'kg',quantity:'2',mode:'unit',amount:'10'};
 const second={ingredientId:'kg',quantity:'3',mode:'total',amount:'45'};
 const write=(state,rows)=>m.recordBatch(state,'store','purchase',{id:'batch',date,rows});
 assert.throws(()=>write(s,[first,{...second,quantity:'0'}]),/Ligne 2/);
 assert.equal(s.feedStores[0].operations,undefined);
 const next=write(s,[first,second]);
 const store=next.feedStores[0];
 assert.equal(m.stockAt(store,'kg'),5);
 assert.deepEqual(m.history(store).map(x=>x.unitPrice),[15,10]);
 assert.strictEqual(write(next,[first,second]),next);
 assert.throws(()=>write(next,[first]),/nombre de lignes/);
 assert.throws(()=>write(next,[first,{...second,amount:'99'}]),/Ligne 2.*référence/);
});
test('inventaire valorisé : quantité absolue, aucun achat et un seul comptage par article',()=>{
 const s=fixture(), date='2024-03-03';
 const item1={ingredientId:'kg',quantity:'4',mode:'total',amount:'140'};
 const item2={ingredientId:'sac',quantity:'0',mode:'unit',amount:''};
 const write=(rows)=>m.recordBatch(s,'store','count',{id:'count',date,rows});
 assert.throws(()=>write([item1,item1]),/Ligne 2.*une seule fois/);
 assert.equal(s.feedStores[0].operations,undefined);
 const next=write([item1,item2]), store=next.feedStores[0];
 assert.equal(m.stockAt(store,'kg','2024-03-02'),null);
 assert.equal(m.stockAt(store,'kg',date),4);
 assert.equal(m.stockAt(store,'sac',date),0);
 assert.equal(m.lastValuation(store,'kg',date).unitPrice,35);
 assert.equal(m.lastValuation(store,'kg',date).total,140);
 assert.equal(m.lastValuation(store,'kg','2024-03-02'),null);
 assert.equal(m.lastValuation(store,'sac',date),null);
 assert.equal(m.lastPurchase(store,'kg',date),null);
 assert.strictEqual(next.organisations,s.organisations);
 assert.strictEqual(store.ingredients,s.feedStores[0].ingredients);
});
test('le devis peut distinguer le dernier achat et la dernière valorisation à la date choisie',()=>{
 let s=fixture();
 s.feedStores[0].formulas=[{id:'recipe',recipe:{ingredients:[{id:'kg'}]}}];
 assert.deepEqual(m.recipeIngredients(s.feedStores[0],'recipe').map(x=>x.id),['kg']);
 s=m.recordBatch(s,'store','purchase',{id:'buy',date:'2024-02-01',rows:[
  {ingredientId:'kg',quantity:10,mode:'unit',amount:80},
  {formulaId:'recipe',quantity:2,mode:'unit',amount:1200}
 ]});
 s=m.recordBatch(s,'store','count',{id:'count',date:'2024-03-01',rows:[
  {ingredientId:'kg',quantity:4,mode:'unit',amount:90}
 ]});
 const store=s.feedStores[0];
 assert.equal(m.lastPurchase(store,'kg','2024-04-01').unitPrice,80);
 assert.equal(m.lastValuation(store,'kg','2024-04-01').unitPrice,90);
 assert.equal(m.lastValuation(store,'kg','2024-02-29').unitPrice,80);
 assert.equal(m.lastValuation(store,{formulaId:'recipe'},'2024-02-29').unitPrice,1200);
 assert.equal(m.stockAt(store,{formulaId:'recipe'},'2024-03-01'),2);
});
