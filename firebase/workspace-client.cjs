'use strict';
// Contrat injectable. Aucun SDK, URL, stockage, abonnement ou jeton persistant.
const id=value=>{
 if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw Error('Identifiant invalide.');
 return value;
};
const path=(...parts)=>'/v1/'+parts.join('/');
const org=o=>['organisations',id(o)];
const conversation=(o,c)=>[...org(o),'conversations',id(c)];
const pdfMime='application/pdf';
const maxPDF=10*1024*1024;
function workspaceClient({session,transport}){
 // session() est synchrone et renvoie null ou {uid, generation, authorization}.
 // generation change à chaque connexion/déconnexion, même pour le même UID.
 function call(method,url,{body,operationId,file,download}={}){
  const active=session();
  if(!active?.uid||!Number.isSafeInteger(active.generation)||!active.authorization) throw Error('Connexion Firebase requise.');
  const headers=operationId?{'Idempotency-Key':id(operationId)}:{};
  const {uid,generation,authorization}=active;
  const same=()=>{const now=session();return now?.uid===uid&&now?.generation===generation;};
  return Promise.resolve().then(async()=>{
   if(!same())throw Error('Session modifiée.');
   const result=await transport({method,url,body,headers,authorization,file,download});
   if(!same())throw Error('Session modifiée.');
   return result;
  });
 }
 const get=(...p)=>call('GET',path(...p));
 return Object.freeze({
  listOrganisations:()=>get('me','organisations'),
  listConversations:o=>get(...org(o),'conversations'),
  listMessages:(o,c,cursor=null)=>call('GET',path(...conversation(o,c),'messages')+(cursor?'?cursor='+encodeURIComponent(id(cursor)):'')),
  sendMessage:(o,c,{text='',fileId=null,operationId})=>{
   if(typeof text!=='string'||text.length>4000||(!text.trim()&&!fileId))throw Error('Message invalide.');
   return call('POST',path(...conversation(o,c),'messages'),{operationId:id(operationId),body:{text:text.trim(),...(fileId?{fileId:id(fileId)}:{})}});
  },
  uploadPDF:(o,{conversationId=null,operationId,file})=>{
   if(file?.type!==pdfMime||!Number.isSafeInteger(file.size)||file.size<1||file.size>maxPDF||
      typeof file.name!=='string'||!/^[^/\\\x00-\x1f]{1,115}\.pdf$/i.test(file.name)||!file.body)throw Error('PDF invalide.');
   return call('POST',path(...org(o),'files'),{
    operationId:id(operationId),
    body:{scope:conversationId?'conversation':'organisation',...(conversationId?{conversationId:id(conversationId)}:{})},
    file:{name:file.name,type:pdfMime,size:file.size,body:file.body}
   });
  },
  readPDF:(o,f)=>call('GET',path(...org(o),'files',id(f),'content'),{download:true}),
  listAlerts:()=>get('me','alerts'),
  markAlertRead:(a,operationId)=>call('POST',path('me','alerts',id(a),'read'),{operationId:id(operationId)}),
 });
}
module.exports={workspaceClient};
