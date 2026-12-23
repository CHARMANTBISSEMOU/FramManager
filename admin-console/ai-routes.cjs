'use strict';
const {idOk}=require('./ai-keys.cjs');
const PATH='/api/admin/ai/keys';
const allowedMethods=new Set(['GET','POST','DELETE']);
const MAX_BODY=4096;
const MAX_MFA=5*60000;
const publicError=(status,error)=>[status,{error}];
const invalid=()=>publicError(400,'Demande non valide.');
const denied=()=>publicError(403,'Accès non autorisé. Une vérification récente est nécessaire.');
function aiRoute(path){
 if(path===PATH)return {operation:'collection',methods:['GET','POST']};
 const m=/^\/api\/admin\/ai\/keys\/([a-f0-9]{32})(?:\/(test|activation|model|purpose))?$/.exec(path);
 if(!m||!idOk(m[1]))return null;
 return {id:m[1],operation:m[2]??'delete',methods:m[2]?['POST']:['DELETE']};
}
function aiHasBody(path,method){
 const r=aiRoute(path);
 return method==='POST'&&!!r&&['collection','activation','model','purpose'].includes(r.operation);
}
async function payload(request,keys){
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))return null;
 const len=request.headers.get('content-length');
 if(len&&(!/^\d+$/.test(len)||Number(len)>MAX_BODY))return null;
 const read=request.body?.getReader();if(!read)return null;
 let n=0;const chunks=[];
 try{
  for(;;){
   const {done,value}=await read.read();if(done)break;
   n+=value.byteLength;if(n>MAX_BODY)return null;
   chunks.push(Buffer.from(value));
  }
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k)))return null;
  return value;
 }catch{return null;}
 finally{read.releaseLock();}
}
const fresh=(session,now)=>Number.isSafeInteger(session?.authAt)&&now-session.authAt>=0&&now-session.authAt<=MAX_MFA;
async function runAiRoute({request,url,route,session,verify,service,origin,now,nativeBearer=false}){
 if(!allowedMethods.has(request.method)||!route.methods.includes(request.method))return publicError(405,'Méthode non autorisée.');
 if(url.search)return invalid();
 if(!service||!session?.has('ai.keys'))return denied();
 try{
  if(request.method==='GET'){const data=await service.list();const current=await verify(request);if(!current||current.uid!==session.uid||!current.has('ai.keys'))return denied();return [200,data];}
  if(!session.has('ai.keys.write')||(!nativeBearer&&(!origin||request.headers.get('origin')!==origin))||!fresh(session,now()))return denied();
  const keys={collection:['provider','label','apiKey'],activation:['active'],model:['model'],purpose:['purpose']}[route.operation];
  const body=keys?await payload(request,keys):null;
  if(keys&&!body)return invalid();
  const current=await verify(request);
  if(!current||current.uid!==session.uid||!current.has('ai.keys')||!current.has('ai.keys.write')||!fresh(current,now()))return denied();
  switch(route.operation){
   case 'collection':return [201,await service.add(body,session.uid)];
   case 'test':return [200,await service.test(route.id,session.uid)];
   case 'activation':return [200,await service.activate(route.id,body.active,session.uid)];
   case 'model':return [200,await service.selectModel(route.id,body.model,session.uid)];
   case 'purpose':return [200,await service.assignPurpose(route.id,body.purpose,session.uid)];
   case 'delete':await service.remove(route.id,session.uid);return [204,null];
   default:return invalid();
  }
 }catch(error){
  // Never serialize thrown messages, response bodies, credentials or stacks.
  const messages={400:'Valeur non valide.',403:'Accès non autorisé.',404:'Clé introuvable.',409:'Vérifiez la clé et choisissez dans son catalogue.',429:'Limite atteinte. Réessayez plus tard.',502:'Le fournisseur n’a pas confirmé la clé ou le catalogue.'};
  const status=Object.hasOwn(messages,error?.status)?Number(error.status):503;
  return publicError(status,messages[status]??'Configuration IA temporairement indisponible.');
 }
}
module.exports={aiRoute,aiHasBody,runAiRoute};
