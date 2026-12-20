'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),g=require('./registry.cjs');
let s=a.createCompany({...a.initialState(),session:'owner'},{id:'one',name:'Entreprise fictive'});
s=a.createFarm(s,'one',{id:'farm',name:'Ferme fictive'});
s=a.createBand(s,'one','farm',{id:'band',name:'Bande fictive',arrivalDate:'2024-03-01',type:'Type fictif',received:10});
const r={name:'band',orgId:'one',farmId:'farm',bandId:'band'};
test('les destinations sont déterminées par le contexte et les droits, pas par une commande libre',()=>{
 const cmd=g.registry.interpret(' Ouvrir les rapports ',s,r);
 assert.equal(cmd.id,'reports');
 assert.deepEqual(g.registry.destination(cmd.id,s,r),{name:'reports',orgId:'one',farmId:'farm',bandId:'band'});
 assert.equal(g.registry.destination(cmd.id,{...s,session:null},r),null);
 assert.equal(g.registry.interpret('ouvrir les rapports',s,{...r,bandId:'other'}).reason,'denied');
 assert.equal(g.registry.interpret('supprimer une bande',s,r).reason,'unknown');
});
test('un module peut ajouter une action et un guide sans modifier les écrans',()=>{
 const first={id:'one',actions:[{id:'read',title:'Lire',terms:['lire'],resolve:()=>({name:'home'})}]};
 const second={id:'two',guides:{home:[{text:'Guide simple'}]}};
 const reg=g.createRegistry([first,second]);
 assert.equal(reg.guide({name:'home'})[0].text,'Guide simple');
 assert.equal(reg.interpret('Lire',s,r).id,'read');
 assert.throws(()=>g.createRegistry([first,first]),/double/);
});
test('le guide peut être passé, les préférences relues et les aides relancées',()=>{
 assert.equal(g.unseen(s,r),true);
 const next=JSON.parse(JSON.stringify(g.mark(g.pref(s,{voice:false}),r)));
 assert.equal(g.unseen(next,r),false);
 assert.equal(g.storage(next).voice,false);
 assert.equal(g.unseen(g.pref(next,{seen:{}}),r),true);
});
