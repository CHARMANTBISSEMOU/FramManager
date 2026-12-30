'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validatedCatalog}=require('./catalog.cjs'),{dailyTotals}=require('./totals.cjs');
test('shared report catalogue strips sensitive stock and price fields',()=>{
 assert.deepEqual(validatedCatalog([{name:'Vitamine',catalogId:'vet1',unit:'g',price:1000,stock:100,supplier:'Private'}]),[{name:'Vitamine',catalogId:'vet1',unit:'g'}]);
 assert.throws(()=>validatedCatalog([{name:'Produit',unit:'kg'}]),/invalide/);
});
test('cumulative daily figures replace current day with its draft without duplicating records',()=>{
 const rows=[{kind:'report',date:'2026-12-01',payload:{deaths:2,sacks:1.5}},{kind:'report',date:'2026-12-02',payload:{deaths:4,sacks:2}},{kind:'report',date:'2026-12-03',payload:{deaths:100,sacks:100}}];
 assert.deepEqual(dailyTotals(rows,'report','2026-12-02',{deaths:'1',sacks:'3,5'}),{sacks:5,deaths:3,quantity:0,net:0,partial:false});
});
