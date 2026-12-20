const {test}=require('node:test'),assert=require('node:assert/strict');
const {offset}=require('./keyboard.cjs');
const base={fieldTop:500,fieldHeight:50,viewTop:90,viewHeight:550,current:200};
test('champ masqué par clavier superposé ou fenêtre redimensionnée',()=>{
 assert.equal(offset({...base,keyboardTop:460}),306);
 assert.equal(offset({...base,viewHeight:370}),306);
 assert.equal(offset({...base,viewHeight:340,keyboardTop:460}),336);
});
test('champ visible reste en place, champ au-dessus du cadre redescend',()=>{
 assert.equal(offset({...base,fieldTop:260,keyboardTop:460}),200);
 assert.equal(offset({...base,fieldTop:60,keyboardTop:460}),154);
 assert.equal(offset({...base,fieldTop:1,current:0}),0);
});
test('un champ plus haut que la zone lisible affiche son début',()=>{
 assert.equal(offset({...base,fieldTop:120,fieldHeight:450,keyboardTop:460}),214);
 assert.equal(offset({...base,viewHeight:0}),null);
});
