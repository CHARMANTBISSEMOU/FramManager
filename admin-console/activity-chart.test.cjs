const test=require('node:test'),assert=require('node:assert/strict');
const {activityValues,renderActivityChart}=require('./public/activity-chart.js');
const row=(n,value)=>({label:'Comptes actifs sur '+n+' jours',value});
test('zéro authentique distinct de période absente, valeurs invalides et doublons rejetés',()=>{
 assert.deepEqual(activityValues([row(7,0),row(30,-3),row(365,432),row(365,444)]),[
  {label:'7 jours',value:0},{label:'30 jours',value:null},{label:'365 jours',value:null},
 ]);
});
test('rendu: valeurs textuelles accessibles, barres décoratives, pas de faux zéro ni de présence',()=>{
 const doc={createElement:tag=>({tag,children:[],attrs:{},append(...items){this.children.push(...items);},setAttribute(k,v){this.attrs[k]=v;}})};
 const fig=renderActivityChart(doc,[row(30,0),row(365,45)]);
 assert.match(fig.children[1].textContent,/ne mesurent pas la présence en ligne/);
 const [w,m,y]=fig.children[2].children;
 assert.equal(w.children[1].hidden,true);assert.equal(w.children[2].textContent,'Période non disponible');
 assert.equal(m.children[1].value,0);assert.equal(m.children[2].textContent,'0');
 assert.equal(y.children[1].max,45);assert.equal(y.children[1].attrs['aria-hidden'],'true');assert.equal(y.children[2].textContent,'45');
});
