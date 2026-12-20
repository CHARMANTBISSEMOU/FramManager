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
 s.feedStores[0].formulas=[{id:'recipe',versions:[{rows:[{ingredientId:'kg'}]}]}];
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
test('recettes v2 : deux lignes nommées comme le même sac partagent un stock ; poids différent isolé',()=>{
 let s=fixture();
 const x={id:'one',name:'Son   de blé',packKg:25};
 const y={id:'two',name:' son de BLÉ ',packKg:25};
 const z={id:'three',name:'Son de blé',packKg:50};
 s.feedStores[0].formulas=[{id:'a',recipe:{ingredients:[x]}},{id:'b',recipe:{ingredients:[y,z]}}];
 let store=s.feedStores[0];
 const row=m.recipeStockItem(store,x), same=m.recipeStockItem(store,y),other=m.recipeStockItem(store,z);
 assert.equal(row.id,same.id);
 assert.notEqual(row.id,other.id);
 assert.deepEqual([row.unit,row.packKg,other.packKg],['sac',25,50]);
 assert.equal(m.recipeIngredients(store,'a')[0].id,row.id);
 s=m.recordBatch(s,'store','purchase',{id:'recipe-buy',date,rows:[
  {ingredientId:row.id,quantity:'2',mode:'total',amount:'12000'},
  {ingredientId:other.id,quantity:'',amount:''}
 ]});
 store=s.feedStores[0];
 assert.equal(store.operations.length,1);
 assert.equal(m.stockAt(store,same.id,date)*same.packKg,50);
 assert.equal(m.lastValuation(store,same.id,date).unitPrice/same.packKg,240);
 assert.equal(m.stockAt(store,other.id,date),null);
 const withoutRecipe={...store,formulas:[]};
 assert.equal(m.ingredientCatalog(withoutRecipe).find(x=>x.id===row.id).packKg,25);
 assert.equal(m.stockAt(withoutRecipe,row.id,date),2);
});
test('historique legacy kg compatible, sac sans poids non assimilé à un sac de poids connu',()=>{
 let s=fixture();
 s.feedStores[0].ingredients=[{id:'maize',name:'Mâïs',unit:'kg'},{id:'unknown',name:'Autre',unit:'sac'}];
 s=m.recordBatch(s,'store','purchase',{id:'old',date,rows:[
  {ingredientId:'maize',quantity:'20',mode:'unit',amount:'500'},
  {ingredientId:'unknown',quantity:'1',mode:'unit',amount:'2500'}
 ]});
 const a={id:'recipe-a',name:'Mâïs',packKg:1}, b={id:'recipe-b',name:'Autre',packKg:25};
 s.feedStores[0].formulas=[{id:'recipe',recipe:{ingredients:[a,b]}}];
 const store=s.feedStores[0];
 const same=m.recipeStockItem(store,a),other=m.recipeStockItem(store,b);
 assert.notEqual(same.id,'maize');
 assert.deepEqual(same.aliases,['maize']);
 assert.equal(m.stockAt(store,same.id,date),20);
 assert.equal(m.lastValuation(store,same.id,date).unitPrice,500);
 assert.equal(m.stockAt(store,other.id,date),null);
 assert.equal(m.stockAt(store,'unknown',date),1);
 assert.equal(store.operations[0].ingredientId,'maize');
 s=m.recordBatch(s,'store','count',{id:'shared-count',date:'2024-01-02',rows:[{ingredientId:same.id,quantity:'5'}]});
 assert.equal(m.stockAt(s.feedStores[0],'maize','2024-01-02'),5);
});
