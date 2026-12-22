'use strict';
const groups = {
 activity:'Activité et connexions', organisations:'Entreprises fonctionnelles', users:'Utilisateurs',
 versions:'Versions de l’application', settings:'Réglages appliqués', rules:'Règles d’accès', audit:'Journal administrateur', tickets:'Assistance privée', diagnostics:'Diagnostics techniques', 'ai.keys':'Clés IA', reviews:'Revues périodiques','control.directory':'Profils et entreprises','control.usage':'Utilisation par période','control.bands':'Contrôle des bandes',
};
const $=id=>document.getElementById(id);
const clear=()=>{window.FramControlPilot?.clear();window.FramAdminPrivate?.clear();window.FramAdminAiKeys?.clear();$('details').hidden=true;$('detail-title').textContent='';$('rows').replaceChildren();$('activity-chart')?.replaceChildren();$('diagnostics-export')?.replaceChildren();};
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
 if(id==='reviews'){await showReviews(requestId);return;}
 if(id.startsWith('control.')&&window.FramControlPilot){
  window.FramControlPilot.open(id,{scopes,request:async (path,method,payload)=>(await call(path,method,payload)).json(),onDenied:()=>{if(requestId===sequence)lock('Votre accès n’est plus autorisé.',{canLogout:true,canLogin:true});}});return;
 }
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
async function showReviews(requestId){
 const live=()=>requestId===sequence&&usable&&!document.hidden;
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const section=$('diagnostics-export');
 section.replaceChildren();$('details').hidden=true;
 $('status').textContent='Chargement de la revue…';
 try{
  const config=await read('reviews/settings');
  const last=await read('reviews/latest').catch(e=>{if(e.status===404)return null;throw e;});
  if(!live())return;
  $('detail-title').textContent='Revues périodiques';
  $('details').hidden=false;
  section.replaceChildren(node('p','La vérification couvre les heures certifiées. Les appareils hors ligne, les refus de collecte et les incidents non transmis ne sont pas observés.'));
  if(scopes.has('reviews.write')){
   const form=node('form',''),label=node('label','Fréquence de vérification (heures, de 1 à 168)'),input=document.createElement('input'),save=node('button','Enregistrer la fréquence');
   input.id='review-hours';input.type='number';input.min='1';input.max='168';input.step='1';input.required=true;input.value=String(config?.intervalHours??168);
   label.htmlFor=input.id;save.type='submit';form.append(label,input,save);section.append(form);
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(!live()||save.disabled)return;
    const intervalHours=Number(input.value);
    if(!Number.isInteger(intervalHours)||intervalHours<1||intervalHours>168){$('status').textContent='Choisissez de 1 à 168 heures.';return;}
    save.disabled=true;
    try{
     await call('reviews/settings','POST',{intervalHours});
     if(live())await showReviews(++sequence);
    }catch(err){
     if(!live())return;
     if([401,403].includes(err.status))lock('Reconnectez-vous pour confirmer les droits et le deuxième facteur.',{canLogout:true,canLogin:true});
     else $('status').textContent='Enregistrement non confirmé. Réessayez.';
    }finally{save.disabled=false;}
   });
  }
  section.append(node('p',config?'Fréquence : '+config.intervalHours+' h.':'Aucune fréquence configurée.'));
  if(last&&typeof last.id==='string'&&/^\d{1,16}-\d{1,16}$/.test(last.id)&&Number.isSafeInteger(last.start)&&Number.isSafeInteger(last.end)){
   const labels={'signaux-a-verifier':'Des signaux doivent être vérifiés.','couverture-incomplete':'Couverture incomplète : conclusion impossible.','aucun-probleme-detecte':'Aucun signal reçu dans la période. Cela ne garantit pas l’absence de panne.'};
   const label=last.complete===true?(labels[last.status]??'Résultat indisponible.'):'Couverture incomplète : conclusion impossible.';
   section.append(node('h3','Dernier résultat'),node('p',label),node('p','Du '+new Date(last.start).toLocaleString('fr')+' au '+new Date(last.end).toLocaleString('fr')),node('p','Couverture : '+last.coveredHours+'/'+last.expectedHours+' heures.'));
   const link=node('a','Télécharger le rapport PDF');link.href='/api/admin/reviews/'+last.id+'/pdf';section.append(link);
  }else section.append(node('p','Aucune vérification enregistrée.'));
  const refresh=node('button','Actualiser le résultat');refresh.type='button';refresh.addEventListener('click',()=>{if(live())void showReviews(++sequence);});section.append(refresh);
  $('status').textContent='Réglages et résultats de la revue. L’exécution exige un collecteur et un planificateur raccordés.';
 }catch(e){
  if(!live())return;
  if([401,403].includes(e.status))lock('Votre accès n’est plus autorisé.',{canLogout:true,canLogin:true});
  else {$('details').hidden=true;$('status').textContent='Revue momentanément indisponible.';}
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
   if((id==='tickets'||id==='ai.keys'||id==='reviews'||id.startsWith('control.'))&&!scopes.has(id))continue;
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
