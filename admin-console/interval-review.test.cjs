'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createIntervalReview,reportPdf,HOUR}=require('./interval-review.cjs');
const {createAdminHandler}=require('./server.cjs');
function mem(){
 const data=new Map();
 return {data,async runTransaction(fn){
  const next=new Map(data),v=await fn({get:async(k,id)=>structuredClone(next.get(k+'/'+id)),set:(k,id,x)=>next.set(k+'/'+id,structuredClone(x))});
  data.clear();for(const [k,x] of next)data.set(k,x);return v;
 }};
}
const row=(c,event='sync-conflict')=>({id:c.repeat(64),event,surface:'mobile',release:'preview'});
test('whole week, repeated operation dedupe, missing coverage not zero, then durable cursor',async()=>{
 const store=mem();let time=HOUR*500;
 let review=createIntervalReview({store,now:()=>time});
 assert.equal((await review.run()).status,'non-configure');
 await review.configure({intervalHours:168});time+=168*HOUR;
 for(let i=0;i<168;i++)if(i!==110)await review.certify({hour:(500+i)*HOUR,events:i===0?[row('a')]:i===100?[row('b'),row('a')]:[]});
 const incomplete=await review.run();assert.equal(incomplete.coveredHours,167);assert.equal(incomplete.status,'couverture-incomplete');assert.equal(incomplete.summary.total,2);assert.equal((await review.getSettings()).cursor,500*HOUR);
 review=createIntervalReview({store,now:()=>time});
 await review.certify({hour:610*HOUR,events:[]});const done=await review.run();
 assert.equal(done.id,incomplete.id);assert.equal(done.complete,true);assert.equal(done.summary.total,2);assert.equal(done.status,'signaux-a-verifier');
 assert.equal((await review.latest()).id,done.id);assert.equal((await review.run()).status,'pas-encore');assert.match(reportPdf(done).toString(),/168\/168 heures/);
});
test('complete empty coverage only, immutable hours and strict schema',async()=>{
 let time=500*HOUR;const review=createIntervalReview({store:mem(),now:()=>time});
 await review.configure({intervalHours:1});await assert.rejects(review.certify({hour:time,events:[]}));
 time+=HOUR;await assert.rejects(review.certify({hour:time-HOUR,events:[{...row('a'),text:'private'}]}));
 await assert.rejects(review.certify({hour:time-HOUR,events:[row('a'),row('a','pdf-failed')]}));
 const empty={hour:time-HOUR,events:[]};assert.equal(await review.certify(empty),true);assert.equal(await review.certify(empty),false);
 await assert.rejects(review.certify({...empty,events:[row('a')]}));
 assert.equal((await review.run()).status,'aucun-probleme-detecte');
});
test('changing interval preserves the unprocessed start',async()=>{
 let time=HOUR*500;const review=createIntervalReview({store:mem(),now:()=>time});
 await review.configure({intervalHours:24});time+=HOUR*10;
 const a=await review.configure({intervalHours:2});assert.equal(a.cursor,HOUR*500);
 assert.equal((await review.run()).start,HOUR*500);
});
test('private admin route requires verified MFA claim/grant, scoped recent session and origin',async()=>{
 let session={uid:'test',revoked:false,mfaVerified:true,authAt:500*HOUR};
 let grant={uid:'test',active:true,role:'super-admin',capabilities:['reviews','reviews.write']};
 const now=()=>500*HOUR,service=createIntervalReview({store:mem(),now});
 const handle=createAdminHandler({reviewService:service,verifySession:()=>session,findAdminGrant:()=>grant,sessionOrigin:'https://pilot.example',now});
 const post=(origin='https://pilot.example')=>handle(new Request('https://pilot.example/api/admin/reviews/settings',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"intervalHours":168}'}));
 assert.equal((await post('https://wrong.example')).status,403);
 session={...session,mfaVerified:false};assert.equal((await post()).status,403);
 session={...session,mfaVerified:true};grant={...grant,capabilities:['reviews']};assert.equal((await post()).status,403);
 grant={...grant,capabilities:['reviews','reviews.write']};assert.equal((await post()).status,200);
 assert.equal((await service.getSettings()).intervalHours,168);
});
test('HTTP entrypoint receives setting body and exports only authorized PDF',async()=>{
 const {startServer}=require('./local.cjs');
 let time=500*HOUR;
 const service=createIntervalReview({store:mem(),now:()=>time});
 let caps=['reviews','reviews.write'];
 const handler=createAdminHandler({reviewService:service,verifySession:()=>({uid:'test',revoked:false,mfaVerified:true,authAt:time}),findAdminGrant:()=>({uid:'test',active:true,role:'super-admin',capabilities:caps}),sessionOrigin:'https://pilot.example',now:()=>time});
 const server=startServer({adminApi:handler});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const r=await fetch(origin+'/api/admin/reviews/settings',{method:'POST',headers:{origin:'https://pilot.example','content-type':'application/json'},body:'{"intervalHours":1}'});
  assert.equal(r.status,200);
  time+=HOUR;await service.certify({hour:time-HOUR,events:[row('a')]});
  const done=await service.run();
  const latest=await fetch(origin+'/api/admin/reviews/latest');assert.equal((await latest.json()).id,done.id);
  const url=origin+'/api/admin/reviews/'+done.id+'/pdf';
  const pdf=await fetch(url);assert.equal(pdf.status,200);assert.match(await pdf.text(),/^%PDF-1.4/);
  caps=[];assert.equal((await fetch(url)).status,403);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('creator controls in actual admin.js: interval, incomplete status, PDF and clearing on hide',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 class Element{
  constructor(){this.children=[];this.hidden=true;this.textContent='';this.handlers={};}
  append(...a){this.children.push(...a);}
  replaceChildren(){this.children=[];}
  addEventListener(type,fn){this.handlers[type]=fn;}
 }
 const nodes=Object.fromEntries([...fs.readFileSync(require('node:path').join(__dirname,'public/index.html'),'utf8').matchAll(/ id="([^"]+)"/g)].map(x=>[x[1],new Element()]));
 const events={};let interval=168;
 const document={hidden:false,documentElement:{dataset:{}},getElementById:id=>nodes[id],createElement:()=>new Element(),addEventListener:(k,v)=>events[k]=v,dispatchEvent:()=>{}};
 const fetch=async(url,opt)=>{
  if(url.endsWith('/session'))return Response.json({capabilities:['reviews','reviews.write'],validForMs:300000});
  if(url.endsWith('/settings')){
   if(opt.method==='POST')interval=JSON.parse(opt.body).intervalHours;
   return Response.json({intervalHours:interval});
  }
  if(url.endsWith('/latest'))return Response.json({id:'0-3600000',start:0,end:3600000,complete:false,status:'aucun-probleme-detecte',coveredHours:0,expectedHours:1});
  throw Error(url);
 };
 await vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'public/admin.js'),'utf8'),{document,fetch,window:{addEventListener(){}},Event,performance:{now:()=>0},setTimeout:()=>1,clearTimeout:()=>{}});
 const wait=async()=>{for(let i=0;i<10;i++)await new Promise(setImmediate);};
 await wait();
 const b=nodes.areas.children.find(x=>x.textContent==='Revues périodiques');
 assert.ok(b);await b.handlers.click();await wait();
 const controls=nodes['diagnostics-export'];assert.ok(controls.children.some(n=>n.textContent==='Couverture incomplète : conclusion impossible.'));
 const form=controls.children.find(n=>n.children.length===3);
 form.children[1].value='48';await form.handlers.submit({preventDefault(){}});await wait();assert.equal(interval,48);
 assert.ok(controls.children.some(n=>n.href==='/api/admin/reviews/0-3600000/pdf'));
 document.hidden=true;events.visibilitychange();assert.equal(controls.children.length,0);
});
