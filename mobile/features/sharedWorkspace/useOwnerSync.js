import {useEffect,useMemo,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {cloudServices} from '../cloudBackup/services';
const {scopesFor,statusScopesFor,stockScopesFor,syncOwnerScope,syncOwnerProposals,historicalReviewScopes,prioritizeScopes,pendingSignature}=require('./owner-sync.cjs');
const {reportCatalog}=require('./catalog.cjs');
const {bandResult}=require('./result.cjs');
const {summarizeCosts}=require('./cost-summary.cjs');
const {farmStock}=require('./inventory-view.cjs');
const {ownedStockScopes,syncStockCommands}=require('./stock-sync.cjs');
const {getBand}=require('./reconcile.cjs');
const {tariffScopesFor,tariffWriterAllowed,bandTariffCatalog,syncTariffRequests}=require('./tariffs.cjs');
export default function useOwnerSync(state,commit,directory,ready,route){
 const latest=useRef({state,commit,directory,route}),running=useRef(false),trigger=useRef(null),again=useRef(false),lastStart=useRef(0),[status,S]=useState({conflicts:[],error:null,checkedAt:null});
 latest.current={state,commit,directory,route};
 const uid=cloudServices?.auth.getCurrentUser()?.uid;
 const scopeKey=JSON.stringify([scopesFor(state,directory.received??[],uid),statusScopesFor(state,directory.received??[],uid),stockScopesFor(state,directory.received??[],uid),ownedStockScopes(state,uid),tariffScopesFor(state,directory.received??[],uid)]);
 useEffect(()=>{
  if(!cloudServices)return;
  let active=true;const catalogs=new Map(),records=new Map();
  S({conflicts:[],error:null,checkedAt:null});
  const run=async()=>{
   if(!active||!ready||!uid||!cloudServices||AppState.currentState!=='active')return;
   if(running.current){again.current=true;return;}
   running.current=true;lastStart.current=Date.now();
   const alive=()=>active&&cloudServices.auth.getCurrentUser()?.uid===uid;
   let conflicts=[],error=null;
   try{
    const statuses=statusScopesFor(latest.current.state,latest.current.directory.received??[],uid);
    for(const {scope,status} of statuses){
     if(!alive())return;
     const key='status:'+JSON.stringify(scope),prior=catalogs.get(key);
     try{if(prior?.signature!==status||Date.now()-prior.checkedAt>300000){await cloudServices.sharedRecords.publishBandStatus(scope,status,uid);catalogs.set(key,{signature:status,checkedAt:Date.now()});}}catch(e){error=e.message;}
    }
    const scopes=prioritizeScopes(scopesFor(latest.current.state,latest.current.directory.received??[],uid),latest.current.route);
    for(const {scope,kinds} of scopes)for(const kind of kinds){
     if(!alive())return;
     try{
      if(kind==='result'){
       const b=getBand(latest.current.state,scope);if(!b)continue;
       const result=bandResult(b),value={...result,provisional:result.provisional||conflicts.some(c=>c.scope.orgId===scope.orgId&&c.scope.farmId===scope.farmId&&c.scope.bandId===scope.bandId)},key='result:'+JSON.stringify(scope),signature=JSON.stringify(value),prior=catalogs.get(key);
       if(prior?.signature!==signature||Date.now()-prior.checkedAt>300000){await cloudServices.sharedRecords.publishResult(scope,value,uid);catalogs.set(key,{signature,checkedAt:Date.now()});}
       continue;
      }
      if(kind==='report')try{const items=reportCatalog(latest.current.state,scope),key=JSON.stringify(scope),signature=JSON.stringify(items),prior=catalogs.get(key);if(prior?.signature!==signature||Date.now()-prior.checkedAt>300000){await cloudServices.sharedRecords.publishCatalog(scope,items,uid);catalogs.set(key,{signature,checkedAt:Date.now()});}}catch(e){error=e.message;}
      const cacheKey=JSON.stringify(scope)+':'+kind,cache=records.get(cacheKey)??{};records.set(cacheKey,cache);
      const result=await syncOwnerScope({api:cloudServices.sharedRecords,scope,kind,uid,cache,requests:latest.current.directory.received??[],getState:()=>latest.current.state,commit:async f=>{const next=await latest.current.commit(f);latest.current.state=next;return next;},alive});
      conflicts.push(...result.conflicts);
      if(kind==='expense'){
       const b=getBand(latest.current.state,scope);
       if(b){const data=summarizeCosts(b),key='costs:'+JSON.stringify(scope),signature=JSON.stringify(data),prior=catalogs.get(key);
        if(prior?.signature!==signature||Date.now()-prior.checkedAt>300000){await cloudServices.sharedRecords.publishBandCosts(scope,data,uid);catalogs.set(key,{signature,checkedAt:Date.now()});}}
      }

     }catch(e){error=e.message;}
    }
    for(const scope of tariffScopesFor(latest.current.state,latest.current.directory.received??[],uid)){
     if(!alive())return;
     try{
      const result=await syncTariffRequests({api:cloudServices.sharedRecords,scope,uid,getState:()=>latest.current.state,commit:async f=>{const next=await latest.current.commit(f);latest.current.state=next;return next;},alive,authorized:writer=>tariffWriterAllowed(latest.current.directory.received??[],scope,writer)});
      if(result.needsReview||result.invalid)error='Des demandes de tarif nécessitent une vérification.';
      const value=bandTariffCatalog(latest.current.state,scope),key='tariffs:'+JSON.stringify(scope),signature=JSON.stringify(value),prior=catalogs.get(key);
      if(prior?.signature!==signature||Date.now()-prior.checkedAt>300000){await cloudServices.sharedRecords.publishTariffs(scope,value,uid);catalogs.set(key,{signature,checkedAt:Date.now()});}
     }catch(e){error=e.message;}
    }
    // Previously shared bands which no longer have active grants retain
    // pending proposals. Check those owner-only journals at a slower cadence.
    const activeReviewKeys=new Set(scopes.flatMap(({scope,kinds})=>kinds.map(kind=>JSON.stringify(scope)+':'+kind)));
    for(const {scope,kind} of historicalReviewScopes(latest.current.state,uid)){
     if(!alive())return;
     const key=JSON.stringify(scope)+':'+kind;
     if(activeReviewKeys.has(key))continue;
     const cache=records.get(key)??{};records.set(key,cache);
     if(cache.reviewCheckedAt&&Date.now()-cache.reviewCheckedAt<300000)continue;
     try{const problems=await syncOwnerProposals({api:cloudServices.sharedRecords,scope,kind,uid,cache,requests:latest.current.directory.received??[],getState:()=>latest.current.state,commit:async f=>{const next=await latest.current.commit(f);latest.current.state=next;return next;},alive});
      conflicts.push(...problems);cache.reviewCheckedAt=Date.now();}
     catch(e){error=e.message;}
    }
    const activeManagers=new Set((latest.current.directory.received??[]).filter(r=>r.status==='accepted'&&r.grant?.rights.includes('farm.inventory.manage')).flatMap(r=>Object.keys(r.grant.farms).map(f=>r.orgId+'/'+f)));
    for(const scope of ownedStockScopes(latest.current.state,uid)){
     if(!alive())return;
     const key='commands:'+scope.orgId+'/'+scope.farmId,prior=catalogs.get(key);
     if(!activeManagers.has(scope.orgId+'/'+scope.farmId)&&prior&&Date.now()-prior.checkedAt<60000)continue;
     try{
      const result=await syncStockCommands({api:cloudServices.sharedRecords,scope,uid,getState:()=>latest.current.state,commit:async f=>{const next=await latest.current.commit(f);latest.current.state=next;return next;},alive});
      catalogs.set(key,{checkedAt:Date.now()});
      if(result.needsReview||result.invalid)error='Des déclarations de stock nécessitent une vérification.';
     }catch(e){error=e.message;}
    }
    for(const scope of stockScopesFor(latest.current.state,latest.current.directory.received??[],uid)){
     if(!alive())return;
     try{
      const d=new Date(),day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      const stock=farmStock(latest.current.state,scope,day),key='stock:'+JSON.stringify(scope),signature=JSON.stringify(stock),prior=catalogs.get(key);
      if(prior?.signature!==signature||Date.now()-prior.checkedAt>300000){await cloudServices.sharedRecords.publishFarmStock(scope,stock,uid);catalogs.set(key,{signature,checkedAt:Date.now()});}
     }catch(e){error=e.message;}
    }
   }finally{running.current=false;if(alive())S({conflicts,error,checkedAt:Date.now()});if(again.current){again.current=false;trigger.current?.();}}
  };
  let requested=null;
  const request=()=>{if(!active||requested)return;requested=setTimeout(()=>{requested=null;void run();},Math.max(100,1800-(Date.now()-lastStart.current)));};
  trigger.current=request;
  const timer=setTimeout(run,500),period=setInterval(()=>{if(!running.current)void run();},10000);
  const focus=AppState.addEventListener('change',v=>{if(v==='active')void run();});
  return()=>{active=false;clearTimeout(timer);clearTimeout(requested);clearInterval(period);focus.remove();if(trigger.current===request)trigger.current=null;};
 },[ready,uid,scopeKey]);
 const pending=useMemo(()=>pendingSignature(state,directory.received??[],uid),[state,scopeKey,uid]);
 const routeKey=JSON.stringify([route?.name,route?.orgId,route?.farmId,route?.bandId,route?.date,route?.saleDate]);
 useEffect(()=>{trigger.current?.();},[pending,routeKey]);
 return status;
}
