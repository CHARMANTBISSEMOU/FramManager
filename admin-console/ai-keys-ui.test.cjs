'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),http=require('node:http');
const {startServer}=require('./local.cjs');

class Element {
 constructor(tag){this.tag=tag;this.textContent='';this.value='';this.children=[];this.hidden=false;this.handlers={};this.attributes={};}
 append(...nodes){this.children.push(...nodes);if(this.tag==='select'&&this.children.length===nodes.length)this.value=this.children[0]?.value??'';}
 replaceChildren(...nodes){this.children=[...nodes];}
 addEventListener(name,fn){this.handlers[name]=fn;}
 setAttribute(name,value){this.attributes[name]=value;}
 fire(name){if(!this.disabled)return this.handlers[name]?.({preventDefault(){}});}
}
const traverse=(node,fn)=>{if(fn(node))return node;for(const child of node.children){const x=traverse(child,fn);if(x)return x;}};
const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('État de l’interface attendu introuvable.');};
const sample='FICTIONAL-console-key-not-a-provider-secret';
const leakedFixture='DO-NOT-RENDER-unapproved-response-field';
async function pilot(run){
 const statics=startServer(), calls=[], records=[], state={caps:['ai.keys','ai.keys.write','settings'],deny:false,holdAdd:false,releaseAdd:null,holdList:false,releaseList:null};
 let lastId=0;
 const json=(res,status,payload)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(payload===undefined?'':JSON.stringify(payload));};
 const server=http.createServer(async(req,res)=>{
  const path=new URL(req.url,'http://test.invalid').pathname;
  if(path==='/api/admin/session')return json(res,200,{capabilities:state.caps,validForMs:120000});
  if(path==='/api/admin/settings')return json(res,200,{data:{rows:[]}});
  if(!path.startsWith('/api/admin/ai/keys')){statics.emit('request',req,res);return;}
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=raw?JSON.parse(raw):null;
  calls.push({method:req.method,path,body});
  if(state.deny)return json(res,403,{error:leakedFixture});
  if(path==='/api/admin/ai/keys'&&req.method==='GET'){
   if(state.holdList)await new Promise(r=>{state.releaseList=r;});
   return json(res,200,{keys:records.map(row=>({...row,unexpectedSecret:leakedFixture}))});
  }
  if(path==='/api/admin/ai/keys'&&req.method==='POST'){
   if(state.holdAdd)await new Promise(r=>{state.releaseAdd=r;});
   const {provider,label}=body;
   const key={id:'key'+(++lastId),provider,label,active:false};
   records.push(key);return json(res,201,{key});
  }
  const [,id,action]=path.match(/\/api\/admin\/ai\/keys\/([a-z0-9]+)(?:\/(test|activation|model))?/i)??[];
  const key=records.find(k=>k.id===id);
  if(!key)return json(res,404,{});
  if(action==='test'){key.lastTestAt=1760000000000;key.lastTestStatus='ok';return json(res,200,{models:[{id:'models/flash',label:'Flash'},{id:'models/pro',label:'Pro'}],testedAt:key.lastTestAt});}
  if(action==='activation'){key.active=body.active;return json(res,200,{key});}
  if(action==='model'){key.model=body.model;return json(res,200,{key});}
  if(req.method==='DELETE'){records.splice(records.indexOf(key),1);return json(res,204);}
  return json(res,405,{});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 try{
  const debugFetch=(path,opts)=>{assert.ok(path.startsWith('/api/admin/'));assert.ok(!path.includes(sample));return fetch(url+path,opts);};
  const html=await (await fetch(url+'/')).text();
  assert.match(html,/src="\/ai-keys.js"/);
  const items=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>Object.assign(new Element('static'),{id:m[1]}));
  const roots=items.filter(i=>!['ai-keys-title','ai-keys-status','ai-keys-controls','ai-keys-list'].includes(i.id));
  items.find(x=>x.id==='ai-keys').append(...items.filter(i=>['ai-keys-title','ai-keys-status','ai-keys-controls','ai-keys-list'].includes(i.id)));
  const getId=id=>{for(const node of roots){const hit=traverse(node,x=>x.id===id);if(hit)return hit;}};
  const listeners={},doc={hidden:false,documentElement:{dataset:{}},getElementById:getId,createElement:tag=>new Element(tag),
   addEventListener:(name,cb)=>{listeners[name]=cb;},dispatchEvent:event=>listeners[event.type]?.(event)};
  const ctx=vm.createContext({document:doc,window:{addEventListener(){}},Event,performance,fetch:debugFetch,setTimeout:()=>1,clearTimeout(){}});
  Object.defineProperty(ctx,'localStorage',{get:()=>assert.fail('Accès inattendu à localStorage.')});
  Object.defineProperty(ctx,'sessionStorage',{get:()=>assert.fail('Accès inattendu à sessionStorage.')});
  for(const path of ['/ai-keys.js','/admin.js']){
   const response=await fetch(url+path);assert.equal(response.status,200);
   vm.runInContext(await response.text(),ctx);
  }
  const find=(id,text)=>traverse(getId(id),node=>node.textContent===text);
  const form=holder=>traverse(getId(holder),node=>node.tag==='form');
  await until(()=>!getId('areas').hidden);
  await run({getId,find,form,state,calls,records,roots,doc,listeners});
 }finally{state.releaseAdd?.();state.releaseList?.();server.closeAllConnections();await new Promise(r=>server.close(r));}
}

test('Accueil réel → clés IA : ajout répété, secret effacé, test manuel, modèle borné, activation, suppression',()=>pilot(async({getId,find,form,state,calls,roots})=>{
 find('areas','Clés IA').fire('click');await until(()=>getId('ai-key-provider'));
 assert.equal(getId('ai-key-secret').type,'password');
 const submit=(provider,label)=>{
  const secret=getId('ai-key-secret');
  getId('ai-key-provider').value=provider;getId('ai-key-label').value=label;secret.value=sample;
  form('ai-keys-controls').fire('submit');
  assert.equal(secret.value,'');assert.doesNotMatch(JSON.stringify(roots),new RegExp(sample));
 };
 state.holdAdd=true;submit('gemini','Analyse longue');
 await until(()=>state.releaseAdd);assert.equal(calls[1].body.apiKey,sample);
 assert.equal(calls.filter(c=>c.path.endsWith('/test')).length,0);
 state.holdAdd=false;state.releaseAdd();
 await until(()=>find('ai-keys-list','Analyse longue'));
 submit('gemini','Deuxième Gemini');await until(()=>find('ai-keys-list','Deuxième Gemini'));
 // Pas de slot fixe par fournisseur, ni de test ou de génération à l’ajout.
 assert.equal(calls.filter(c=>c.path.endsWith('/test')).length,0);
 assert.doesNotMatch(JSON.stringify(roots),new RegExp(leakedFixture));
 find('ai-keys-list','Tester la clé').fire('click');
 await until(()=>getId('ai-key-model-key1'));
 assert.equal(calls.find(c=>c.path.endsWith('/test')).body,null);
 getId('ai-key-model-key1').value='model-forged';
 form('ai-keys-list').fire('submit');assert.equal(calls.filter(c=>c.path.endsWith('/model')).length,0);
 getId('ai-key-model-key1').value='models/pro';form('ai-keys-list').fire('submit');
 await until(()=>find('ai-keys-list','Modèle sélectionné : models/pro'));
 find('ai-keys-list','Activer').fire('click');await until(()=>find('ai-keys-list','Gemini · Active'));
 find('ai-keys-list','Supprimer').fire('click');
 assert.equal(calls.filter(c=>c.method==='DELETE').length,0);
 find('ai-keys-list','Confirmer la suppression').fire('click');
 await until(()=>!find('ai-keys-list','Analyse longue')&&find('ai-keys-list','Deuxième Gemini'));
 assert.deepEqual(calls.find(c=>c.method==='DELETE'),{method:'DELETE',path:'/api/admin/ai/keys/key1',body:null});
}));

test('Lecture seule, sortie et révocation masquent le formulaire et les données',()=>pilot(async({getId,find,form,state,calls,doc,listeners,records})=>{
 records.push({id:'key1',provider:'grok',label:'Essai sans écriture',active:false});
 state.caps=['ai.keys','settings'];
 doc.hidden=true;listeners.visibilitychange();doc.hidden=false;listeners.visibilitychange();
 await until(()=>!getId('areas').hidden);
 find('areas','Clés IA').fire('click');await until(()=>find('ai-keys-list','Essai sans écriture'));
 assert.equal(form('ai-keys-controls'),undefined);assert.equal(find('ai-keys-list','Tester la clé'),undefined);
 assert.ok(calls.every(c=>c.method==='GET'));
 find('areas','Réglages appliqués').fire('click');assert.equal(getId('ai-keys').hidden,true);
 assert.equal(getId('ai-keys-list').children.length,0);
 state.deny=true;find('areas','Clés IA').fire('click');
 await until(()=>getId('areas').hidden);
 assert.equal(getId('ai-keys').hidden,true);
 assert.match(getId('status').textContent,/deuxième facteur/);
}));

test('Une réponse tardive n’affiche pas les clés après fermeture de la rubrique',()=>pilot(async({getId,find,state,records})=>{
 records.push({id:'key1',provider:'cerebras',label:'Seulement après autorisation',active:false});
 state.holdList=true;find('areas','Clés IA').fire('click');await until(()=>state.releaseList);
 find('areas','Réglages appliqués').fire('click');
 state.holdList=false;state.releaseList();
 await until(()=>getId('detail-title').textContent==='Réglages appliqués');
 await new Promise(setImmediate);
 assert.equal(getId('ai-keys').hidden,true);
 assert.equal(getId('ai-keys-list').children.length,0);
}));
