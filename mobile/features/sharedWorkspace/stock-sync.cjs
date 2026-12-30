'use strict';
const {applyMovement}=require('./stock-command.cjs');
const access=require('../access/model.cjs');
function ownedStockScopes(state,uid){
 const out=[];
 for(const org of state.organisations??[])if(org.owner===state.session&&org.directoryOnlineUid===uid)
  for(const farm of org.farms??[])if(org.stockModules?.feed||org.stockModules?.vet)out.push({orgId:org.id,farmId:farm.id});
 return out;
}
async function syncStockCommands({api,scope,uid,getState,commit,alive=()=>true}){
 const result={applied:0,needsReview:0,invalid:0};
 // Query pending only. Each completed command disappears from subsequent polls.
 const page=await api.listStockCommands(scope,uid,{pendingOnly:true});result.invalid=page.invalid?.length??0;
 for(const command of page.items){
  if(!alive())return result;
  let problem=null;
  try{applyMovement(getState(),scope,command);}catch(e){problem=String(e.message??e).slice(0,200);}
  if(problem){
   if(!alive())return result;
   await api.acknowledgeStockCommand(scope,command.id,'needs_review',problem,uid);
   result.needsReview++;continue;
  }
  // A failed SQLite commit must not mark an entry processed. If the server
  // acknowledgement fails, retrying the operation is a local no-op.
  await commit(s=>{if(!alive())throw Error('Session modifiée pendant la synchronisation.');return applyMovement(s,scope,command);});
  if(!alive())return result;
  await api.acknowledgeStockCommand(scope,command.id,'applied','Enregistré dans le stock de la ferme.',uid);
  result.applied++;
 }
 return result;
}
module.exports={ownedStockScopes,syncStockCommands};
