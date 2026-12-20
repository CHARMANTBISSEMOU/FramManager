const {test}=require('node:test'),assert=require('node:assert/strict');
const {forecast}=require('./model.cjs'),{html}=require('./pdf.cjs');
const item={id:'v',name:'Produit <Nord>',unit:'ml',prices:[{amount:1000,effectiveDate:'2026-01-01',packaging:{measure:'ml',capacity:20}}]};
const band=(id,received,q)=>({id,name:id,type:'chair',received,archived:true,arrivalDate:'2026-03-01',archivedAt:'2026-03-03',reports:{
 '2026-03-01':{products:[]},
 '2026-03-02':{products:[{catalogId:'v',unit:'ml',quantity:q}]},
 '2026-03-03':{products:[]},
}});
const state={session:'u',organisations:[{id:'o',name:'Co',owner:'u',members:[{id:'u',active:true,name:'Gestion'}],stockModules:{vet:true},farms:[{id:'f',name:'Ferme',bands:[band('a',100,10),band('b',200,30),band('c',300,20)],inventory:{vet:{items:[item],movements:[{itemId:'v',date:'2026-03-01',deltaMilli:15000}]}}}]}]};
const route={orgId:'o',farmId:'f',subjects:300,type:'chair',today:'2026-04-01'};
test('pondération globale avec manque, colis et jour réel de cumul',()=>{
 const d=forecast(state,route);assert.deepEqual(d.rows[0],{id:'v',name:'Produit <Nord>',unit:'ml',available:15,expected:30,missing:15,depletion:2,packs:1,cost:1000});
 assert.match(html(d),/Jour 2/);assert.match(html(d),/Produit &lt;Nord&gt;/);assert.match(html(d),/signature/);
});
test('pas de résultat avec dates manquantes, type différent ou ferme non autorisée',()=>{
 const s=structuredClone(state); delete s.organisations[0].farms[0].bands[0].reports['2026-03-03'];
 assert.match(forecast(s,route).error,/2\/3/);assert.match(forecast(state,{...route,type:'ponte'}).error,/0\/3/);assert.match(forecast(state,{...route,farmId:'none'}).error,/Accès/);
});
test('prix manquant distinct de zéro',()=>{
 const s=structuredClone(state);s.organisations[0].farms[0].inventory.vet.items[0].prices=[];
 assert.equal(forecast(s,route).rows[0].cost,null);
});
