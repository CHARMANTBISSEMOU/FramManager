const {test}=require('node:test'),assert=require('node:assert/strict');
const {createRestart,needsConfirmation}=require('./restart.cjs');
test('une mise à jour prête reste en attente tant que l’action n’est pas demandée',async()=>{
 let count=0;
 const restart=createRestart({reload:async()=>count++});
 await restart(false);assert.equal(count,0);
 await restart(true);await restart(true);assert.equal(count,1);
});
test('attend l’enregistrement en cours avant le redémarrage',async()=>{
 const log=[];let release;
 const restart=createRestart({waitForSave:()=>new Promise(r=>{release=r;}),reload:async()=>log.push('reload')});
 const pending=restart(true);assert.deepEqual(log,[]);
 await restart(true);assert.deepEqual(log,[]);
 release();await pending;assert.deepEqual(log,['reload']);
});
test('un échec ne provoque pas un second essai automatique et permet de réessayer',async()=>{
 let tries=0;const errors=[],states=[];
 const restart=createRestart({reload:async()=>{if(++tries===1)throw Error('reload');},onError:e=>errors.push(e.message),onBusy:x=>states.push(x)});
 await restart(true);assert.deepEqual(errors,['reload']);assert.equal(tries,1);
 await restart(true);assert.deepEqual(states,[true,false,true]);assert.equal(tries,2);
});
test('protège les modifications possibles dans les formulaires',()=>{
 for(const route of ['feed-recipe-edit','feed-price-edit','report-day','sales-edit','password','login'])assert.equal(needsConfirmation(route),true);
 for(const route of ['home','reports','feed-price-history'])assert.equal(needsConfirmation(route),false);
});
