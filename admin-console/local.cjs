'use strict';
const http=require('node:http'), fs=require('node:fs/promises'), fsSync=require('node:fs'), path=require('node:path');
const {Readable}=require('node:stream');
const {aiHasBody}=require('./ai-routes.cjs');
const {routeControl}=require('./control-pilot.cjs');
const {needsAdminBody}=require('./private-operations.cjs');
const {createAdminHandler}=require('./server.cjs');
const {createFirebaseAdapter}=require('./firebase-adapter.cjs');
const staticFiles=new Map([['/control.js',['control.js','text/javascript']],['/ai-keys.js',['ai-keys.js','text/javascript']],['/activity-chart.js',['activity-chart.js','text/javascript']],['/admin/activity-chart.js',['activity-chart.js','text/javascript']],['/activity-chart.css',['activity-chart.css','text/css']],['/admin/activity-chart.css',['activity-chart.css','text/css']],['/private-admin.js',['private-admin.js','text/javascript']],['/',['index.html','text/html']],['/admin/',['index.html','text/html']],['/admin.js',['admin.js','text/javascript']],['/admin/admin.js',['admin.js','text/javascript']],['/admin.css',['admin.css','text/css']],['/admin/admin.css',['admin.css','text/css']]]);
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
const publicBundle=path.join(__dirname,'public','admin-login.bundle.js');
const loginSecurity={...security,'Content-Security-Policy':security['Content-Security-Policy'].replace("connect-src 'self'","connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com")};
function startServer({adminApi,adminLogin,notificationApi=adminApi?.notificationApi,moduleLinkApi=adminApi?.moduleLinkApi,nativeAiApi=adminApi?.nativeAiApi}={}){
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
   if(url.pathname==='/v1/module-link-requests'||url.pathname==='/v1/module-link-requests/destinations'||/^\/v1\/organisations\/[^/]+\/module-link-requests(?:\/|$)/.test(url.pathname)){
    if(typeof moduleLinkApi!=='function'){res.writeHead(503,{...security,Connection:'close'});res.end();return;}
    const hasBody=req.method==='POST';
    const request=new Request('http://localhost'+url.pathname+url.search,{
     method:req.method,headers:req.headers,...(hasBody?{body:Readable.toWeb(req),duplex:'half'}:{})
    });
    const r=await moduleLinkApi(request),responseHeaders=Object.fromEntries(r.headers);
    if(hasBody&&!req.readableEnded)responseHeaders.Connection='close';
    res.writeHead(r.status,{...security,...responseHeaders});res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   if(url.pathname.startsWith('/v1/me/notification-')){
    if(typeof notificationApi!=='function'){res.writeHead(503,security);res.end();return;}
    const hasBody=req.method==='PUT';
    const request=new Request('http://localhost'+url.pathname+url.search,{
     method:req.method,headers:req.headers,...(hasBody?{body:Readable.toWeb(req),duplex:'half'}:{})
    });
    const r=await notificationApi(request),responseHeaders=Object.fromEntries(r.headers);
    if(hasBody&&!req.readableEnded)responseHeaders.Connection='close';
    res.writeHead(r.status,responseHeaders);res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   if(url.pathname==='/v1/admin-native/ai/keys'||url.pathname.startsWith('/v1/admin-native/ai/keys/')){
    if(typeof nativeAiApi!=='function'){res.writeHead(503,{...security,Connection:'close'});res.end();return;}
    const hasBody=req.method==='POST';
    const request=new Request('http://localhost'+url.pathname+url.search,{method:req.method,headers:req.headers,...(hasBody?{body:Readable.toWeb(req),duplex:'half'}:{})});
    const r=await nativeAiApi(request),headers=Object.fromEntries(r.headers);
    if(hasBody&&!req.readableEnded)headers.Connection='close';
    res.writeHead(r.status,{...security,...headers});res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   if(url.pathname.startsWith('/api/admin/')){
    const hasBody=req.method==='POST'&&(routeControl(url.pathname)?.method==='POST'||needsAdminBody(url.pathname)||aiHasBody(url.pathname,req.method)||url.pathname==='/api/admin/reviews/settings');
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
 const credential=applicationDefault();
 const app=initializeApp({credential,projectId:env.FRAM_ADMIN_FIREBASE_PROJECT_ID},'frammanager-admin');
 const db=getFirestore(app),auth=getAuth(app);
 const push=env.FRAM_SUPPORT_PUSH==='on'?require('./push-runtime.cjs').createPushRuntime({db,auth,env}):null;
 const ticketStore=env.FRAM_ADMIN_SUPPORT==='on'?require('./support-store.cjs').createSupportStore(db,{queueReply:push?require('./support-push.cjs').queueSupportAlert:undefined}):undefined;
 const auditStore=ticketStore?{list:ticketStore.listAudit}:undefined;
 const diagnostics=env.FRAM_ADMIN_DIAGNOSTICS==='on'?require('./support-diagnostics.cjs').createDiagnosticsReport(db):undefined;
 const aiKeys=env.FRAM_ADMIN_AI_KEYS==='on'?require('./ai-runtime.cjs').configuredAi({env,db,credential}).keys:undefined;
 const reviewService=env.FRAM_ADMIN_PERIODIC_REVIEW==='on'?require('./interval-review.cjs').createIntervalReview({store:require('./interval-review.cjs').firestoreReviewStore(db)}):undefined;
 const controlPilot=env.FRAM_ADMIN_CONTROL_READ==='on'?require('./control-pilot.cjs').createControlPilot({projectionStore:require('./control-pilot.cjs').firestoreProjectionStore(db)}):undefined;
 const handle=createFirebaseAdapter({auth,db,aiKeys,reviewService,controlPilot,sessionOrigin:env.FRAM_ADMIN_SESSION_ORIGIN,ticketStore,auditStore,diagnostics});
 if(push)handle.notificationApi=push.handle;
 if(aiKeys&&env.FRAM_ADMIN_NATIVE_AI==='on')handle.nativeAiApi=require('./native-ai-routes.cjs').createNativeAiHandler({auth,db,service:aiKeys,enabled:true});
 if(env.FRAM_WORKSPACE_LINKS==='on')handle.moduleLinkApi=require('./module-link-runtime.cjs').createModuleLinkRuntime({db,auth,env});
 return handle;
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
function bindFromEnv(env){
 if(env.FRAM_ADMIN_BIND===undefined)return env.K_SERVICE?'0.0.0.0':'127.0.0.1';
 if(env.FRAM_ADMIN_BIND==='127.0.0.1')return env.FRAM_ADMIN_BIND;
 if(env.FRAM_ADMIN_BIND!=='0.0.0.0'||env.FRAM_ADMIN_MODE!=='firebase')throw Error('Adresse d’écoute non autorisée.');
 let u;try{u=new URL(env.FRAM_ADMIN_SESSION_ORIGIN);}catch{}
 if(u?.protocol!=='https:'||u.origin!==env.FRAM_ADMIN_SESSION_ORIGIN)throw Error('Frontal HTTPS exact requis.');
 return env.FRAM_ADMIN_BIND;
}
if(require.main===module) {
 const port=Number(process.env.PORT??8080);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Port local invalide.');
 const adminLogin=loginConfigFromEnv(process.env);
 const bind=bindFromEnv(process.env);
 startServer({adminApi:adapterFromEnv(process.env),adminLogin}).listen(port,bind,()=>console.log('Console FramManager en écoute.'));
}
module.exports={startServer,adapterFromEnv,loginConfigFromEnv,bindFromEnv};
