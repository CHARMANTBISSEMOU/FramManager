'use strict';
const http=require('node:http'), fs=require('node:fs/promises'), path=require('node:path');
const {createAdminHandler}=require('./server.cjs');
const {createFirebaseAdapter}=require('./firebase-adapter.cjs');
const staticFiles=new Map([['/',['index.html','text/html']],['/admin/',['index.html','text/html']],['/admin.js',['admin.js','text/javascript']],['/admin/admin.js',['admin.js','text/javascript']],['/admin.css',['admin.css','text/css']],['/admin/admin.css',['admin.css','text/css']]]);
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
function startServer({adminApi}={}){
 const handle=adminApi??createAdminHandler({verifySession:()=>null,findAdminGrant:()=>null});
 return http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/admin/')){
    const r=await handle(new Request('http://localhost'+url.pathname+url.search,{method:req.method,headers:req.headers}));
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());return;
   }
   const file=staticFiles.get(url.pathname);
   if(!file||req.method!=='GET'){res.writeHead(file?405:404,security);res.end();return;}
   const content=await fs.readFile(path.join(__dirname,'public',file[0]));
   res.writeHead(200,{...security,'Content-Type':file[1]+'; charset=utf-8'});res.end(content);
  }catch{if(!res.headersSent)res.writeHead(500,security);res.end();}
 });
}
function adapterFromEnv(env){
 if(env.FRAM_ADMIN_MODE===undefined||env.FRAM_ADMIN_MODE==='locked')return undefined;
 if(env.FRAM_ADMIN_MODE!=='firebase'||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(env.FRAM_ADMIN_FIREBASE_PROJECT_ID??''))throw new Error('Configurez explicitement le mode Firebase et son projet.');
 const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
 const app=initializeApp({credential:applicationDefault(),projectId:env.FRAM_ADMIN_FIREBASE_PROJECT_ID},'frammanager-admin');
 return createFirebaseAdapter({auth:getAuth(app),db:getFirestore(app),sessionOrigin:env.FRAM_ADMIN_SESSION_ORIGIN});
}
if(require.main===module) {
 const port=Number(process.env.PORT??8080);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Port local invalide.');
 startServer({adminApi:adapterFromEnv(process.env)}).listen(port,'127.0.0.1',()=>console.log('Console disponible sur http://127.0.0.1:'+port+'/'));
}
module.exports={startServer,adapterFromEnv};
