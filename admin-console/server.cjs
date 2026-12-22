'use strict';
const {reviewRoute,runReviewRoute}=require('./interval-review-routes.cjs');
const {aiRoute,runAiRoute}=require('./ai-routes.cjs');
const {routeControl}=require('./control-pilot.cjs');
const {createPrivateOperations,routeFor}=require('./private-operations.cjs');

const headers = {
 'Content-Type': 'application/json; charset=utf-8',
 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
 'Referrer-Policy': 'no-referrer',
};
const response=(status,value)=>new Response(JSON.stringify(value),{status,headers});
const denied=()=>response(403,{error:'Accès non autorisé.'});

async function authorizeAdmin({request,verifySession,findAdminGrant,now=Date.now}){
 const session=await verifySession(request);
 if(!session||typeof session.uid!=='string'||!session.uid||session.revoked!==false||session.mfaVerified!==true)return null;
 const grant=await findAdminGrant(session.uid);
 if(grant?.uid!==session.uid||grant.active!==true||grant.role!=='super-admin'||!Array.isArray(grant.capabilities))return null;
 const verifiedAt=now();
 if(grant.expiresAt!=null&&(!Number.isFinite(grant.expiresAt)||grant.expiresAt<=verifiedAt))return null;
 if(session.expiresAt!=null&&(!Number.isFinite(session.expiresAt)||session.expiresAt<=verifiedAt))return null;
 const scopes=new Set(grant.capabilities);
 return {uid:session.uid,sessionId:session.sessionId,authAt:session.authAt,has:id=>scopes.has(id),verifiedAt,endsAt:Math.min(grant.expiresAt??Infinity,session.expiresAt??Infinity)};
}

function createAdminHandler({verifySession,findAdminGrant,functions={},ticketStore,auditStore,sessionOrigin,diagnosticsPdf,aiKeys,reviewService,controlPilot,now=Date.now}={}) {
 if(typeof verifySession!=='function'||typeof findAdminGrant!=='function')throw new TypeError('Vérification serveur et registre d’habilitations obligatoires.');
 const operations=createPrivateOperations({ticketStore,auditStore,sessionOrigin,now});
 const verify=request=>authorizeAdmin({request,verifySession,findAdminGrant,now});
 return async function handle(request) {
  try {
   const url=new URL(request.url),path=url.pathname,operation=routeFor(path),keyOperation=aiRoute(path),review=reviewRoute(path),control=routeControl(path);
   if(!keyOperation&&!review&&request.method!==(control?.method??operation?.method??'GET'))return response(405,{error:'Méthode non autorisée.'});
   // Seule une identité revérifiée par le serveur détermine l’auteur d’une action.
   const session=await verify(request);
   if(!session)return denied();
   if(review){
    const [status,data]=await runReviewRoute({request,url,route:review,session,verify,service:reviewService,origin:sessionOrigin,now});
    if(Buffer.isBuffer(data))return new Response(data,{status,headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="FramManager-revue.pdf"'}});
    return response(status,data);
   }
   if(control){
    if(!controlPilot)return denied();
    try{return response(200,await controlPilot.run({route:control,request,url,session,verify,origin:sessionOrigin}));}catch(e){return response([400,401,403,404,405,409,413].includes(e.status)?e.status:503,{error:'Opération indisponible ou refusée.'});}
   }
   if(keyOperation){
    const [status,data]=await runAiRoute({request,url,route:keyOperation,session,verify,service:aiKeys,origin:sessionOrigin,now});
    return status===204?new Response(null,{status,headers}):response(status,data);
   }
   if(path==='/api/admin/diagnostics/report'){
    if(!session.has('diagnostics')||typeof diagnosticsPdf!=='function')return denied();
    if(url.search)return response(400,{error:'Demande non valide.'});
    const data=await diagnosticsPdf();
    if(data===null)return response(404,{error:'Aucun diagnostic récent disponible.'});
    const current=await verify(request);
    if(!current||current.uid!==session.uid||!current.has('diagnostics'))return denied();
    if(!Buffer.isBuffer(data)||data.length>2000000)throw new Error('Rapport invalide.');
    return new Response(data,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="FramManager-diagnostic.pdf"'}});
   }
   if(operation){
    const [status,result]=await operations.run(request,url,operation,{...session,stillAuthorized:async scopes=>{
     const current=await verify(request);
     return !!current&&current.uid===session.uid&&scopes.every(id=>current.has(id));
    }});
    return response(status,result);
   }
   const can=(id)=>Object.hasOwn(functions,id)&&session.has(id);
   if(path==='/api/admin/session'){
    const capabilities=new Set(Object.keys(functions).filter(can));
    if(reviewService&&session.has('reviews')){capabilities.add('reviews');if(sessionOrigin&&session.has('reviews.write'))capabilities.add('reviews.write');}
    for(const id of controlPilot?.available??[])if(session.has(id))capabilities.add(id);
    if(aiKeys&&session.has('ai.keys')){
     capabilities.add('ai.keys');
     if(sessionOrigin&&session.has('ai.keys.write'))capabilities.add('ai.keys.write');
    }
    for(const id of operations.available){
     if(session.has(id)&&(!id.startsWith('tickets.')||session.has('tickets')))capabilities.add(id==='audit'?'audit.events':id);
    }
    return response(200,{capabilities:[...capabilities],...(Number.isFinite(session.endsAt)?{validForMs:session.endsAt-session.verifiedAt}:{})});
   }
   const match=/^\/api\/admin\/([a-z][a-z0-9-]{0,59})$/.exec(path);
   if(!match)return response(404,{error:'Page introuvable.'});
   const id=match[1];
   if(!can(id)||typeof functions[id]!=='function')return denied();
   const result=await functions[id]({uid:session.uid});
   if(!Array.isArray(result?.rows)||result.rows.length>100)throw new Error('Projection invalide.');
   const rows=result.rows.map(({label,value})=>{
    if(typeof label!=='string'||label.length>160||
       !((typeof value==='string'&&value.length<=500)||Number.isFinite(value)))throw new Error('Ligne invalide.');
    return {label,value};
   });
   return response(200,{data:{rows,...(result.available===false?{available:false}:{})}});
  }catch {
   return response(503,{error:'Console temporairement indisponible.'});
  }
 };
}
module.exports={createAdminHandler,authorizeAdmin};
