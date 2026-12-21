'use strict';
const groups = {
 activity:'Activité et connexions', organisations:'Entreprises fonctionnelles', users:'Utilisateurs',
 versions:'Versions de l’application', settings:'Réglages appliqués', rules:'Règles d’accès', audit:'Journal administrateur', tickets:'Assistance privée', diagnostics:'Diagnostics techniques', 'ai.keys':'Clés IA',
};
const $=id=>document.getElementById(id);
const clear=()=>{window.FramAdminPrivate?.clear();window.FramAdminAiKeys?.clear();$('details').hidden=true;$('detail-title').textContent='';$('rows').replaceChildren();$('activity-chart')?.replaceChildren();$('diagnostics-export')?.replaceChildren();};
let scopes=new Set();
let sequence=0, timer, usable=false, leaving=false, logoutRequested=false, loggedOut=false;
function canShowLogin(available){
 document.documentElement.dataset.adminLogin=available?'available':'locked';
 document.dispatchEvent(new Event('fram-admin-login-state'));
}
function lock(message,{canLogout=false,canLogin=false}={}){
 sequence++;scopes=new Set();clearTimeout(timer);usable=false;clear();
 $('areas').hidden=true;$('areas').replaceChildren();
 $('logout').hidden=!canLogout;$('status').textContent=message;canShowLogin(canLogin);
}
async function call(name,method='GET',payload){
 const response=await fetch('/api/admin/'+name,{method,credentials:'same-origin',cache:'no-store',redirect:'error',...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
 if(!response.ok)throw Object.assign(new Error('Accès indisponible.'),{status:response.status});
 return response;
}
const read=async name=>(await call(name)).json();
async function show(id){
 if(!usable||document.hidden)return;
 const requestId=++sequence;
 clear();
 if(id==='ai.keys'&&window.FramAdminAiKeys){
  $('status').textContent='Console autorisée.';
  window.FramAdminAiKeys.open({capabilities:scopes,request:async(name,method,payload)=>{
   const response=await call(name,method,payload);
   return response.status===204?null:response.json();
  },onDenied:()=>{if(requestId===sequence)lock('Reconnectez-vous pour vérifier vos droits et votre deuxième facteur.',{canLogout:true,canLogin:true});}});
  return;
 }
 if(window.FramAdminPrivate&&(id==='tickets'||(id==='audit'&&scopes.has('audit.events')))){
  $('status').textContent='Console autorisée.';
  window.FramAdminPrivate.open(id,{read,write:async (name,payload)=>(await call(name,'POST',payload)).json(),capabilities:scopes,
   onDenied:()=>{if(requestId===sequence)lock('Votre accès n’est plus autorisé.',{canLogout:true,canLogin:true});}});
  return;
 }
 $('status').textContent='Chargement…';
 try{
  const {data}=await read(id);
  if(requestId!==sequence||!usable||document.hidden)return;
  if(!Array.isArray(data?.rows))throw new Error('Réponse inattendue.');
  $('detail-title').textContent=groups[id];
  for(const row of data.rows){
   if(typeof row?.label!=='string'||!['string','number'].includes(typeof row?.value))continue;
   const dt=document.createElement('dt'),dd=document.createElement('dd');
   dt.textContent=row.label;dd.textContent=String(row.value);$('rows').append(dt,dd);
  }
  if(id==='activity'&&window.FramActivityChart&&$('activity-chart'))
   $('activity-chart').replaceChildren(window.FramActivityChart.renderActivityChart(document,data.rows));
  if(id==='diagnostics'&&data.available!==false&&$('diagnostics-export')){
   const link=document.createElement('a');
   link.href='/api/admin/diagnostics/report';link.textContent='Télécharger la synthèse PDF';
   $('diagnostics-export').append(link);
  }
  $('details').hidden=false;
  if(data.available===false){$('status').textContent='Indicateurs non alimentés. Aucun chiffre disponible.';return;}
  $('status').textContent=$('rows').childElementCount?'Lecture seule.':'Aucun résultat communiqué par le serveur.';
 }catch(e){
  if(requestId!==sequence)return;
  if([401,403].includes(e.status))lock('Votre accès n’est plus autorisé.',{canLogout:true,canLogin:true});
  else lock('Impossible de vérifier la session. Les indicateurs sont masqués.',{canLogout:true});
 }
}
async function start(){
 if(logoutRequested||document.hidden)return;
 const canLogout=!$('logout').hidden;
 lock('Vérification de l’accès…',{canLogout});
 const requestId=sequence, started=performance.now();
 try{
  const {capabilities,validForMs}=await read('session');
  if(requestId!==sequence||document.hidden)return;
  if(!Array.isArray(capabilities)||!Number.isFinite(validForMs))throw new Error();
  const remaining=validForMs-(performance.now()-started);
  if(remaining<=0){lock('Votre session a expiré.',{canLogout:true,canLogin:true});return;}
  scopes=new Set(capabilities);
  for(const [id,label] of Object.entries(groups)){
   if((id==='tickets'||id==='ai.keys')&&!scopes.has(id))continue;
   const button=document.createElement('button');button.type='button';button.disabled=!scopes.has(id)&&!(id==='audit'&&scopes.has('audit.events'));
   button.textContent=label+(button.disabled?' · Non habilité ou non raccordé':'');
   button.addEventListener('click',()=>show(id));$('areas').append(button);
  }
  usable=true;
  timer=setTimeout(()=>lock('Votre session a expiré.',{canLogout:true,canLogin:true}),Math.min(remaining,2147483647));
  $('areas').hidden=false;$('logout').hidden=false;
  $('status').textContent='Console autorisée. Seules les fonctions reliées et attribuées sont accessibles.';
 }catch(e){
  if(requestId!==sequence)return;
  const denied=[401,403].includes(e.status);
  lock(denied?'Accès réservé aux super-administrateurs habilités.':'Console non connectée ou indisponible.',{canLogout,canLogin:denied});
 }
}
async function logout(){
 if(leaving||loggedOut)return;
 leaving=true;logoutRequested=true;lock('Déconnexion…');$('logout').disabled=true;
 try{
  await call('logout','POST');loggedOut=true;lock('Vous êtes déconnecté de cette console.',{canLogin:true});
 }catch{
  lock('Déconnexion non confirmée. Les indicateurs sont masqués. Réessayez ou fermez cet onglet.',{canLogout:true});
 }finally{
  leaving=false;$('logout').disabled=false;
 }
}
$('logout').addEventListener('click',logout);
document.addEventListener('fram-admin-session-opened',()=>{
 if(leaving)return;
 logoutRequested=false;loggedOut=false;start();
});
document.addEventListener('visibilitychange',()=>{
 if(logoutRequested)return;
 if(document.hidden)lock('Vérification à la réouverture…',{canLogout:!$('logout').hidden});
 else start();
});
window.addEventListener('pagehide',()=>{
 if(!logoutRequested)lock('Vérification à la réouverture…',{canLogout:!$('logout').hidden});
});
window.addEventListener('pageshow',(event)=>{if(event.persisted)start();});
start();
