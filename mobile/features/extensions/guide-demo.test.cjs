'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {GUIDE_ROUTE,STEPS,canOffer,markWelcome,move}=require('./guide-demo.cjs');
const {createLocalState}=require('../storage/local-state.cjs');
test('invitation exclusivement à l’accueil et persistée après une première ouverture',async()=>{
 let raw=null;
 const store={getItem:async()=>raw,setItem:async(k,v)=>{raw=v;}};
 const local=createLocalState(store),initial=await local.load();
 assert.equal(canOffer(initial,{name:'settings'}),false);
 assert.equal(canOffer(initial,{name:'band'}),false);
 assert.equal(canOffer(initial,{name:'home'}),true);
 const marked=await local.commit(markWelcome);
 assert.strictEqual(markWelcome(marked),marked);
 assert.strictEqual(initial.organisations,marked.organisations);
 const reopened=await createLocalState(store).load();
 assert.equal(canOffer(reopened,{name:'home'}),false);
 assert.equal(GUIDE_ROUTE,'guide-demo');
});
test('six étapes stables et entièrement autonomes, précédent et suivant bornés',()=>{
 assert.deepEqual(STEPS.map(s=>s.id),['bande','rapports','magasin','pharmacie','stock','pdf']);
 assert.ok(STEPS.every(s=>s.text&&s.screen&&s.rows.every(row=>row.length===2)));
 assert.equal(move(0,-1),0);
 assert.equal(move(3,-1),2);
 assert.equal(move(4,1),5);
 assert.equal(move(5,1),5);
});
