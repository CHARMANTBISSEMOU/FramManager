const {test}=require('node:test'),assert=require('node:assert/strict');
const {grid,GAP,tariffDate}=require('./tariff-grid.cjs');
test('historique : deux cartes sur mobile, trois sur écran large ; aucun débordement',()=>{
 for(const n of [256,320,390,479.5,480,600,768]){
  const g=grid(n);
  assert.equal(g.columns,n<480?2:3);
  assert.ok(g.cardWidth*g.columns+GAP*(g.columns-1)<=n);
 }
});
test('la date civile du tarif reste identique quel que soit le fuseau',()=>{
 assert.equal(tariffDate('2026-12-20'),'20/12/2026');
});
