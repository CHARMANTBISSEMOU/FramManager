'use strict';
const {reportPdf}=require('./interval-review.cjs');
const MAX_MFA=300000;
const root='/api/admin/reviews';
function reviewRoute(path){
 if(path===root+'/settings')return {kind:'settings',methods:['GET','POST']};
 if(path===root+'/latest')return {kind:'latest',methods:['GET']};
 const match=/^\/api\/admin\/reviews\/(\d{1,16}-\d{1,16})(\/pdf)?$/.exec(path);
 return match?{kind:match[2]?'pdf':'result',id:match[1],methods:['GET']}:null;
}
const denied=()=>[403,{error:'Accès non autorisé.'}];
async function runReviewRoute({request,url,route,session,verify,service,origin,now}){
 if(!route.methods.includes(request.method))return [405,{error:'Méthode non autorisée.'}];
 if(url.search)return [400,{error:'Demande non valide.'}];
 if(!service||!session?.has('reviews'))return denied();
 const current=async()=>{
  const latest=await verify(request);
  return latest&&latest.uid===session.uid&&latest.has('reviews')?latest:null;
 };
 if(route.kind==='settings'&&request.method==='GET')return [200,await service.getSettings()];
 if(route.kind==='settings'){
  const fresh=s=>s?.has('reviews.write')&&Number.isSafeInteger(s.authAt)&&now()-s.authAt>=0&&now()-s.authAt<=MAX_MFA;
  if(!origin||request.headers.get('origin')!==origin||!fresh(session))return denied();
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))return [400,{error:'Demande non valide.'}];
  const reader=request.body?.getReader();if(!reader)return [400,{error:'Demande non valide.'}];
  let body='',bytes=0;
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>256)return [400,{error:'Demande non valide.'}];body+=Buffer.from(value).toString('utf8');}
  }finally{reader.releaseLock();}
  let value;try{value=JSON.parse(body);}catch{return [400,{error:'Demande non valide.'}];}
  if(!value||Object.keys(value).length!==1||!Number.isInteger(value.intervalHours)||value.intervalHours<1||value.intervalHours>168)return [400,{error:'Intervalle de 1 à 168 heures attendu.'}];
  if(!fresh(await current()))return denied();
  return [200,await service.configure(value)];
 }
 const report=route.kind==='latest'?await service.latest():await service.getRun(route.id);
 if(!await current())return denied();
 if(!report)return [404,{error:'Revue introuvable.'}];
 return [200,route.kind==='pdf'?reportPdf(report):report];
}
module.exports={reviewRoute,runReviewRoute};
