'use strict';
// Separate bearer-only mobile endpoint. Web cookie endpoints retain their own
// origin and CSRF requirements; never translate a supplied cookie into a bearer.
const {createHash}=require('node:crypto');
const {authorizeAdmin}=require('./server.cjs');
const {aiRoute,runAiRoute}=require('./ai-routes.cjs');
const ROOT='/v1/admin-native/ai/keys';
const response=(status,data)=>new Response(status===204?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
function createNativeAiHandler({auth,db,service,enabled=false,now=Date.now}={}){
 if(!enabled||!service)return null;
 if(typeof auth?.verifyIdToken!=='function'||typeof db?.collection!=='function')throw Error('Administration IA non configurée.');
 async function verifySession(req){
  if(req.headers.has('cookie')||req.headers.has('origin'))return null;
  const bearer=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.get('authorization')??'')?.[1];
  if(!bearer||bearer.length>8192)return null;
  let t;try{t=await auth.verifyIdToken(bearer,true);}catch{return null;}
  const time=now(),at=t?.auth_time*1000,expiresAt=Math.min(t?.exp*1000,at+300000);
  if(!/^[-_A-Za-z0-9]{1,128}$/.test(t?.uid??'')||t.email_verified!==true||t.frammanagerGlobalAdmin!==true||t.firebase?.sign_in_second_factor!=='totp'||!Number.isSafeInteger(t.auth_time)||!Number.isSafeInteger(t.exp)||at>time||expiresAt<=time)return null;
  return {uid:t.uid,sessionId:createHash('sha256').update(bearer).digest('hex'),revoked:false,mfaVerified:true,authAt:at,expiresAt};
 }
 async function findAdminGrant(uid){
  const g=(await db.collection('frammanagerAdminGrants').doc(uid).get()).data();
  const expiresAt=g?.expiresAt?.toMillis?.();
  if(!g||g.uid!==uid||!Number.isSafeInteger(expiresAt)||expiresAt<=now()||!Array.isArray(g.capabilities))return null;
  return {...g,expiresAt,capabilities:g.capabilities.filter(x=>['ai.keys','ai.keys.write'].includes(x))};
 }
 const verify=request=>authorizeAdmin({request,verifySession,findAdminGrant,now});
 return async request=>{
  try{
   const url=new URL(request.url),path=url.pathname;
   const route=path.startsWith(ROOT)?aiRoute('/api/admin/ai/keys'+path.slice(ROOT.length)):null;
   if(!route)return response(404,{error:'Page introuvable.'});
   const session=await verify(request);
   if(!session)return response(403,{error:'Accès non autorisé.'});
   const [status,data]=await runAiRoute({request,url,route,session,verify,service,now,nativeBearer:true});
   return response(status,data);
  }catch{return response(503,{error:'Gestion IA indisponible.'});}
 };
}
module.exports={createNativeAiHandler,ROOT};
