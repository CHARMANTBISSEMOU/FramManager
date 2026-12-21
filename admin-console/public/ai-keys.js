'use strict';
(() => {
 const providers={gemini:'Gemini',grok:'Grok',cerebras:'Cerebras'};
 const modelsPattern=/^[A-Za-z0-9_./:-]{1,200}$/;
 const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
 const ui={
  holder:()=>document.getElementById('ai-keys'),
  status:()=>document.getElementById('ai-keys-status'),
  controls:()=>document.getElementById('ai-keys-controls'),
  list:()=>document.getElementById('ai-keys-list'),
 };
 let options=null, epoch=0, busy=false, listing=null, confirmation=null;
 const models=new Map();
 const allowedProvider=p=>typeof p==='string'&&Object.hasOwn(providers,p);
 const canWrite=()=>options?.capabilities.has('ai.keys.write')===true;
 const live=id=>options!==null&&epoch===id&&!document.hidden;
 function el(tag,text){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=String(text);
  return node;
 }
 function button(text,onClick,{disabled=false}={}){
  const b=el('button',text);b.type='button';b.disabled=disabled;b.addEventListener('click',onClick);return b;
 }
 function label(text,input){
  const l=el('label',text);l.htmlFor=input.id;return l;
 }
 const wipeInputs=()=>{
  const key=document.getElementById('ai-key-secret');
  if(key)key.value='';
 };
 function clear(){
  epoch++;wipeInputs();options=null;busy=false;listing=null;confirmation=null;models.clear();
  ui.holder().hidden=true;ui.status().textContent='';ui.controls().replaceChildren();ui.list().replaceChildren();
 }
 function row(item){
  if(typeof item?.id!=='string'||!idPattern.test(item.id)||!allowedProvider(item.provider)||
     typeof item.label!=='string'||!item.label.trim()||item.label.length>80||typeof item.active!=='boolean')return null;
  return {id:item.id,provider:item.provider,label:item.label,active:item.active,
   model:typeof item.model==='string'&&modelsPattern.test(item.model)?item.model:null,
   lastTestAt:Number.isSafeInteger(item.lastTestAt)?item.lastTestAt:null,
   lastTestStatus:['ok','failed'].includes(item.lastTestStatus)?item.lastTestStatus:null};
 }
 function modelList(items){
  const seen=new Set();
  if(!Array.isArray(items)||items.length>300)throw Error();
  return items.flatMap(m=>{
   if(typeof m?.id!=='string'||!modelsPattern.test(m.id)||seen.has(m.id))return [];
   seen.add(m.id);
   return [{id:m.id,label:typeof m.label==='string'&&m.label.length<=100&&m.label.trim()?m.label:m.id}];
  });
 }
 function when(ms){
  try{return new Intl.DateTimeFormat('fr',{dateStyle:'medium',timeStyle:'short'}).format(new Date(ms));}
  catch{return 'Date indisponible';}
 }
 function describeFailure(error){
  switch(error?.status){
   case 409:return 'La configuration a changé. Actualisez la liste avant de réessayer.';
   case 429:return 'Trop de demandes. Réessayez plus tard.';
   case 502:return 'Le fournisseur n’a pas confirmé le test. Aucun modèle n’a été enregistré.';
   case 400:return 'Configuration refusée. Vérifiez le fournisseur, le libellé ou la clé.';
   default:return 'Action non confirmée. Actualisez la liste avant de réessayer.';
  }
 }
 function refreshControls(){
  wipeInputs();ui.controls().replaceChildren();
  if(!busy&&canWrite()){
   const form=el('form'),prov=el('select'),name=el('input'),secret=el('input'),save=el('button','Ajouter la clé');
   form.noValidate=true;
   prov.id='ai-key-provider';
   for(const [id,display] of Object.entries(providers)){
    const opt=el('option',display);opt.value=id;prov.append(opt);
   }
   name.id='ai-key-label';name.type='text';name.maxLength=80;name.autocomplete='off';
   secret.id='ai-key-secret';secret.type='password';secret.maxLength=4096;secret.autocomplete='off';
   secret.spellcheck=false;secret.setAttribute('autocapitalize','none');secret.setAttribute('autocorrect','off');
   save.type='submit';
   form.append(label('Fournisseur',prov),prov,label('Libellé',name),name,label('Clé API',secret),secret,save);
   form.addEventListener('submit',event=>{
    event.preventDefault();
    const provider=prov.value,labelValue=name.value.trim(),apiKey=secret.value.trim();
    secret.value='';
    if(busy||!canWrite()||!options)return;
    if(!allowedProvider(provider)||!labelValue||labelValue.length>80||/[\u0000-\u001f\u007f]/.test(labelValue)||
       !/^[\x21-\x7e]{8,4096}$/.test(apiKey)||labelValue.includes(apiKey)){
     ui.status().textContent='Choisissez un fournisseur, un libellé distinct de la clé et une clé valide.';
     return;
    }
    void action(async(current,api)=>{
     await api.request('ai/keys','POST',{provider,label:labelValue,apiKey});
     return updateList(current,api,'Clé ajoutée. Aucun test automatique n’a été lancé.');
    });
   });
   ui.controls().append(form);
  }
  ui.controls().append(button('Actualiser les clés',()=>action((current,api)=>updateList(current,api)),{disabled:busy}));
 }
 function render(){
  refreshControls();ui.list().replaceChildren();
  if(!listing)return;
  if(!listing.length){ui.list().append(el('p','Aucune clé configurée.'));return;}
  for(const k of listing){
   const card=el('article'),actions=el('div');
   card.className='ai-key-card';actions.className='ai-key-actions';
   card.append(el('h3',k.label),el('p',providers[k.provider]+' · '+(k.active?'Active':'Inactive')),
    el('p',k.model?'Modèle sélectionné : '+k.model:'Aucun modèle sélectionné.'));
   if(k.lastTestAt!==null&&k.lastTestStatus)card.append(el('p','Dernier test : '+(k.lastTestStatus==='ok'?'réussi':'non confirmé')+' · '+when(k.lastTestAt)));
   if(canWrite()){
    if(confirmation===k.id){
     card.append(el('p','La clé « '+k.label+' » sera supprimée. Cette action ne peut pas être annulée.'));
     actions.append(button('Annuler',()=>{confirmation=null;render();},{disabled:busy}),
      button('Confirmer la suppression',()=>action(async(current,api)=>{
       await api.request('ai/keys/'+k.id,'DELETE');
       if(live(current)){models.delete(k.id);confirmation=null;}
       return updateList(current,api,'Clé supprimée.');
      }),{disabled:busy}));
    }else{
     actions.append(button('Tester la clé',()=>action(async(current,api)=>{
      models.delete(k.id);
      const result=await api.request('ai/keys/'+k.id+'/test','POST');
      const results=modelList(result?.models);
      if(live(current))models.set(k.id,results);
      return updateList(current,api,results.length?'Catalogue obtenu. Aucun appel de génération.':'Clé confirmée, aucun modèle compatible signalé.');
     }),{disabled:busy}),button(k.active?'Désactiver':'Activer',()=>action(async(current,api)=>{
      await api.request('ai/keys/'+k.id+'/activation','POST',{active:!k.active});
      return updateList(current,api,k.active?'Clé désactivée.':'Clé activée.');
     }),{disabled:busy}),button('Supprimer',()=>{confirmation=k.id;render();},{disabled:busy}));
    }
    const available=models.get(k.id);
    if(available?.length&&confirmation!==k.id){
     const form=el('form'),select=el('select'),pick=el('option','Choisir un modèle'),save=el('button','Enregistrer le modèle');
     form.noValidate=true;select.id='ai-key-model-'+k.id;pick.value='';select.append(pick);
     for(const m of available){
      const opt=el('option',m.label===m.id?m.id:m.label+' ('+m.id+')');opt.value=m.id;select.append(opt);
     }
     select.value=available.some(m=>m.id===k.model)?k.model:'';
     select.disabled=busy;save.type='submit';save.disabled=busy;
     form.append(label('Modèles remontés par le fournisseur',select),select,save);
     form.addEventListener('submit',event=>{
      event.preventDefault();const model=select.value;
      if(!available.some(m=>m.id===model)){ui.status().textContent='Choisissez un modèle dans le catalogue de cette clé.';return;}
      void action(async(current,api)=>{
       await api.request('ai/keys/'+k.id+'/model','POST',{model});
       return updateList(current,api,'Modèle enregistré.');
      });
     });
     card.append(form);
    }
   }
   card.append(actions);ui.list().append(card);
  }
 }
 async function updateList(current,api,notice=''){
  const result=await api.request('ai/keys','GET');
  if(!live(current))return '';
  if(!Array.isArray(result?.keys)||result.keys.length>500)throw Error();
  const ids=new Set();
  listing=result.keys.flatMap(k=>{const r=row(k);if(!r||ids.has(r.id))return [];ids.add(r.id);return [r];});
  for(const id of models.keys())if(!ids.has(id))models.delete(id);
  if(confirmation&&!ids.has(confirmation))confirmation=null;
  return notice;
 }
 async function action(work){
  if(!options||busy||document.hidden)return;
  const current=epoch,api=options;
  busy=true;ui.status().textContent='Traitement…';render();
  try{
   const notice=await work(current,api);
   if(live(current))ui.status().textContent=notice??'';
  }catch(error){
   if(!live(current))return;
   if([401,403].includes(error?.status)){
    api.onDenied();
    return;
   }
   ui.status().textContent=describeFailure(error);
  }finally{
   if(live(current)){busy=false;render();}
  }
 }
 function open(api){
  clear();options=api;ui.holder().hidden=false;void action(updateList);
 }
 window.FramAdminAiKeys=Object.freeze({open,clear});
})();
