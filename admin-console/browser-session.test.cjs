'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm');
const {startServer}=require('./local.cjs');
const {createFirebaseAdapter,cookieName}=require('./firebase-adapter.cjs');
const now=1760000000000, origin='https://admin.example.invalid', cookie='fixture.member';
const token={uid:'fixture',auth_time:now/1000,exp:now/1000+900,frammanagerGlobalAdmin:true,firebase:{sign_in_second_factor:'totp'}};
const grant={uid:token.uid,role:'super-admin',active:true,expiresAt:{toMillis:()=>now+700000},capabilities:['activity']};
class Element {
 constructor(){this.hidden=true;this.children=[];this.textContent='';this.handlers={};}
 replaceChildren(){this.children=[];}
 append(...children){this.children.push(...children);}
 get childElementCount(){return this.children.length;}
 addEventListener(type,fn){this.handlers[type]=fn;}
 click(){return this.handlers.click?.();}
}
async function waitFor(check){for(let n=0;n<100;n++){if(check())return;await new Promise(r=>setTimeout(r,5));}assert.fail('État de l’interface attendu absent.');}
test('HTTP réel + DOM simulé : retour onglet, expiration et déconnexion effacent les indicateurs',async()=>{
 let revoked=false, holdMetric, pauseMetric=false, rejectLogout=false, projected=0, logoutCount=0;
 const auth={verifySessionCookie:async key=>{assert.equal(key,cookie);if(revoked)throw Error();return token;},verifyIdToken:async()=>token,createSessionCookie:async()=>cookie};
 const db={collection:name=>({doc:id=>({get:async()=>{
  if(name==='frammanagerAdminGrants')return {data:()=>grant};
  assert.equal(id,'activity'); projected++;
  if(pauseMetric)await new Promise(r=>{holdMetric=r;});
  return {data:()=>({active24h:3,signIns24h:0})};
 }})})};
 const api=createFirebaseAdapter({auth,db,sessionOrigin:origin,now:()=>now});
 const server=startServer({adminApi:req=>{
  if(new URL(req.url).pathname.endsWith('/logout')){
   ++logoutCount;
   if(rejectLogout)return new Response(null,{status:503});
  }
  return api(req);
 }});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const entry=await fetch(base+'/admin/');
  assert.equal(entry.status,200);
  const html=await entry.text();
  const source=await (await fetch(new URL(html.match(/<script src="((?:\/admin\/|\/)?admin[.]js)"/)[1],base+'/admin/'))).text();
  async function newPage(){
   const nodes=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
   const listeners={}, windowListeners={};let timer, waitMs, revision=0, metricArrived=false;
   const document={hidden:false,documentElement:{dataset:{}},getElementById:id=>nodes[id],createElement:()=>new Element(),
    addEventListener:(k,v)=>{listeners[k]=v;},dispatchEvent:event=>listeners[event.type]?.(event)};
   const fetchWithCookie=async(path,options)=>{
    const response=await fetch(base+path,{...options,headers:{cookie:cookieName+'='+cookie,origin}});
    if(response.status===204&&path.endsWith('/logout')){
     assert.equal(response.headers.get('set-cookie'),cookieName+'=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict');
    }
    if(path.endsWith('/activity')){
     const copy=new Response(await response.text(),{status:response.status,headers:response.headers});
     metricArrived=true;return copy;
    }
    return response;
   };
   await vm.runInNewContext(source,{document,Event,window:{addEventListener:(k,v)=>{windowListeners[k]=v;}},fetch:fetchWithCookie,
    performance:{now:()=>0},setTimeout:(fn,ms)=>{timer=fn;waitMs=ms;return ++revision;},
    clearTimeout:()=>{timer=undefined;}});
   await waitFor(()=>nodes.areas.children.length>0);
   async function show(){nodes.areas.children[0].click();await waitFor(()=>!nodes.details.hidden);assert.equal(nodes.rows.children[1].textContent,'3');}
   return {nodes,show,metricArrived:()=>metricArrived,expiry:()=>{assert.equal(waitMs,700000);timer();},visibility:hidden=>{document.hidden=hidden;listeners.visibilitychange();}};
  }
  const p=await newPage();
  await p.show();
  p.visibility(true);assert.equal(p.nodes.rows.childElementCount,0);
  revoked=true;p.visibility(false);
  await waitFor(()=>/réservé/.test(p.nodes.status.textContent));
  assert.equal(p.nodes.areas.hidden,true);
  revoked=false;
  const e=await newPage();await e.show();e.expiry();
  assert.equal(e.nodes.rows.childElementCount,0);assert.match(e.nodes.status.textContent,/expiré/);
  const l=await newPage();pauseMetric=true;l.nodes.areas.children[0].click();await waitFor(()=>holdMetric);
  rejectLogout=true;await l.nodes.logout.click();
  assert.equal(l.nodes.areas.hidden,true);assert.match(l.nodes.status.textContent,/non confirmée/);
  assert.equal(l.nodes.logout.hidden,false);
  l.visibility(true);l.visibility(false);
  assert.equal(l.nodes.areas.hidden,true);
  rejectLogout=false;await l.nodes.logout.click();
  holdMetric();holdMetric=undefined;
  await waitFor(l.metricArrived);
  await new Promise(setImmediate);
  assert.equal(l.nodes.rows.childElementCount,0);assert.match(l.nodes.status.textContent,/êtes déconnecté/);
  assert.equal(l.nodes.logout.hidden,true);assert.equal(logoutCount,2);assert.equal(projected,3);
 }finally{holdMetric?.();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
