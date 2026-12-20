'use strict';
const simpleRoutes=new Set(['home','directory','account','settings','company','farm','band',
 'archives','reports','sales','expenses','expense-heating','result','feed-stores','feed-store','feed-price-history','inventory-list']);
const needsConfirmation=route=>!simpleRoutes.has(route);
function createRestart({reload,waitForSave=async()=>{},onBusy=()=>{},onError=()=>{}}){
 let busy=false;
 return async function restart(ready){
  if(!ready||busy)return;
  busy=true;onBusy(true);
  try{
   await waitForSave();
   await reload();
   // Do not run any further logic after a successful Expo reload.
  }catch(e){
   busy=false;onBusy(false);onError(e);
  }
 };
}
module.exports={createRestart,needsConfirmation};
