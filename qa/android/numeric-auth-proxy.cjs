'use strict';
const http=require('node:http'),assert=require('node:assert/strict');
if(process.env.GCLOUD_PROJECT!=='demo-frammanager'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Emulator only');
let refreshes=0,logins=0;
const allowed=new Set(['identitytoolkit.googleapis.com','securetoken.googleapis.com']);
http.createServer(async(req,res)=>{
 try{
  if(req.url==='/health'){res.end(JSON.stringify({refreshes,logins}));return;}
  const service=req.url.split('/')[1];
  assert(allowed.has(service)&&req.method==='POST');
  const chunks=[];for await(const c of req)chunks.push(c);
  const r=await fetch('http://127.0.0.1:9099'+req.url,{method:'POST',headers:{'Content-Type':req.headers['content-type']??'application/json'},body:Buffer.concat(chunks)});
  const data=await r.json();
  if(r.ok&&service==='securetoken.googleapis.com'){
   const claims=JSON.parse(Buffer.from(data.id_token.split('.')[1],'base64url').toString());
   assert.equal(claims.aud,'demo-frammanager');assert.equal(claims.iss,'https://securetoken.google.com/demo-frammanager');assert.equal(claims.sub,data.user_id);
   // Reproduce the documented real SecureToken shape. Do not fabricate the token itself.
   data.project_id='123456789012';data.expires_in='65';refreshes++;
   console.log('Numeric project response delivered:',refreshes);
  }
  if(r.ok&&req.url.includes('signInWithPassword')){data.expiresIn='65';logins++;console.log('Interactive sign-in:',logins);}
  res.writeHead(r.status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));
 }catch{res.writeHead(500,{'Content-Type':'application/json'});res.end('{"error":{"message":"QA_PROXY_ERROR"}}');console.error('QA auth proxy failed, no token information logged.');}
}).listen(9199,'127.0.0.1',()=>console.log('Numeric-project Auth proxy on loopback only.'));
