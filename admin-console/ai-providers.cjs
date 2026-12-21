'use strict';
const GEMINI='https://generativelanguage.googleapis.com/v1beta';
const GROK='https://api.grok.com/v1';
const CEREBRAS='https://api.cerebras.ai/v1';
const PROVIDERS=Object.freeze(['gemini','grok','cerebras']);
const MODEL=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const KEY=/^[!#-~]{12,1024}$/;
const safeKey=k=>typeof k==='string'&&KEY.test(k)&&!/[\s"\\]/.test(k);
const diagnosticError=(status=502)=>Object.assign(new Error('Le fournisseur IA est indisponible pour cette demande.'),{status});
function modelId(provider,id){return provider==='gemini'&&typeof id==='string'?id.replace(/^models\//,''):id;}
const textOutputId=id=>typeof id==='string'&&MODEL.test(id)&&!/(?:^|[-_.])(?:image|audio|voice|speech|tts|embed(?:ding)?|realtime|live|video|transcribe|moderation|search|rerank)(?:[-_.]|$)/i.test(id);
async function responseJson(response,max) {
 if(!response.ok){void response.body?.cancel().catch(()=>{});throw diagnosticError(response.status===429?429:502);}
 if(Number(response.headers.get('Content-Length'))>max)throw diagnosticError();
 const reader=response.body?.getReader();
 if(!reader)throw diagnosticError();
 let size=0;const chunks=[];
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>max){void reader.cancel().catch(()=>{});throw diagnosticError();}
   chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks,size).toString('utf8'));
 }finally{reader.releaseLock();}
}
function providerTransport(fetchImpl=globalThis.fetch){
 async function request(url,provider,key,{body,max=512000,signal}={}){
  if(!safeKey(key)||!PROVIDERS.includes(provider))throw diagnosticError();
  const headers={Accept:'application/json',...(provider==='gemini'?{'x-goog-api-key':key}:{Authorization:'Bearer '+key}),
    ...(body?{'Content-Type':'application/json'}:{})};
  try{
   const timeout=AbortSignal.timeout(body?25000:10000);
   const response=await fetchImpl(url,{method:body?'POST':'GET',headers,redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,...(body?{body:JSON.stringify(body)}:{})});
   return await responseJson(response,max);
  }catch(err){throw diagnosticError(err?.status===429?429:502);}
 }
 async function list(provider,key){
  const results=new Set();
  if(provider==='gemini'){
   let next='';
   for(let page=0;page<4;page++){
    const params=new URLSearchParams({pageSize:'100',...(next?{pageToken:next}:{})});
    const data=await request(GEMINI+'/models?'+params,provider,key);
    if(data.models!==undefined&&!Array.isArray(data.models))throw diagnosticError();
    for(const item of data.models??[]){
     const id=modelId(provider,item?.name);
     if(textOutputId(id)&&Array.isArray(item.supportedGenerationMethods)&&item.supportedGenerationMethods.includes('generateContent'))results.add(id);
    }
    if(!data.nextPageToken||typeof data.nextPageToken!=='string'||data.nextPageToken.length>1200||data.nextPageToken===next)break;
    next=data.nextPageToken;
   }
  }else{
   if(!['grok','cerebras'].includes(provider))throw diagnosticError();
   const data=await request(provider==='grok'?GROK+'/language-models':CEREBRAS+'/models',provider,key);
   const rows=provider==='grok'?data.models:data.data;
   if(!Array.isArray(rows))throw diagnosticError();
   for(const row of rows){
    if(textOutputId(row?.id)&&(!Array.isArray(row.output_modalities)||row.output_modalities.includes('text')))results.add(row.id);
   }
  }
  return Array.from(results).sort().slice(0,240).map(id=>({id,label:id}));
 }
 async function generate({provider,key,model,system,input,signal}){
  if(!textOutputId(model)||typeof system!=='string'||system.length>5000||typeof input!=='string'||input.length>10000)throw diagnosticError();
  let text;
  if(provider==='gemini'){
   const reply=await request(GEMINI+'/models/'+encodeURIComponent(model)+':generateContent',provider,key,{signal,max:50000,body:{
    systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:input}]}],
    generationConfig:{responseMimeType:'application/json',maxOutputTokens:900}
   }});
   const choice=reply?.candidates?.[0];
   if(choice?.finishReason&&choice.finishReason!=='STOP')throw diagnosticError();
   const texts=choice?.content?.parts;
   text=Array.isArray(texts)?texts.filter(x=>x?.thought!==true&&typeof x?.text==='string').map(x=>x.text).join(''):null;
  }else if(provider==='grok'||provider==='cerebras'){
   const reply=await request((provider==='grok'?GROK:CEREBRAS)+'/chat/completions',provider,key,{signal,max:55000,body:{
    model,messages:[{role:'system',content:system},{role:'user',content:input}],max_completion_tokens:900,
    response_format:{type:'json_object'},stream:false
   }});
   const choice=reply?.choices?.[0];
   if(choice?.finish_reason&&choice.finish_reason!=='stop')throw diagnosticError();
   text=choice?.message?.content;
  }else throw diagnosticError();
  if(typeof text!=='string'||!text||text.length>12000)throw diagnosticError();
  try{return JSON.parse(text);}catch{throw diagnosticError();}
 }
 return {list,generate};
}
module.exports={providerTransport,PROVIDERS,safeKey,textOutputId};
