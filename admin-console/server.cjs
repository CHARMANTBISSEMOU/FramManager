'use strict';

const headers = {
 'Content-Type': 'application/json; charset=utf-8',
 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
 'Referrer-Policy': 'no-referrer',
};
const response=(status,value)=>new Response(JSON.stringify(value),{status,headers});
const denied=()=>response(403,{error:'Accès non autorisé.'});

function createAdminHandler({verifySession,findAdminGrant,functions={},now=Date.now}={}) {
 if(typeof verifySession!=='function'||typeof findAdminGrant!=='function')throw new TypeError('Vérification serveur et registre d’habilitations obligatoires.');
 return async function handle(request) {
  try {
   const path=new URL(request.url).pathname;
   if(request.method!=='GET')return response(405,{error:'Méthode non autorisée.'});
   // Les seules entrées d'identité sont celles de la session vérifiée par le serveur.
   const session=await verifySession(request);
   if(!session||typeof session.uid!=='string'||!session.uid||session.revoked!==false||session.mfaVerified!==true)return denied();
   const grant=await findAdminGrant(session.uid);
   if(grant?.uid!==session.uid||grant.active!==true||grant.role!=='super-admin'||!Array.isArray(grant.capabilities))return denied();
   const verifiedAt=now();
   if(grant.expiresAt!=null&&(!Number.isFinite(grant.expiresAt)||grant.expiresAt<=verifiedAt))return denied();
   if(session.expiresAt!=null&&(!Number.isFinite(session.expiresAt)||session.expiresAt<=verifiedAt))return denied();
   const can=(id)=>Object.hasOwn(functions,id)&&grant.capabilities.includes(id);
   if(path==='/api/admin/session'){
    const endsAt=Math.min(grant.expiresAt??Infinity,session.expiresAt??Infinity);
    return response(200,{capabilities:Object.keys(functions).filter(can),...(Number.isFinite(endsAt)?{validForMs:endsAt-verifiedAt}:{})});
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
module.exports={createAdminHandler};
