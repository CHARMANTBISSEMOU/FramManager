'use strict';
const groups = {
 activity:'Activité et connexions', organisations:'Entreprises fonctionnelles', users:'Utilisateurs',
 versions:'Versions de l’application', settings:'Réglages appliqués', rules:'Règles d’accès', audit:'Journal administrateur',
};
const $=id=>document.getElementById(id);
const clear=()=>{$('details').hidden=true;$('detail-title').textContent='';$('rows').replaceChildren();};
let sequence=0, timer, usable=false, leaving=false, logoutRequested=false, loggedOut=false;
function canShowLogin(available){
 document.documentElement.dataset.adminLogin=available?'available':'locked';
 document.dispatchEvent(new Event('fram-admin-login-state'));
}
function lock(message,{canLogout=false,canLogin=false}={}){
 sequence++;clearTimeout(timer);usable=false;clear();
 $('areas').hidden=true;$('areas').replaceChildren();
 $('logout').hidden=!canLogout;$('status').textContent=message;canShowLogin(canLogin);
}
async function call(name,method='GET'){
 const response=await fetch('/api/admin/'+name,{method,credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(!response.ok)throw Object.assign(new Error('Accès indisponible.'),{status:response.status});
 return response;
}
const read=async name=>(await call(name)).json();
async function show(id){
 if(!usable||document.hidden)return;
 const requestId=++sequence;
 clear();$('status').textContent='Chargement…';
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
  for(const [id,label] of Object.entries(groups)){
   const button=document.createElement('button');button.type='button';button.disabled=!capabilities.includes(id);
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
