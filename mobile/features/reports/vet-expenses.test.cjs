'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('./model.cjs');
const used=(id,name,quantity,price,catalogId,priceBasis)=>({id,name,quantity,price,catalogId,priceBasis,unit:'g'});
function fixture(){
 return {arrivalDate:'2024-03-01',costs:0,reports:{
  '2024-03-01':{heating:null,sacks:null,products:[used('a','Vitamine',2,3,'v'),used('b','Vermifuge',3,4,null),used('c','Antistress',1,null,'s')]},
  '2024-03-02':{heating:null,sacks:null,products:[used('a','Vitamine renommée',1,6,'v',{amount:11,capacity:2}),used('b','VERMIFUGE ',2,0,null),used('c','Antistress',2,5,'s')]},
 }};
}
test('une seule ligne par produit avec le coût historique cumulé et le prix manquant accessible',()=>{
 const b=fixture();
 const before=JSON.stringify(b),groups=m.vetExpenses(b);
 assert.equal(groups.length,3);
 assert.deepEqual(groups.find(x=>x.id==='catalog:v'),{id:'catalog:v',label:'Vitamine renommée',amount:12,pricedCount:2,missingCount:0,missingRowId:null});
 assert.equal(groups.find(x=>x.id==='name:vermifuge').amount,12);
 assert.deepEqual(groups.find(x=>x.id==='catalog:s'),{id:'catalog:s',label:'Antistress',amount:10,pricedCount:1,missingCount:1,missingRowId:'2024-03-01/c'});
 assert.equal(groups.reduce((n,x)=>n+x.amount,0),m.journal(b).filter(x=>x.category==='vet').reduce((n,x)=>n+(x.amount??0),0));
 assert.equal(JSON.stringify(b),before);
});
test('une ancienne saisie sans catalogue rejoint un produit non ambigu ; deux références distinctes restent distinctes',()=>{
 const b=fixture();
 b.reports['2024-03-01'].products.push(used('d','Antistress',4,2,null));
 assert.equal(m.vetExpenses(b).find(x=>x.id==='catalog:s').amount,18);
 b.reports['2024-03-01'].products.push(used('e','Antistress',4,2,'other'));
 const result=m.vetExpenses(b);
 assert.equal(result.find(x=>x.id==='catalog:s').amount,10);
 assert.equal(result.find(x=>x.id==='catalog:other').amount,8);
 assert.equal(result.find(x=>x.id==='name:antistress').amount,8);
});
