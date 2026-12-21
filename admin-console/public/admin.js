'use strict';
const groups = {
 activity:'Activité et connexions', organisations:'Entreprises fonctionnelles', users:'Utilisateurs',
 versions:'Versions de l’application', settings:'Réglages appliqués', rules:'Règles d’accès', audit:'Journal administrateur',
};
const $=id=>document.getElementById(id);
const clear=()=>{$('details').hidden=true;$('rows').replaceChildren();};
const lock=message=>{clear();$('areas').hidden=true;$('areas').replaceChildren();$('status').textContent=message;};
let sequence=0;
async function read(name){
 const response=await fetch('/api/admin/'+name,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(!response.ok)throw Object.assign(new Error('Accès indisponible.'),{status:response.status});
 return response.json();
}
async function show(id){
 const requestId=++sequence;
 clear();$('status').textContent='Chargement…';
 try{
  const {data}=await read(id);
  if(requestId!==sequence)return;
  $('detail-title').textContent=groups[id];
  if(!Array.isArray(data?.rows))throw new Error('Réponse inattendue.');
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
  if([401,403].includes(e.status))lock('Votre accès n’est plus autorisé.');
  else $('status').textContent='Cette fonction est indisponible.';
 }
}
async function start(){
 try{
  const {capabilities}=await read('session');
  if(!Array.isArray(capabilities))throw new Error();
  for(const [id,label] of Object.entries(groups)){
   const button=document.createElement('button');button.type='button';button.disabled=!capabilities.includes(id);
   button.textContent=label+(button.disabled?' · Non habilité ou non raccordé':'');
   button.addEventListener('click',()=>show(id));$('areas').append(button);
  }
  $('areas').hidden=false;
  $('status').textContent='Console autorisée. Seules les fonctions reliées et attribuées sont accessibles.';
 }catch(e){lock([401,403].includes(e.status)?'Accès réservé aux super-administrateurs habilités.':'Console non connectée ou indisponible.');}
}
start();
