import {useEffect,useRef} from 'react';
import {AppState} from 'react-native';
import {vetPhotoStage} from './vet-photo-files';
const {ownerPhotoJobs,materializeOwnerPhoto}=require('./vet-photo-stage.cjs');
// Local-only owners also prepare pending evidence without an Internet
// connection. Do not decode from the camera or foreground entry handler.
export default function useVetPhotoPreparation(state,commit,ready,route){
 const latest=useRef({state,commit,route,ready}),running=useRef(false),retry=useRef(new Map());
 latest.current={state,commit,route,ready};
 useEffect(()=>{
  let active=true;
  async function run(){
   const start=latest.current;
   if(!active||running.current||!start.ready||AppState.currentState!=='active'||start.route?.name==='report-day'||start.route?.name==='shared-entry')return;
   let job;
   try{job=ownerPhotoJobs(start.state).find(x=>(retry.current.get(x.key)??0)<=Date.now());}catch{return;}
   if(!job)return;
   running.current=true;
   try{
    const encoded=await vetPhotoStage.prepare(job.scope,job.date,job.ref);
    if(active&&latest.current.state.session===start.state.session)await latest.current.commit(s=>materializeOwnerPhoto(s,job,encoded));
    retry.current.delete(job.key);
   }catch{retry.current.set(job.key,Date.now()+30000);}
   finally{running.current=false;}
  }
  const initial=setTimeout(run,1200),timer=setInterval(run,4000),focus=AppState.addEventListener('change',v=>{if(v==='active')void run();});
  return()=>{active=false;clearTimeout(initial);clearInterval(timer);focus.remove();};
 },[]);
}
