'use strict';
const ID=/^[-_a-zA-Z0-9]{1,128}$/;
const MID=/^[a-f0-9]{32}$/;
const PDF_MAX=480*1024;
const PDF_PER_DAY=5;
const safeName=require('./model.cjs').safePdfName;
const int=integerValue=>({integerValue:String(integerValue)});
const pdfData=(name,base64,size)=>{
 if(typeof name!=='string'||name!==safeName(name)||name.length>120||!name.endsWith('.pdf')||!Number.isSafeInteger(size)||size<5||size>PDF_MAX||typeof base64!=='string'||base64.length>Math.ceil(PDF_MAX/3)*4||base64.length%4!==0||!/^JVBERi0/.test(base64)||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)||base64.length*3/4-(base64.endsWith('==')?2:base64.endsWith('=')?1:0)!==size)throw Error('PDF invalide ou supérieur à 480 Kio.');
 return {name,base64,size};
};
const sf=stringValue=>({stringValue}),str=(doc,k)=>doc?.fields?.[k]?.stringValue;
const docId=doc=>doc?.name?.split('/').at(-1);
function createNativeChat({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof auth?.getSessionVersion!=='function'||typeof auth?.getIdToken!=='function')throw Error('Chat partagé indisponible.');
 if(emulatorOrigin&&!/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2):\d{2,5}$/.test(emulatorOrigin))throw Error('Adresse de recette invalide.');
 const doc='projects/'+projectId+'/databases/(default)/documents',root=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+doc;
 function active(s){return auth.getCurrentUser()?.uid===s.uid&&auth.getCurrentUser()?.emailVerified===true&&auth.getSessionVersion()===s.epoch;}
 async function identity(){
  const uid=auth.getCurrentUser()?.uid,s={uid,epoch:auth.getSessionVersion()};
  if(!ID.test(uid??'')||!active(s))throw Error('Connectez-vous avec une adresse confirmée.');
  const token=await auth.getIdToken();if(!token||!active(s))throw Error('Session fermée.');return {...s,token};
 }
 function check(s){if(!active(s))throw Error('Session fermée.');}
 async function req(s,path,{body,missing=false,denyAsMissing=false}={}){
  check(s);const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),15000);
  try{
   const r=await fetchImpl(root+path,{method:body?'POST':'GET',redirect:'error',headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},signal:ac.signal,...(body?{body:JSON.stringify(body)}:{})});
   check(s);
   if((missing&&r.status===404)||(denyAsMissing&&r.status===403))return null;
   if(!r.ok)throw Object.assign(Error('Conversation indisponible, accès refusé ou débit limité. Réessayez dans quelques secondes.'),{status:r.status});
   const d=await r.json();check(s);return d;
  }finally{clearTimeout(timer);}
 }
 const query=(s,path,col,limit,orderBy)=>req(s,path+':runQuery',{body:{structuredQuery:{from:[{collectionId:col}],limit,...(orderBy?{orderBy}: {})}}});
 const room=org=>{if(!ID.test(org??''))throw Error('Conversation indisponible.');return '/organisations/'+org+'/conversations/company';};
 function msg(d){
  const id=docId(d),uid=str(d,'senderUid'),label=str(d,'senderLabel'),text=str(d,'text'),at=d?.fields?.createdAt?.timestampValue;
  if(!MID.test(id??'')||!ID.test(uid??'')||typeof label!=='string'||label.length>80||!Number.isFinite(Date.parse(at)))return null;
  if(str(d,'kind')==='pdf'){
   const name=str(d,'fileName'),size=Number(d?.fields?.fileBytes?.integerValue);
   if(typeof name!=='string'||name!==safeName(name)||!Number.isSafeInteger(size)||size<5||size>PDF_MAX)return null;
   return {id,uid,label,at,kind:'pdf',name,size};
  }
  if(typeof text!=='string'||text.length>2000)return null;
  return {id,uid,label,text,at};
 }
 async function rooms(){
  const s=await identity(),rows=await query(s,'/users/'+s.uid,'chatRooms',20);
  const ids=(rows??[]).map(x=>docId(x.document)).filter(x=>ID.test(x??''));
  const result=await Promise.all(ids.map(async id=>{
   const d=await req(s,room(id),{missing:true,denyAsMissing:true});
   const label=str(d,'nativeChatTitle');
   return d&&typeof label==='string'&&label.length>=1&&label.length<=120?{id,label,...(d.fields?.nativeChatPdfEnabled?.booleanValue===true?{pdfEnabled:true}:{})}:null;
  }));
  check(s);return result.filter(Boolean);
 }
 async function messages(org){
  const s=await identity();
  const rows=await query(s,room(org),'messages',40,[{field:{fieldPath:'createdAt'},direction:'DESCENDING'},{field:{fieldPath:'__name__'},direction:'DESCENDING'}]);
  return (rows??[]).map(x=>msg(x.document)).filter(Boolean).reverse();
 }
 const create=(path,fields,field,unique)=>({update:{name:doc+path,fields},...(unique?{currentDocument:{exists:false}}:{}),updateTransforms:[{fieldPath:field,setToServerValue:'REQUEST_TIME'}]});
 async function send(org,id,text){
  const s=await identity(),p=room(org);
  if(!MID.test(id??'')||typeof text!=='string'||!text.trim()||text.trim().length>2000)throw Error('Message invalide.');
  text=text.trim();
  const member=await req(s,'/organisations/'+org+'/members/'+s.uid),label=str(member,'chatLabel');
  if(typeof label!=='string'||!label||label.length>80)throw Error('Profil partagé indisponible.');

  try{
   await req(s,':commit',{body:{writes:[
    create(p+'/messages/'+id,{senderUid:sf(s.uid),senderLabel:sf(label),text:sf(text)},'createdAt',true),
    create(p+'/nativeChatRate/'+s.uid,{messageId:sf(id)},'sentAt',false)
   ]}});
  }catch(error){
   // No blind retry: verify exactly the same immutable message ID and text.
   check(s);const prior=msg(await req(s,p+'/messages/'+id,{missing:true}).catch(()=>null));
   check(s);if(!prior||prior.kind==='pdf'||prior.uid!==s.uid||prior.text!==text)throw error;
  }
  check(s);return id;
 }
 async function pdfDocument(s,org,id){
  if(!MID.test(id??''))throw Error('Document indisponible.');
  const p=room(org),message=msg(await req(s,p+'/messages/'+id));
  if(message?.kind!=='pdf')throw Error('Document indisponible.');
  const attachment=await req(s,p+'/nativeChatFiles/'+id);
  if(str(attachment,'senderUid')!==message.uid||str(attachment,'fileName')!==message.name||
     Number(attachment?.fields?.fileBytes?.integerValue)!==message.size)throw Error('Document incomplet.');
  check(s);
  return {...pdfData(message.name,attachment?.fields?.data?.bytesValue,message.size),uid:message.uid};
 }
 async function readPdf(org,id){
  const s=await identity(),result=await pdfDocument(s,org,id);check(s);return result;
 }
 async function sendPdf(org,id,input){
  const s=await identity(),p=room(org),file=pdfData(input?.name,input?.base64,input?.size);
  if(!MID.test(id??''))throw Error('Document invalide.');
  const docRoom=await req(s,p);
  if(docRoom?.fields?.nativeChatPdfEnabled?.booleanValue!==true)throw Error('Le partage PDF en ligne n’est pas activé pour cette entreprise.');
  const old=await req(s,p+'/messages/'+id,{missing:true});
  if(old){
   const prior=await pdfDocument(s,org,id);if(prior.uid===s.uid&&prior.name===file.name&&prior.size===file.size&&prior.base64===file.base64)return id;
   throw Error('Cet identifiant de document correspond à un autre envoi.');
  }
  const member=await req(s,'/organisations/'+org+'/members/'+s.uid),label=str(member,'chatLabel');
  if(typeof label!=='string'||!label||label.length>80)throw Error('Profil partagé indisponible.');
  const ratePath=p+'/nativeChatFileRate/'+s.uid,priorRate=await req(s,ratePath,{missing:true});
  const day=new Date().toISOString().slice(0,10),previousDay=priorRate?.fields?.day?.timestampValue?.slice(0,10);
  const count=previousDay===day?Number(priorRate.fields.count?.integerValue)+1:1;
  if(!Number.isSafeInteger(count)||count>PDF_PER_DAY)throw Error('Limite gratuite : cinq PDF par jour et par membre de cette entreprise.');
  const metadata={fileName:sf(file.name),fileBytes:int(file.size)};
  try{
   await req(s,':commit',{body:{writes:[
    create(p+'/messages/'+id,{senderUid:sf(s.uid),senderLabel:sf(label),kind:sf('pdf'),...metadata},'createdAt',true),
    create(p+'/nativeChatFiles/'+id,{senderUid:sf(s.uid),...metadata,data:{bytesValue:file.base64}},'createdAt',true),
    create(p+'/nativeChatRate/'+s.uid,{messageId:sf(id)},'sentAt',false),
    create(ratePath,{messageId:sf(id),day:{timestampValue:day+'T00:00:00Z'},count:int(count)},'sentAt',false)
   ]}});
  }catch(error){
   check(s);const prior=await pdfDocument(s,org,id).catch(()=>null);check(s);
   if(!prior||prior.uid!==s.uid||prior.name!==file.name||prior.size!==file.size||prior.base64!==file.base64)throw error;
  }
  check(s);return id;
 }
 return {rooms,messages,send,readPdf,sendPdf};
}
module.exports={createNativeChat,pdfData,PDF_MAX,PDF_PER_DAY};
