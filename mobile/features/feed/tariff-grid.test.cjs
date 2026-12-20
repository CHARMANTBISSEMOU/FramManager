const {test}=require('node:test'),assert=require('node:assert/strict');
const {grid,GAP,tariffDate}=require('./tariff-grid.cjs');
test('la grille ajoute des colonnes quand la largeur le permet, sans plafond ni débordement',()=>{
 for(const [n,columns] of [[256,1],[320,2],[390,2],[480,3],[600,4],[768,5],[1024,7]]){
  const g=grid(n);
  assert.equal(g.columns,columns);
  assert.ok(g.cardWidth*g.columns+GAP*(g.columns-1)<=n);
 }
 assert.equal(grid(390,1.5).columns,1);
 assert.equal(grid(768,1.5).columns,3);
});
test('la date civile du tarif reste identique quel que soit le fuseau',()=>{
 assert.equal(tariffDate('2026-12-20'),'20/12/2026');
});
