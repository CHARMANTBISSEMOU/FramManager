'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createLocalAdminAi}=require('./spark-local-ai.cjs');
test('Clé locale privée : catalogue officiel, affectation et analyse des compteurs seulement',async()=>{
 const data=new Map(),calls=[],id='a'.repeat(32),secret='fixture-secret-only-123',store={read:async k=>data.get(k),write:async(k,v)=>data.set(k,v),clear:async k=>data.delete(k)};
 let allowed=true;
 const api=createLocalAdminAi({store,authorize:async()=>{if(!allowed)throw Error('refus');return 'test';},makeId:()=>id,fetchImpl:async(url,opt)=>{
  calls.push({url,opt});const out=url.includes('/language-models')?{models:[{id:'grok-test'},{id:'image-test'}]}:{choices:[{message:{content:'Vérifier la connexion avant de conclure.'}}]};
  return {ok:true,json:async()=>out};
 }});
 await api.aiAdd('grok','Recette',secret);
 assert(!JSON.stringify(await api.aiList()).includes(secret));
 assert.deepEqual(await api.aiTest(id),['grok-test']);
 assert.equal(calls[0].url,'https://api.x.ai/v1/language-models');
 await api.aiModel(id,'grok-test');await api.aiActivate(id,true);await api.aiPurpose(id,'incidents');
 assert.match(await api.ask({groups:[{code:'sync-conflict',count:2}],owners:[{name:'Privé',uid:'secret-id'}]},'Hypothèses ?'),/connexion/);
 assert(!calls.at(-1).opt.body.includes('secret-id'));assert(!calls.at(-1).opt.body.includes('Privé'));assert(!calls.at(-1).opt.body.includes(secret));
 assert(calls.every(c=>c.opt.headers.Authorization==='Bearer '+secret&&c.opt.redirect==='error'));
 allowed=false;await assert.rejects(api.aiList(),/refus/);allowed=true;await api.aiRemove(id);assert.deepEqual(await api.aiList(),[]);
});
