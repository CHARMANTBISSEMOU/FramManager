'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {once}=require('node:events');
const {providerTransport}=require('./ai-providers.cjs');
const {createSecretVault}=require('./ai-secret-manager.cjs');
const {createAiKeys}=require('./ai-keys.cjs');
const {createIncidentJob}=require('./ai-runtime.cjs');
const {createAdminHandler}=require('./server.cjs');
const {startServer}=require('./local.cjs');
const sample='synthetic-Credential-0123';
const json=(value,status=200)=>Response.json(value,{status});
const ids=['a'.repeat(32),'b'.repeat(32)];
function services({clock=Date.now}={}){
 const secrets=new Map(),rows=new Map(),audits=[];
 let index=0;
 const store={
  list:async()=>[...rows.values()],get:async id=>rows.get(id),
  reserve:async(row,a)=>{audits.push(a);rows.set(row.id,row);},
  mutate:async(id,a,handler)=>{audits.push(a);const v=handler(rows.get(id));rows.set(id,v);return v;},
  remove:async(id,a)=>{audits.push(a);rows.delete(id);}
 };
 const vault={put:async(id,key)=>{secrets.set(id,key);},read:async id=>secrets.get(id),remove:async id=>secrets.delete(id)};
 const transport={list:async()=>[{id:'gpt-oss-120b'}]};
 return {secrets,rows,audits,keys:createAiKeys({store,vault,transport,now:clock,newId:()=>ids[index++]})};
}
test('catalogues avec formes officielles, clés seulement dans les en-têtes et aucune inférence au test',async()=>{
 const calls=[];
 const t=providerTransport(async(url,init)=>{
  const target=new URL(url);
  calls.push({host:target.host,path:target.pathname});
  assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert(!url.includes(sample));
  if(target.host==='generativelanguage.googleapis.com'){
   assert.equal(init.headers['x-goog-api-key'],sample);
   if(target.searchParams.get('pageToken')==='p')return json({models:[{name:'models/gemini-3.5-flash-lite',supportedGenerationMethods:['generateContent']}]});
   return json({nextPageToken:'p',models:[{name:'models/gemini-3.8-flash',supportedGenerationMethods:['generateContent']},{name:'models/gemini-tts',supportedGenerationMethods:['generateContent']},{name:'models/only-count',supportedGenerationMethods:['countTokens']}]});
  }
  assert.equal(init.headers.Authorization,'Bearer '+sample);
  if(target.host==='api.grok.com')return json({models:[{id:'grok-4.7',output_modalities:['text']},{id:'grok-imagine-video',output_modalities:['video']}]});
  if(target.host==='api.cerebras.ai')return json({data:[{id:'gpt-oss-120b'}]});
  throw new Error('unexpected host');
 });
 const pick=items=>items.map(x=>x.id);
 assert.deepEqual(pick(await t.list('gemini',sample)),['gemini-3.5-flash-lite','gemini-3.8-flash']);
 assert.deepEqual(pick(await t.list('grok',sample)),['grok-4.7']);
 assert.deepEqual(pick(await t.list('cerebras',sample)),['gpt-oss-120b']);
 assert.equal(calls.length,4);
});
test('plafond d’inférence et aucune relance ni fuite sur HTTP 429',async()=>{
 let calls=0;
 const t=providerTransport(async(url,opts)=>{
  ++calls;
  const body=JSON.parse(opts.body);
  assert.equal(new URL(url).host,'api.grok.com');
  assert.equal(body.max_completion_tokens,900);
  assert.equal(body.response_format.type,'json_object');
  assert.equal('tools' in body,false);
  assert(!JSON.stringify(body).includes(sample));
  return json({message:sample},429);
 });
 await assert.rejects(t.generate({provider:'grok',key:sample,model:'grok-4.7',system:'system',input:'{}'}),e=>e.status===429&&!e.message.includes(sample));
 assert.equal(calls,1);
});
test('coffre : projet isolé, secret seulement dans le body addVersion ou réponse interne',async()=>{
 let remote;
 const calls=[];
 const v=createSecretVault({projectId:'demo-vault',getAccessToken:async()=>({access_token:'emulator-access-only'}),fetchImpl:async(url,options)=>{
  assert(url.startsWith('https://secretmanager.googleapis.com/v1/projects/demo-vault/'));
  assert(!url.includes(sample));assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer emulator-access-only');
  calls.push(options.method);
  if(url.includes(':addVersion'))remote=JSON.parse(options.body).payload.data;
  else assert(!options.body?.includes(sample));
  if(url.endsWith(':access'))return json({payload:{data:remote}});
  return json({});
 }});
 await v.put(ids[0],sample);assert.equal(await v.read(ids[0]),sample);await v.remove(ids[0]);
 assert.deepEqual(calls,['POST','POST','GET','DELETE']);
 await assert.rejects(v.read('../autre'));
});
test('vrai HTTP: ajout de plusieurs clés, scopes et réauthentification, catalogue, sélection, activation et suppression sans restitution',async()=>{
 const now=Date.now();let authAt=now, permissions=['ai.keys','ai.keys.write'];
 const {keys,secrets,rows,audits}=services();
 const origin='https://recette.example.invalid';
 const app=createAdminHandler({verifySession:r=>r.headers.get('cookie')==='fixture=present'?{uid:'admin',mfaVerified:true,revoked:false,authAt,expiresAt:now+60000}:null,
  findAdminGrant:()=>({uid:'admin',active:true,role:'super-admin',capabilities:permissions}),aiKeys:keys,sessionOrigin:origin,now:()=>now});
 const server=startServer({adminApi:app});server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+'/api/admin/ai/keys';
 async function call(method='GET',suffix='',body,{cookie='fixture=present',from=origin}={}){
  const r=await fetch(url+suffix,{method,headers:{cookie,origin:from,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const raw=await r.text();assert(!raw.includes(sample));assert.equal(r.headers.get('cache-control'),'no-store');
  return [r.status,raw?JSON.parse(raw):null];
 }
 try{
  const input={provider:'cerebras',label:'Clé principale',apiKey:sample};
  assert.equal((await call('GET','',null,{cookie:''}))[0],403);
  assert.equal((await call('POST','',input,{from:'https://elsewhere.example.invalid'}))[0],403);
  authAt=now-300001;assert.equal((await call('POST','',input))[0],403);
  authAt=now;permissions=['ai.keys'];assert.equal((await call('POST','',input))[0],403);
  permissions=['ai.keys','ai.keys.write'];
  assert.equal((await call('POST','',input))[0],201);
  assert.equal((await call('POST','',{...input,label:'Clé secours'}))[0],201);
  assert.equal((await call())[1].keys.length,2);assert.equal(secrets.size,2);
  assert.equal((await call('POST','/'+ids[0]+'/activation',{active:true}))[0],409);
  assert.equal((await call('POST','/'+ids[0]+'/model',{model:'gpt-oss-120b'}))[0],409);
  assert.deepEqual((await call('POST','/'+ids[0]+'/test'))[1].models,[{id:'gpt-oss-120b',label:'gpt-oss-120b'}]);
  assert.equal((await call('POST','/'+ids[0]+'/test'))[0],429);
  assert.equal((await call('POST','/'+ids[0]+'/model',{model:'external'}))[0],409);
  assert.equal((await call('POST','/'+ids[0]+'/model',{model:'gpt-oss-120b'}))[0],200);
  assert.equal((await call('POST','/'+ids[0]+'/activation',{active:true}))[1].key.active,true);
  assert.equal((await call('DELETE','/'+ids[0]))[0],204);
  assert.equal((await call())[1].keys.length,1);
  assert.equal(secrets.has(ids[0]),false);
  assert(!JSON.stringify([...rows,...audits]).includes(sample));
 }finally{await new Promise(r=>server.close(r));}
});
test('job borné : agrégat anonyme, fenêtre unique, données hors contrat rejetées',async()=>{
 const current=Date.now(), at=current-1000;
 let source={generatedAt:{toMillis:()=>at},rows:Array.from({length:4},()=>({event:'sync-conflict',surface:'mobile',release:'preview'}))};
 let output,reserved=false,generated=0;
 const docs={summary:{get:async()=>({data:()=>source})},analysis:{}};
 const db={collection:()=>({doc:id=>docs[id]}),runTransaction:fn=>fn({get:async()=>({data:()=>output}),set:(_,value)=>{output=value;}})};
 const env={FRAM_ADMIN_AI_ANALYSIS:'on',FRAM_ADMIN_AI_ANALYSIS_KEY_ID:ids[0]};
 const ai={store:{reserveInference:async(_key,{windowEnd})=>{assert.equal(windowEnd,at);if(reserved)return false;reserved=true;return true;}},
  keys:{useForAnalysis:(_id,fn)=>fn({provider:'gemini',key:sample,model:'gemini-3.5-flash-lite'})},
  transport:{generate:async({input})=>{generated++;assert(!input.includes(sample));assert.deepEqual(JSON.parse(input).signals,[{event:'sync-conflict',surface:'mobile',release:'preview',count:4}]);return {version:1,hypotheses:[{event:'sync-conflict',surface:'mobile',release:'preview',code:'concurrent-update'}]};}}
 };
 const job=createIncidentJob({env,db,ai,now:()=>current});
 assert.deepEqual(await job.run(),{status:'analyse',count:1});
 assert.equal(output.incidents[0].hypothesis.code,'concurrent-update');
 assert.equal((await job.run()).status,'temporise');
 assert.equal(generated,1);
 source={...source,rows:[{...source.rows[0],ownerUid:'private'}]};
 await assert.rejects(job.run());
 assert.equal(generated,1);
 assert.equal(createIncidentJob({env:{},db,ai}),null);
});
