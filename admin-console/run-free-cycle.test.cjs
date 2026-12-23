'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{runCycle}=require('./run-free-cycle.cjs');
test('aucun job sans garde financière ; exécution bornée et revue indépendante du relais',()=>{
 const calls=[],launch=(_,args,opts)=>{calls.push(args[0]);a.equal(opts.timeout,100000);return {status:calls.length===1?1:0};};
 a.equal(runCycle({env:{FRAM_FREE_RUNNER:'on'},launch}).status,'desactive');a.equal(calls.length,0);
 const result=runCycle({env:{FRAM_FREE_RUNNER:'on',FRAM_FREE_COST_GUARD_CONFIRMED:'yes'},launch});
 a.equal(result.status,'partiel');a.equal(calls.length,2);a.match(calls[1],/run-periodic-review/);
});
