'use strict';
(()=>{let generation=0;const root=()=>document.getElementById('control-pilot');
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
function clear(){generation++;root()?.replaceChildren();}
function open(id,{request,scopes,onDenied}){
 clear();const box=root();if(!box)return;const g=generation;
 const alive=()=>g===generation&&!document.hidden;
 const error=e=>{if(!alive())return;if([401,403].includes(e.status))onDenied();else box.append(el('p','Opération indisponible ou refusée.'));};
 const row=(label,text)=>{const x=el('p');x.append(el('strong',label+' : '),el('span',text));return x;};
 const button=(label,fn)=>{const b=el('button',label);b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){error(e);}finally{b.disabled=false;}});return b;};
 const accountActions={revoke:['Déconnecter','DECONNECTER','accounts.sessions.revoke'],suspend:['Suspendre','SUSPENDRE','accounts.suspend'],reactivate:['Réactiver','REACTIVER','accounts.reactivate'],delete:['Supprimer','SUPPRIMER','accounts.delete']};
 function confirmAction(card,label,phrase,endpoint,prepare){
  const c=el('div'), input=el('input');input.type='text';input.placeholder=phrase;input.setAttribute('aria-label','Confirmation '+label);c.append(el('p','Confirmez en écrivant '+phrase+'. Effet réel non confirmé avant retour du serveur.'),input);
  c.append(button('Confirmer '+label,async()=>{
   if(input.value!==phrase){c.append(el('p','Confirmation incorrecte.'));return;}
   const operationId=crypto.randomUUID();let confirmationId;
   if(prepare){const challenge=await request(prepare,'POST',{});if(!alive())return;confirmationId=challenge.confirmationId;}
   const res=await request(endpoint,'POST',{operationId,confirmationPhrase:phrase,...(confirmationId?{confirmationId}:{})});
   if(alive()){c.replaceChildren(el('p',res.providerSync==='pending'||res.sync==='pending'?'Demande enregistrée ; effet distant non confirmé.':'Résultat reçu. Actualisez les données.'));}
  }));card.append(c);
 }
 function renderList(title,r,kind){
  const box2=el('section');box2.append(el('h3',title));
  if(!r.available){box2.append(el('p','Source non alimentée. Aucun chiffre disponible.'));box.append(box2);return;}
  box2.append(el('p',String(r.count)+' · État au '+new Date(r.asOf).toLocaleString('fr')));
  for(const item of r.items){
   const card=el('article');card.append(row('Nom',item.name),row('État',item.status??(item.archived?'Archivée':'Active')));
   if(item.lastSeen)card.append(row('Dernière activité attestée',new Date(item.lastSeen).toLocaleString('fr')));
   if(kind==='users')for(const [action,[label,phrase,scope]] of Object.entries(accountActions))if(scopes.has(scope))card.append(button(label,()=>confirmAction(card,label,phrase,'control/accounts/'+item.id+'/'+action,action==='delete'?'control/accounts/'+item.id+'/prepare-delete':null)));
   if(kind==='bands'&&scopes.has('control.bands.write'))for(const [action,label] of Object.entries({block:'Bloquer',unblock:'Débloquer',close:'Fermer'}))if(item.status!=='closed'&&(action==='close'||(item.status==='open'?action==='block':action==='unblock')))card.append(button(label,()=>confirmAction(card,label,action.toUpperCase(),'control/bands/'+item.id+'/'+action)));
   box2.append(card);
  }box.append(box2);
 }
 async function load(){
  if(id==='control.directory'){const result=await request('control/directory');if(alive()){renderList('Utilisateurs',result.users,'users');renderList('Entreprises',result.organisations,'orgs');}}
  else if(id==='control.bands'){const result=await request('control/bands');if(alive())renderList('Bandes',result,'bands');}
  else{
   const from=el('input'),to=el('input'),step=el('select'),chart=el('div');from.type=to.type='date';from.setAttribute('aria-label','Début UTC');to.setAttribute('aria-label','Fin UTC exclue');step.setAttribute('aria-label','Intervalle');
   for(const [v,label] of Object.entries({day:'Jour',week:'7 jours',month:'30 jours',year:'365 jours'})){const o=el('option',label);o.value=v;step.append(o);}
   box.append(row('Mesure','Part des comptes actifs par jour (comptes-jours)'),el('p','Dates UTC, fin exclue'),from,to,step,button('Afficher',async()=>{
    const a=Date.parse(from.value),b=Date.parse(to.value);if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b){chart.replaceChildren(el('p','Période invalide.'));return;}
    const result=await request('control/usage?from='+a+'&to='+b+'&step='+step.value);if(!alive())return;
    chart.replaceChildren();
    if(!result.buckets.length){chart.append(el('p','Source non alimentée. Aucun chiffre disponible.'));return;}
    for(const x of result.buckets){const v=el('p',new Date(x.from).toISOString().slice(0,10)+' : '+(x.percent===null?'Non disponible':x.percent+' %'));if(x.percent!==null){const m=el('progress');m.max=100;m.value=x.percent;v.append(m);}chart.append(v);}
   }),chart);
  }
 }load().catch(error);
}
window.FramControlPilot={open,clear};
})();
