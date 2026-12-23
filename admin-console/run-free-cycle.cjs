'use strict';
// A bounded invocation; no public listener, no pricing changes, no self-loop.
const {spawnSync}=require('node:child_process'),path=require('node:path');
function runCycle({env=process.env,launch=spawnSync}={}){
 if(env.FRAM_FREE_RUNNER!=='on'||env.FRAM_FREE_COST_GUARD_CONFIRMED!=='yes')return {status:'desactive'};
 const tasks=['run-relay.cjs','run-periodic-review.cjs'];
 const results=tasks.map(script=>{
  const output=launch(process.execPath,[path.join(__dirname,script)],{env,stdio:'inherit',timeout:100000});
  return {task:script,ok:output.status===0&&!output.error};
 });
 return {status:results.every(x=>x.ok)?'termine':'partiel',results};
}
if(require.main===module){const result=runCycle();console.log(JSON.stringify(result));if(result.status==='partiel')process.exitCode=1;}
module.exports={runCycle};
