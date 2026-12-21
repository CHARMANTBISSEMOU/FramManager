import {initializeApp} from 'firebase/app';
import * as authSdk from 'firebase/auth';
import {createLoginFlow} from './flow.mjs';

const $=id=>document.getElementById(id);
const panel=$('admin-login'), account=$('admin-credentials'), totp=$('admin-totp'), status=$('admin-login-status');
let flow, busy=false, formRevision=0;
function reset(){
 formRevision++;
 flow?.cancel();
 $('admin-email').value='';$('admin-password').value='';$('admin-code').value='';
 $('admin-factor').replaceChildren();
 $('admin-login-submit').disabled=false;$('admin-totp-submit').disabled=false;
 status.textContent='';account.hidden=false;totp.hidden=true;busy=false;
}
const mayShow=()=>!document.hidden&&document.documentElement.dataset.adminLogin==='available';
function onAccessState(){
 panel.hidden=!flow||!mayShow();
 if(panel.hidden)reset();
}
function render(result){
 if(result.kind==='opened'){
  reset();panel.hidden=true;
  document.dispatchEvent(new Event('fram-admin-session-opened'));
  return;
 }
 if(result.kind==='totp'){
  for(const factor of result.factors){
   const option=document.createElement('option');option.value=String(factor.index);option.textContent=factor.label;
   $('admin-factor').append(option);
  }
  account.hidden=true;totp.hidden=false;
  status.textContent='Entrez le code de votre application d’authentification.';
  $('admin-code').focus();
 }else{
  if(!totp.hidden&&result.reason!=='invalidCode')reset();
  status.textContent=result.message;
 }
}
async function submit(button,work){
 if(busy||!flow||!mayShow())return;
 busy=true;button.disabled=true;
 const revision=formRevision;
 status.textContent='Vérification…';
 try{
  const result=await work();
  if(revision===formRevision&&mayShow())render(result);
 }finally{
  if(revision===formRevision){busy=false;button.disabled=false;}
 }
}
account.addEventListener('submit',event=>{
 event.preventDefault();
 if(busy||!flow||!mayShow())return;
 const email=$('admin-email').value,password=$('admin-password').value;
 $('admin-password').value='';
 void submit($('admin-login-submit'),()=>flow.begin(email,password));
});
totp.addEventListener('submit',event=>{
 event.preventDefault();
 if(busy||!flow||!mayShow())return;
 const index=Number($('admin-factor').value),code=$('admin-code').value.trim();
 $('admin-code').value='';
 void submit($('admin-totp-submit'),()=>flow.finish(index,code));
});
$('admin-totp-cancel').addEventListener('click',()=>{if(!busy){reset();$('admin-email').focus();}});
document.addEventListener('fram-admin-login-state',onAccessState);
document.addEventListener('visibilitychange',onAccessState);
window.addEventListener('pagehide',()=>{reset();panel.hidden=true;});

async function initialize(){
 const response=await fetch('/api/admin/login-config',{credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(!response.ok)return;
 const config=await response.json();
 // No redirect/popup resolver, no browser storage, and no login/enrolment provider other than this flow.
 const app=initializeApp(config,'frammanager-admin-login');
 const auth=authSdk.initializeAuth(app,{persistence:authSdk.inMemoryPersistence});
 flow=createLoginFlow({auth,sdk:authSdk,exchange:async token=>(await fetch('/api/admin/session',{
  method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+token},
 })).status});
 onAccessState();
}
initialize().catch(()=>{panel.hidden=true;reset();});
