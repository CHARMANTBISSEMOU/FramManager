'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const statusLabels={open:'Ouvert',resolved:'Résolu'};
 const actionLabels={'ticket.reply':'Réponse à un ticket','ticket.status':'Changement du statut d’un ticket','ticket.resolve':'Clôture d’un ticket','ticket.reopen':'Réouverture d’un ticket','account.suspend':'Suspension d’un compte','account.restore':'Réactivation d’un compte'};
 const resultLabels={success:'Réussie',denied:'Refusée',conflict:'En conflit'};
 const contextLabels={route:'Écran',version:'Version',operation:'Opération',code:'Code'};
 let epoch=0, context=null, pending=null, inFlight=null;
 function el(tag,value){
  const n=document.createElement(tag);
  if(value!==undefined)n.textContent=String(value);
  return n;
 }
 function button(label,run){
  const b=el('button',label);b.type='button';b.addEventListener('click',run);return b;
 }
 function timestamp(ms){
  try{return new Intl.DateTimeFormat('fr',{dateStyle:'medium',timeStyle:'short'}).format(new Date(ms));}
  catch{return 'Date indisponible';}
 }
 function clear(){
  epoch++;context=null;pending=null;inFlight=null;
  $('private-admin').hidden=true;$('private-admin-controls').replaceChildren();$('private-admin-content').replaceChildren();
  $('private-admin-message').textContent='';
 }
 function screen(message='Chargement…'){
  const current=++epoch;
  $('private-admin').hidden=false;
  $('private-admin-controls').replaceChildren();$('private-admin-content').replaceChildren();
  $('private-admin-message').textContent=message;
  return current;
 }
 const live=current=>context!==null&&current===epoch&&!document.hidden;
 function failure(e,current){
  if(!live(current))return;
  if([401,403].includes(e.status)){context.onDenied();return;}
  const message=e.status===409?'Le ticket a changé. Actualisez-le avant de réessayer.':
   e.status===404?'Ce ticket n’est plus disponible.':'Impossible de terminer cette demande. Réessayez.';
  $('private-admin-message').textContent=message;
 }
 async function showTickets({filter='open',cursor=null}={}){
  const current=screen(),controls=$('private-admin-controls');
  const filterLabel=el('label','État du ticket'),select=el('select');select.id='admin-ticket-filter';
  filterLabel.htmlFor=select.id;
  for(const [id,label] of Object.entries({open:'Ouverts',resolved:'Résolus',all:'Tous les tickets'})){
   const option=el('option',label);option.value=id;select.append(option);
  }
  select.value=filter;select.addEventListener('change',()=>showTickets({filter:select.value}));
  controls.append(filterLabel,select,button('Actualiser les tickets',()=>showTickets({filter})));
  try{
   const query=new URLSearchParams({status:filter,limit:'25'});
   if(cursor)query.set('cursor',cursor);
   const data=await context.read('tickets?'+query);
   if(!live(current))return;
   if(!Array.isArray(data.tickets))throw Error();
   const content=$('private-admin-content');
   for(const ticket of data.tickets){
    const item=el('article');
    item.append(button(ticket.subject,()=>showTicket(ticket.id,{filter,cursor})),
     el('p',statusLabels[ticket.status]+' · '+timestamp(ticket.updatedAt??ticket.createdAt)));
    content.append(item);
   }
   if(cursor)controls.append(button('Première page',()=>showTickets({filter})));
   if(data.nextCursor)controls.append(button('Page suivante',()=>showTickets({filter,cursor:data.nextCursor})));
   $('private-admin-message').textContent=data.tickets.length?'':'Aucun ticket dans cette sélection.';
  }catch(e){failure(e,current);}
 }
 function mutationId(ticketId,kind,value){
  if(pending&&pending.ticketId===ticketId&&pending.kind===kind&&pending.value===value)return pending.requestId;
  const requestId=globalThis.crypto?.randomUUID?.();
  if(!requestId)throw Error();
  pending={ticketId,kind,value,requestId};return requestId;
 }
 async function mutate(ticket,kind,value,filters,state){
  if(inFlight||!live(state))return;
  const attempt={};inFlight=attempt;
  const message=$('private-admin-message');
  message.textContent='Enregistrement…';
  const control=$('private-admin-controls'),content=$('private-admin-content');
  const locked=(node)=>{
   for(const b of node.querySelectorAll('button,input,select,textarea')){
    if(!b.disabled){b.disabled=true;b.dataset.adminPending='true';}
   }
  };
  locked(control);locked(content);
  try{
   const requestId=mutationId(ticket.id,kind,value);
   const field=kind==='replies'?'text':'status';
   await context.write('tickets/'+encodeURIComponent(ticket.id)+'/'+kind,{requestId,[field]:value});
   if(!live(state))return;
   pending=null;
   await showTicket(ticket.id,filters,kind==='replies'?'Réponse enregistrée.':'Statut enregistré.');
  }catch(e){failure(e,state);}
  finally{
   if(inFlight===attempt)inFlight=null;
   if(live(state)){
    for(const node of [control,content]){
     for(const b of node.querySelectorAll('[data-admin-pending]')){b.disabled=false;delete b.dataset.adminPending;}
    }
   }
  }
 }
 async function showTicket(id,filters,notice=''){
  const current=screen(),controls=$('private-admin-controls');
  controls.append(button('Retour aux tickets',()=>{pending=null;showTickets(filters);}));
  try{
   const {ticket}=await context.read('tickets/'+encodeURIComponent(id));
   if(!live(current))return;
   if(ticket?.id!==id||!Array.isArray(ticket.messages))throw Error();
   const content=$('private-admin-content');
   content.append(el('h3',ticket.subject),el('p',statusLabels[ticket.status]+' · Créé le '+timestamp(ticket.createdAt)));
   if(ticket.context&&Object.keys(ticket.context).length){
    const d=el('dl');
    for(const [key,label] of Object.entries(contextLabels)){
     if(typeof ticket.context[key]==='string')d.append(el('dt',label),el('dd',ticket.context[key]));
    }
    const expandable=el('details');expandable.append(el('summary','Contexte technique'),d);content.append(expandable);
   }
   if(ticket.messagesTruncated)content.append(el('p','Seuls les messages les plus récents sont affichés.'));
   const log=el('section');log.setAttribute('aria-label','Messages du ticket');
   for(const msg of ticket.messages){
    const item=el('article');const summary=el('p',(msg.author==='support'?'Assistance':'Demandeur')+' · '+timestamp(msg.createdAt));
    const body=el('p',msg.text);body.className='admin-ticket-message';item.append(summary,body);log.append(item);
   }
   if(!ticket.messages.length)log.append(el('p','Aucun message enregistré.'));
   content.append(log);
   if(context.capabilities.has('tickets.reply')&&ticket.status==='open'){
    const form=el('form'),label=el('label','Réponse au demandeur'),input=el('textarea'),send=el('button','Envoyer la réponse');
    input.id='admin-ticket-reply';input.required=true;input.maxLength=4000;input.rows=4;label.htmlFor=input.id;send.type='submit';
    form.append(label,input,send);
    form.addEventListener('submit',event=>{
     event.preventDefault();
     const text=input.value.trim();
     if(text)void mutate(ticket,'replies',text,filters,current);
    });
    content.append(form);
   }
   if(context.capabilities.has('tickets.manage')){
    const open=ticket.status==='open';
    controls.append(button(open?'Marquer comme résolu':'Rouvrir le ticket',
     ()=>mutate(ticket,'status',open?'resolved':'open',filters,current)));
   }
   $('private-admin-message').textContent=notice;
  }catch(e){
   failure(e,current);
   if(notice&&live(current))$('private-admin-message').textContent=notice+' Le nouvel état n’a pas pu être relu.';
  }
 }
 async function showAudit(cursor=null){
  const current=screen(),controls=$('private-admin-controls');controls.append(button('Actualiser le journal',()=>showAudit()));
  try{
   const query=new URLSearchParams({limit:'25'});
   if(cursor)query.set('cursor',cursor);
   const data=await context.read('audit/events?'+query);
   if(!live(current))return;
   if(!Array.isArray(data.events))throw Error();
   const content=$('private-admin-content'),list=el('ul');
   for(const event of data.events)list.append(el('li',timestamp(event.createdAt)+' · '+actionLabels[event.action]+' · '+resultLabels[event.result]));
   content.append(list);
   if(cursor)controls.append(button('Première page',()=>showAudit()));
   if(data.nextCursor)controls.append(button('Page suivante',()=>showAudit(data.nextCursor)));
   $('private-admin-message').textContent=data.events.length?'':'Aucun événement dans cette période.';
  }catch(e){failure(e,current);}
 }
 function open(mode,options){
  clear();context=options;
  $('private-admin-title').textContent=mode==='audit'?'Journal administrateur':'Assistance privée';
  if(mode==='audit')void showAudit();else void showTickets();
 }
 window.FramAdminPrivate=Object.freeze({open,clear});
})();
