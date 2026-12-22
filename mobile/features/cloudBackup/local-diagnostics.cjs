'use strict';
// Local, session-scoped signals only. No transport, user/account identifier,
// timestamps, tokens, error objects or business data in the records.
const allowed=new Set(['sync-verification-failed','sync-conflict','storage-write-failed']);
function createLocalSyncDiagnostics({getIdentity}){
 let identity=null,rows=[];
 function refresh(){
  const current=getIdentity();
  if(current!==identity){identity=current;rows=[];}
  return !!identity;
 }
 function add(row){
  if(!refresh()||!row||!allowed.has(row.event)||row.surface!=='mobile'||row.release!=='unknown')return false;
  if(rows.at(-1)?.event===row.event)return false;
  rows.push(Object.freeze({event:row.event,surface:'mobile',release:'unknown'}));
  if(rows.length>40)rows.shift();
  return true;
 }
 function snapshot(){refresh();return Object.freeze([...rows]);}
 return {add,snapshot,refresh};
}
module.exports={createLocalSyncDiagnostics};
