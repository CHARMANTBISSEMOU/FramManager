'use strict';
const http=require('node:http'), fs=require('node:fs/promises'), fsSync=require('node:fs'), path=require('node:path');
const {Readable}=require('node:stream');
const {needsAdminBody}=require('./private-operations.cjs');
const {createAdminHandler}=require('./server.cjs');
const {createFirebaseAdapter}=require('./firebase-adapter.cjs');
const staticFiles=new Map([['/activity-chart.js',['activity-chart.js','text/javascript']],['/admin/activity-chart.js',['activity-chart.js','text/javascript']],['/activity-chart.css',['activity-chart.css','text/css']],['/admin/activity-chart.css',['activity-chart.css','text/css']],['/private-admin.js',['private-admin.js','text/javascript']],['/',['index.html','text/html']],['/admin/',['index.html','text/html']],['/admin.js',['admin.js','text/javascript']],['/admin/admin.js',['admin.js','text/javascript']],['/admin.css',['admin.css','text/css']],['/admin/admin.css',['admin.css','text/css']]]);
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
const publicBundle=path.join(__dirname,'public','admin-login.bundle.js');
const loginSecurity={...security,'Content-Security-Policy':security['Content-Security-Policy'].replace("connect-src 'self'","connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com")};
function startServer({adminApi,adminLogin}={}){
 if(adminLogin&&!adminApi)throw new Error('L’API serveur est requise pour la connexion MFA.');
 const handle=adminApi??createAdminHandler({verifySession:()=>null,findAdminGrant:()=>null});
 return http.createServer({requestTimeout:20000,headersTimeout:12000,connectionsCheckingInterval:1000},async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/api/admin/login-config'){
    if(!adminLogin||req.method!=='GET'){res.writeHead(adminLogin?405:404,security);res.end();return;}
    res.writeHead(200,{...security,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(adminLogin));return;
   }
   if(url.pathname==='/admin-login.bundle.js'){
    if(!adminLogin||req.method!=='GET'){res.writeHead(adminLogin?405:404,security);res.end();return;}
    const bundle=await fs.readFile(publicBundle);
    res.writeHead(200,{...security,'Content-Type':'text/javascript; charset=utf-8'});res.end(bundle);return;
   }
   if(url.pathname.startsWith('/api/admin/')){
    const hasBody=req.method==='POST'&&needsAdminBody(url.pathname);
    const request=new Request('http://localhost'+url.pathname+url.search,{
     method:req.method,headers:req.headers,...(hasBody?{body:Readable.toWeb(req),duplex:'half'}:{})
    });
    const r=await handle(request);
    const responseHeaders=Object.fromEntries(r.headers);
    // Quand le corps n’a pas été lu intégralement (refus, taille excessive), ne pas réutiliser la connexion.
    if(hasBody&&!req.readableEnded)responseHeaders.Connection='close';
    res.writeHead(r.status,responseHeaders);res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   const file=staticFiles.get(url.pathname);
   if(!file||req.method!=='GET'){res.writeHead(file?405:404,security);res.end();return;}
   let content=await fs.readFile(path.join(__dirname,'public',file[0]));
   const loginPage=Boolean(adminLogin&&file[0]==='index.html');
   if(loginPage)content=content.toString('utf8').replace('<!--ADMIN_LOGIN_MODULE-->','<script type="module" src="/admin-login.bundle.js"></script>');
   res.writeHead(200,{...(loginPage?loginSecurity:security),'Content-Type':file[1]+'; charset=utf-8'});res.end(content);
  }catch{if(!res.headersSent)res.writeHead(500,security);res.end();}
 });
}
function adapterFromEnv(env){
 if(env.FRAM_ADMIN_MODE===undefined||env.FRAM_ADMIN_MODE==='locked')return undefined;
 if(env.FRAM_ADMIN_MODE!=='firebase'||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(env.FRAM_ADMIN_FIREBASE_PROJECT_ID??''))throw new Error('Configurez explicitement le mode Firebase et son projet.');
 const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
 const app=initializeApp({credential:applicationDefault(),projectId:env.FRAM_ADMIN_FIREBASE_PROJECT_ID},'frammanager-admin');
 const db=getFirestore(app);
 const ticketStore=env.FRAM_ADMIN_SUPPORT==='on'?require('./support-store.cjs').createSupportStore(db):undefined;
 const auditStore=ticketStore?{list:ticketStore.listAudit}:undefined;
 const diagnostics=env.FRAM_ADMIN_DIAGNOSTICS==='on'?require('./support-diagnostics.cjs').createDiagnosticsReport(db):undefined;
 return createFirebaseAdapter({auth:getAuth(app),db,sessionOrigin:env.FRAM_ADMIN_SESSION_ORIGIN,ticketStore,auditStore,diagnostics});
}
function loginConfigFromEnv(env,{bundleExists=()=>fsSync.existsSync(publicBundle)}={}){
 if(!env.FRAM_ADMIN_WEB_LOGIN||env.FRAM_ADMIN_WEB_LOGIN==='off')return undefined;
 if(env.FRAM_ADMIN_WEB_LOGIN!=='totp'||env.FRAM_ADMIN_MODE!=='firebase')throw new Error('La connexion web exige le mode Firebase et l’option TOTP explicite.');
 const origin=env.FRAM_ADMIN_SESSION_ORIGIN;
 let url;
 try{url=new URL(origin);}catch{}
 if(url?.protocol!=='https:'||url.origin!==origin)throw new Error('Origine HTTPS exacte requise.');
 const projectId=env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
 const apiKey=env.FRAM_ADMIN_WEB_FIREBASE_API_KEY;
 const appId=env.FRAM_ADMIN_WEB_FIREBASE_APP_ID;
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??'')||
    !/^AIza[0-9A-Za-z_-]{35}$/.test(apiKey??'')||
    !/^1:[0-9]+:web:[0-9a-f]+$/.test(appId??''))throw new Error('Configuration publique Firebase Web incomplète.');
 if(!bundleExists())throw new Error('Compilez le module Web : npm run build:login.');
 return {projectId,apiKey,appId,authDomain:projectId+'.firebaseapp.com'};
}
if(require.main===module) {
 const port=Number(process.env.PORT??8080);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Port local invalide.');
 const adminLogin=loginConfigFromEnv(process.env);
 startServer({adminApi:adapterFromEnv(process.env),adminLogin}).listen(port,'127.0.0.1',()=>console.log('Console disponible sur http://127.0.0.1:'+port+'/'));
}
module.exports={startServer,adapterFromEnv,loginConfigFromEnv};
