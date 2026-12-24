'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createRemoteLinks}=require('./remote.cjs');
const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
function mock(){
 let user={uid:'sender',emailVerified:true},version=1;
 const auth={getCurrentUser:()=>user,getSessionVersion:()=>version,getIdToken:async()=> 'fake-token'};
 return {auth,change:x=>{user=x;version++;}};
}
test('client HTTPS, reçus exacts, annuaire et liste en ligne sans faux succès',async()=>{
 const {auth}=mock(),calls=[];
 const api=createRemoteLinks({origin:'https://workspace.example.invalid',auth,fetchImpl:async(url,opt)=>{
  a.match(url,/^https:\/\/workspace.example.invalid\//);
  a.equal(opt.headers.Authorization,'Bearer fake-token');a.equal(opt.redirect,'error');calls.push({url,opt});
  if(url.endsWith('/destinations')&&url.includes('/organisations/'))return response({farms:[{id:'farm',name:'Ferme A'}]});
  if(url.endsWith('/destinations'))return response({organisations:[{id:'target',name:'Entreprise A',member:true,vetEnabled:true}]});
  if(url.endsWith('/accepted'))return response({requestId:'l_1',status:'accepted'});
  if(opt.method==='POST'){a.equal(opt.headers['Idempotency-Key'],'idempotent');a.deepEqual(JSON.parse(opt.body),{kind:'feed',source:{storeId:'s'},target:{orgId:'target',farmId:'farm'}});return response({requestId:'l_1',status:'pending'});}
  return response({requests:[{id:'l_1',kind:'feed',source:{storeId:'s'},target:{orgId:'target',farmId:'farm'},status:'accepted',direction:'outgoing',sourceLabel:'Magasin',targetLabel:'Ferme A',senderUid:'must-not-expose'}]});
 }});
 a.equal((await api.destinations())[0].name,'Entreprise A');
 a.equal((await api.farms('target'))[0].id,'farm');
 a.deepEqual(await api.create({kind:'feed',source:{storeId:'s'},target:{orgId:'target',farmId:'farm'}},'idempotent'),{requestId:'l_1',status:'pending'});
 a.equal((await api.list())[0].senderUid,undefined);
 a.equal((await api.decide('target','l_1','accepted','decision')).status,'accepted');
 a.equal(calls.length,5);
});
test('échec distant, reçu invalide, compte déplacé et transport HTTP refusés',async()=>{
 const {auth,change}=mock();let outcome=response({},503);
 a.throws(()=>createRemoteLinks({origin:'http://workspace.example.invalid',auth}),/indisponibles/);
 const api=createRemoteLinks({origin:'https://workspace.example.invalid',auth,fetchImpl:async()=>outcome});
 await a.rejects(api.list(),/indisponibles/);
 outcome=response({requestId:'wrong',status:'accepted'});
 await a.rejects(api.decide('target','l_1','accepted','decision'),/indisponibles/);
 outcome=response({requests:[{id:'broken',kind:'feed',status:'inconnu'}]});
 await a.rejects(api.list(),/indisponibles/);
 change({uid:'sender',emailVerified:false});await a.rejects(api.list(),/confirmée/);
});
test('réponse tardive écartée lors d’une déconnexion ou d’un changement de compte',async()=>{
 const {auth,change}=mock();let entered,release;
 const started=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
 const api=createRemoteLinks({origin:'https://workspace.example.invalid',auth,fetchImpl:async()=>{entered();await hold;return response({requests:[]});}});
 let pending=api.list();let failure=a.rejects(pending,/changé/);await started;change({uid:'other',emailVerified:true});release();await failure;
});
