'use strict';
const {createRelayDecryptor}=require('./relay-crypto.cjs');
const {readConfig,payloadValid,readResult}=require('../mobile/features/support/spark-auto-ai.cjs');
const sf=stringValue=>({stringValue}),iv=n=>({integerValue:String(n)});
const hour=3600000;
async function analyse({client,adminUid,report,privatePem,projectId,now=Date.now,fetchImpl=globalThis.fetch}){
 if(!privatePem||!report||!report.events||!report.complete)return {status:!report?.events?'no-signal':'not-enabled-or-incomplete'};
 const root='/frammanagerSparkScheduledAi/'+adminUid;
 const path=root+'/windows/'+report.end;
 if(await client.call(path,null,true))return {status:'already-reserved'};
 const configPath='/frammanagerSparkAiConfig/'+adminUid,configDoc=await client.call(configPath,null,true),cfg=readConfig(configDoc);
 if(!cfg?.enabled||cfg.updatedAt>=report.end)return {status:'not-enabled'};
 const decrypt=createRelayDecryptor({privatePem,projectId}),p=decrypt.open(cfg.box,adminUid,cfg.configId);
 if(!payloadValid(p))throw Error('Configuration IA invalide.');
 // Hard cap one attempt per UTC day; no automatic provider retry.
 const day=Math.floor(now()/(24*hour))*24*hour,dayPath=root+'/days/'+day;
 if(await client.call(dayPath,null,true))return {status:'daily-cap'};
 const claims={end:iv(report.end),day:iv(day),configId:sf(cfg.configId),stage:sf('claimed')};
 const create=(name,fields)=>({update:{name:client.doc+name,fields},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]});
 await client.call(':commit',{writes:[create(path,claims),create(dayPath,{end:iv(report.end),configId:sf(cfg.configId)})]});
 let answer='',stage='failed';
 try{
  const confirm=readConfig(await client.call(configPath,null,true));
  if(!confirm?.enabled||confirm.configId!==cfg.configId)throw Error('Révocation.');
  const system='Analyse technique en français. Seuls des compteurs de symptômes sont fournis : ne conclus jamais à une cause certaine, ne prétends pas que le système fonctionne intégralement. Donne des hypothèses, vérifications concrètes, et priorités. N’invente aucun utilisateur ou événement.';
  const input=JSON.stringify({groupes:report.groups.map(({code,count})=>({signal:code,nombre:count})),lectureComplete:report.complete});
  const gem=p.provider==='gemini';
  const url=gem?'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(p.model)+':generateContent':(p.provider==='grok'?'https://api.x.ai/v1':'https://api.cerebras.ai/v1')+'/chat/completions';
  const body=gem?{systemInstruction:{parts:[{text:system}]},contents:[{parts:[{text:input}]}],generationConfig:{maxOutputTokens:800}}:{model:p.model,messages:[{role:'system',content:system},{role:'user',content:input}],max_completion_tokens:800,stream:false};
  const res=await fetchImpl(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',...(gem?{'x-goog-api-key':p.key}:{Authorization:'Bearer '+p.key})},body:JSON.stringify(body)});
  if(!res.ok)throw Error('Fournisseur non confirmé.');
  const data=await res.json();const value=gem?data.candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text??'').join(''):data.choices?.[0]?.message?.content;
  if(typeof value!=='string'||!value.trim()||value.length>5500||value.includes(p.key))throw Error('Réponse non confirmée.');
  answer=value.trim();stage='analysed';
 }catch{ /* A failed or uncertain request is never retried. */ }
 await client.call(':commit',{writes:[{update:{name:client.doc+path,fields:{stage:sf(stage),answer:sf(answer)}},updateMask:{fieldPaths:['stage','answer']},updateTransforms:[{fieldPath:'finishedAt',setToServerValue:'REQUEST_TIME'}]}]});
 const r=readResult(await client.call(path),report.end);if(r?.stage!==stage)throw Error('Résultat non confirmé.');
 return {status:stage};
}
module.exports={analyse};
