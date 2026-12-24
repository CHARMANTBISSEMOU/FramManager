'use strict';
// Owner-entered credentials stay in the separate device secure store, never in
// backupVaults or Firebase. No background or paid fallback requests.
const {PROVIDERS,ID,MODEL,labelOk,secretOk}=require('./native-ai.cjs');
const {newId}=require('./support.cjs');
const roots={gemini:'https://generativelanguage.googleapis.com/v1beta',grok:'https://api.x.ai/v1',cerebras:'https://api.cerebras.ai/v1'};
const textModel=s=>MODEL.test(s??'')&&!/(?:^|[-_.])(?:image|audio|voice|speech|tts|embed(?:ding)?|realtime|live|video|transcribe|moderation|search|rerank)(?:[-_.]|$)/i.test(s);
function createLocalAdminAi({store,authorize,fetchImpl=globalThis.fetch,makeId=newId}){
 let tail=Promise.resolve();
 const run=fn=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;};
 async function context(){
  const uid=await authorize();
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(uid??''))throw Object.assign(Error('Accès aux clés IA non autorisé.'),{code:'auth'});
  const base='frammanager.admin.ai.'+uid+'.',raw=await store.read(base+'index');
  const ids=raw?JSON.parse(raw):[];
  if(!Array.isArray(ids)||ids.some(x=>!ID.test(x))||new Set(ids).size!==ids.length)throw Error('Coffre de clés illisible.');
  const get=async id=>{
   if(!ID.test(id??'')||!ids.includes(id))throw Error('Clé introuvable.');
   const r=JSON.parse(await store.read(base+id));
   if(!r||r.id!==id||!PROVIDERS.includes(r.provider)||!labelOk(r.label)||!secretOk(r.key))throw Error('Coffre de clés illisible.');
   return r;
  };
  return {uid,base,ids,get,save:r=>store.write(base+r.id,JSON.stringify(r)),index:()=>store.write(base+'index',JSON.stringify(ids))};
 }
 const meta=r=>({id:r.id,provider:r.provider,label:r.label,active:!!r.active,model:r.model??null,lastTestStatus:r.lastTestStatus??null,purposes:r.purpose==='incidents'?['incidents']:[]});
 async function request(r,path,body){
  if(!PROVIDERS.includes(r.provider)||!secretOk(r.key))throw Error('Clé invalide.');
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),20000);
  try{
   const response=await fetchImpl(roots[r.provider]+path,{method:body?'POST':'GET',redirect:'error',signal:ac.signal,
    headers:{Accept:'application/json',...(r.provider==='gemini'?{'x-goog-api-key':r.key}:{Authorization:'Bearer '+r.key}),...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
   if(!response.ok)throw Error(response.status===429?'Quota ou limite du fournisseur atteint.':'Le fournisseur n’a pas confirmé la requête.');
   const data=await response.json();return data;
  }finally{clearTimeout(timer);}
 }
 const aiList=()=>run(async()=>{const c=await context();return Promise.all(c.ids.map(async id=>meta(await c.get(id))));});
 const aiAdd=(provider,label,key)=>run(async()=>{
  if(!PROVIDERS.includes(provider)||!labelOk(label)||!secretOk(key)||label.includes(key))throw Error('Fournisseur, libellé ou clé invalide.');
  const c=await context(),id=makeId();if(!ID.test(id)||c.ids.includes(id))throw Error('Identifiant invalide.');
  await c.save({id,provider,label,key,active:false,model:null,lastTestStatus:null,models:[],purpose:null});
  c.ids.push(id);try{await c.index();}catch(e){await store.clear(c.base+id).catch(()=>{});throw e;}
 });
 const aiTest=id=>run(async()=>{
  const c=await context(),r=await c.get(id),models=new Set();
  try{
   if(r.provider==='gemini'){
    let next='';for(let p=0;p<4;p++){
     const d=await request(r,'/models?pageSize=100'+(next?'&pageToken='+encodeURIComponent(next):''));
     for(const row of d.models??[]){const model=row.name?.replace(/^models\//,'');if(textModel(model)&&row.supportedGenerationMethods?.includes('generateContent'))models.add(model);}
     if(typeof d.nextPageToken!=='string'||!d.nextPageToken||d.nextPageToken===next)break;next=d.nextPageToken;
    }
   }else{
    const d=await request(r,r.provider==='grok'?'/language-models':'/models');
    for(const row of d.models??d.data??[])if(textModel(row.id)&&(!Array.isArray(row.output_modalities)||row.output_modalities.includes('text')))models.add(row.id);
   }
   r.models=[...models].sort().slice(0,240);
   if(!r.models.length)throw Error('Aucun modèle texte disponible pour cette clé.');
   r.lastTestStatus='ok';if(r.model&&!r.models.includes(r.model)){r.model=null;r.active=false;}
   await c.save(r);return r.models;
  }catch(e){r.lastTestStatus='failed';r.active=false;await c.save(r);throw Error(e.message||'Test non confirmé.');}
 });
 const aiModel=(id,model)=>run(async()=>{const c=await context(),r=await c.get(id);if(r.lastTestStatus!=='ok'||!r.models.includes(model))throw Error('Testez la clé puis choisissez un modèle disponible.');r.model=model;await c.save(r);});
 const aiActivate=(id,active)=>run(async()=>{const c=await context(),r=await c.get(id);if(typeof active!=='boolean'||active&&(!r.model||r.lastTestStatus!=='ok'))throw Error('Modèle non vérifié.');r.active=active;await c.save(r);});
 const aiPurpose=(id,purpose)=>run(async()=>{const c=await context(),r=await c.get(id);if(purpose!=='incidents'||!r.active)throw Error('Affectation non disponible.');for(const other of c.ids){const x=await c.get(other);if(other!==id&&x.purpose==='incidents'){x.purpose=null;await c.save(x);}}r.purpose=purpose;await c.save(r);});
 const aiRemove=id=>run(async()=>{const c=await context();await c.get(id);c.ids.splice(c.ids.indexOf(id),1);await c.index();await store.clear(c.base+id);});
 const prepareAutomatic=(uid,pem,projectId,configId,random)=>run(async()=>{
  const c=await context();if(c.uid!==uid)throw Error('Compte administrateur modifié.');
  for(const id of c.ids){const r=await c.get(id);if(r.active&&r.purpose==='incidents'&&r.lastTestStatus==='ok'){
   const payload={provider:r.provider,model:r.model,key:r.key,freeConfirmed:true};
   if(!require('./spark-auto-ai.cjs').payloadValid(payload))throw Error('Modèle non vérifié.');
   return require('./relay-envelope.cjs').seal({pem,projectId,uid,requestId:configId,payload,random});
  }}
  throw Error('Affectez d’abord une clé testée à la revue des incidents.');
 });
 const ask=(report,question)=>run(async()=>{
  const c=await context();let r=null;for(const id of c.ids){const x=await c.get(id);if(x.active&&x.purpose==='incidents'){r=x;break;}}
  if(!r||!textModel(r.model))throw Error('Affectez une clé testée à la revue des incidents.');
  if(typeof question!=='string'||!question.trim()||question.length>1000)throw Error('Question invalide.');
  // Whitelisted aggregates only. Never send UIDs, names, reports, chats or raw logs.
  const {codes}=require('./spark-review.cjs');
  const groups=(report?.groups??[]).filter(g=>Object.hasOwn(codes,g.code)&&Number.isInteger(g.count)&&g.count>0&&g.count<=3000).map(g=>({signal:g.code,nombre:g.count}));
  if(!groups.length)throw Error('Aucun signal technique à analyser.');
  const system='Vous analysez uniquement des compteurs de symptômes techniques. Ne concluez jamais à une cause certaine ou à une absence de panne. Donnez des hypothèses et des vérifications concrètes, sans inventer de données.';
  const input=JSON.stringify({groupes:groups,lectureLimitee:!report.complete,question:question.trim()});
  let answer;
  if(r.provider==='gemini'){
   const d=await request(r,'/models/'+encodeURIComponent(r.model)+':generateContent',{systemInstruction:{parts:[{text:system}]},contents:[{parts:[{text:input}]}],generationConfig:{maxOutputTokens:800}});
   answer=d.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('');
  }else{
   const d=await request(r,'/chat/completions',{model:r.model,messages:[{role:'system',content:system},{role:'user',content:input}],max_completion_tokens:800,stream:false});
   answer=d.choices?.[0]?.message?.content;
  }
  if(typeof answer!=='string'||!answer.trim()||answer.length>10000||answer.includes(r.key))throw Error('Réponse IA non confirmée.');
  return answer.trim();
 });
 return {aiList,aiAdd,aiTest,aiModel,aiActivate,aiPurpose,aiRemove,ask,prepareAutomatic};
}
module.exports={createLocalAdminAi};
