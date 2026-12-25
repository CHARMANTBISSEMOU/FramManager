'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),m=require('./model.cjs');
const d1='2026-12-20',d2='2026-12-21',d3='2026-12-22',d4='2026-12-23';
const band=()=>({arrivalDate:d1,sacks:999,deaths:999,reports:{[d1]:{sacks:2.5,deaths:2},[d2]:{sacks:3,deaths:1},[d4]:{sacks:20,deaths:10}},reportDrafts:{}});
const row=(total,provisional=false,invalid=false)=>({total,provisional,invalid});
test('cumul depuis arrivée au jour choisi uniquement, même si la période commence plus tard',()=>{
 const b=band(),before=JSON.stringify(b);
 assert.deepEqual(m.cumulativeThroughDay(b,d1),{sacks:row(2.5),deaths:row(2)});
 assert.deepEqual(m.cumulativeThroughDay(b,d3),{sacks:row(5.5),deaths:row(3)});
 assert.equal(JSON.stringify(b),before);
});
test('brouillon actuel et précédent remplacent une journée existante sans doublon',()=>{
 const b=band();b.reportDrafts[d2]={sacks:'1,25',deaths:'4'};
 assert.deepEqual(m.cumulativeThroughDay(b,d3,{sacks:'0,75',deaths:'1'}),{sacks:row(4.5,true),deaths:row(7,true)});
 assert.deepEqual(m.cumulativeThroughDay(b,d2,{sacks:'0',deaths:'0'}),{sacks:row(2.5,true),deaths:row(2,true)});
 assert.deepEqual(m.cumulativeThroughDay(b,d1,{sacks:'2,5',deaths:'2'}),{sacks:row(2.5),deaths:row(2)});
});
test('saisie invalide reste signalée, champ vide retire la valeur en cours sans modifier le rapport',()=>{
 const b=band();
 assert.deepEqual(m.cumulativeThroughDay(b,d2,{sacks:'1,2,3',deaths:''}),{sacks:row(2.5,true,true),deaths:row(2,true)});
 assert.deepEqual(m.cumulativeThroughDay({arrivalDate:d1},d1,{sacks:'',deaths:''}),{sacks:row(0),deaths:row(0)});
 assert.deepEqual(b.reports[d2],{sacks:3,deaths:1});
});
