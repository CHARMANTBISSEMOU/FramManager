'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {notificationServer,firebaseDeviceSessionGuard}=require('./notifications-server.cjs');
const token='ExpoPushToken[validvector1234]';
function setup(overrides={}){
 let clock=1000;
 const rows=new Map([
  ['organisations/a',{ownerUid:'u'}],['organisations/a/members/u',{active:true}],
  ['users/u/alerts/event',{id:'event',recipientUid:'u',orgId:'a',kind:'module-link-request',sensitive:'not sent'}],
  ['workspaceAlertEvents/event',{recipientUid:'u'}],
 ]);
 const messages=[];
 const store={transaction:fn=>fn({get:async k=>rows.get(k),set:(k,v)=>rows.set(k,v),delete:k=>rows.delete(k),
  list:async p=>[...rows.keys()].filter(k=>k.startsWith(p+'/')).map(k=>({id:k.split('/').at(-1)}))})};
 const s=notificationServer({store,now:()=>clock,verifyIdToken:async(t,revoke)=>{assert.equal(revoke,true);return {uid:t,email_verified:true,auth_time:1,frammanagerGlobalAdmin:t==='u'};},send:async m=>{messages.push(m);return {status:'ok'};},enabled:true,isSessionActive:async()=>true,...overrides});
 const req=(method,url,uid='u',body)=>s.handle({method,url,authorization:'Bearer '+uid,body});
 return {s,req,rows,messages,time:v=>{clock=v;}};
}
const dev='/v1/me/notification-devices/install';
test('consentement, unicité du jeton, push minimal et déduplication',async()=>{
 const {s,req,messages}=setup();
 await assert.rejects(req('PUT',dev,'u',{token,platform:'android'}),{status:400});
 await req('PUT',dev,'u',{token,platform:'android',consent:true});
 await assert.rejects(req('PUT',dev,'outsider',{token,platform:'android',consent:true}),{status:409});
 assert.deepEqual(await s.dispatchAlert('event'),{accepted:1,skipped:0,unconfirmed:0});
 await s.dispatchAlert('event');
 assert.equal(messages.length,1);
 assert.deepEqual(messages[0].data,{type:'organisation-alert',alertId:'event'});
 assert.ok(!JSON.stringify(messages[0]).includes('sensitive'));
});
test('révocations et deuxième contrôle de droits pour un clic',async()=>{
 const {s,req,rows,messages}=setup();
 await req('PUT',dev,'u',{token,platform:'android',consent:true});
 assert.deepEqual(await req('GET','/v1/me/notification-alerts/event'),{orgId:'a',kind:'module-link-request'});
 await assert.rejects(req('GET','/v1/me/notification-alerts/event','outsider'),{status:404});
 rows.set('organisations/a/members/u',{active:false});
 await assert.rejects(req('GET','/v1/me/notification-alerts/event'),{status:404});
 await s.dispatchAlert('event');
 assert.equal(messages.length,0);
 await req('DELETE',dev);
 assert.equal(rows.has('users/u/pushDevices/install'),false);
});
test('un ticket invalidé ne révoque pas un nouveau jeton remplaçant',async()=>{
 const {s,req,rows}=setup();
 await req('PUT',dev,'u',{token,platform:'android',consent:true});
 const next='ExpoPushToken[replacement1234]';
 await req('PUT',dev,'u',{token:next,platform:'android',consent:true});
 await s.revokeToken('u','install',token);
 assert.equal(rows.get('users/u/pushDevices/install').token,next);
 await s.revokeToken('u','install',next);
 assert.equal(rows.has('users/u/pushDevices/install'),false);
});
test('absence de configuration : précontrôle et dispatch fermés, révocation disponible',async()=>{
 const {s,req,rows,messages}=setup({enabled:false});
 await assert.rejects(req('GET',dev),{status:503});await assert.rejects(req('PUT',dev,'u',{token,platform:'android',consent:true}),{status:503});
 assert.equal((await s.dispatchAlert('event')).accepted,0);
 assert.deepEqual(await req('DELETE',dev),{registered:false});
 assert.equal(rows.has('users/u/pushDevices/install'),false);assert.equal(messages.length,0);
});
test('support client : contenu générique et résolution uniquement pour le propriétaire courant',async()=>{
 const {s,req,rows,messages}=setup();
 const ticketId='6'.repeat(32);
 rows.set('frammanagerSupportTickets/'+ticketId,{ownerUid:'u',subject:'Résumé confidentiel'});
 rows.set('users/u/alerts/support-event',{recipientUid:'u',kind:'support-reply',ticketId,details:'Texte privé'});
 rows.set('workspaceAlertEvents/support-event',{recipientUid:'u'});
 assert.deepEqual(await req('GET',dev),{available:true});
 await req('PUT',dev,'u',{token,platform:'android',consent:true});
 assert.equal((await s.dispatchAlert('support-event')).accepted,1);
 assert.deepEqual(messages[0].data,{type:'organisation-alert',alertId:'support-event'});
 assert(!JSON.stringify(messages[0]).includes(ticketId));assert(!JSON.stringify(messages[0]).includes('confidentiel'));
 assert.deepEqual(await req('GET','/v1/me/notification-alerts/support-event'),{kind:'support-reply',ticketId});
 await assert.rejects(req('GET','/v1/me/notification-alerts/support-event','outsider'),{status:404});
 rows.set('frammanagerSupportTickets/'+ticketId,{ownerUid:'outsider'});
 await assert.rejects(req('GET','/v1/me/notification-alerts/support-event'),{status:404});
});
test('nouveau ticket créateur : grant actif + claim au clic et aucun identifiant métier renvoyé',async()=>{
 const {s,req,rows,messages}=setup();
 const ticketId='5'.repeat(32);
 rows.set('frammanagerSupportTickets/'+ticketId,{ownerUid:'customer'});
 rows.set('users/u/alerts/admin-event',{recipientUid:'u',kind:'support-new',ticketId});
 rows.set('workspaceAlertEvents/admin-event',{recipientUid:'u'});
 rows.set('frammanagerAdminGrants/u',{uid:'u',role:'super-admin',active:true,expiresAt:{toMillis:()=>2000},capabilities:['tickets']});
 await req('PUT',dev,'u',{token,platform:'android',consent:true});
 assert.equal((await s.dispatchAlert('admin-event')).accepted,1);
 assert.deepEqual(messages[0].data,{type:'organisation-alert',alertId:'admin-event'});
 assert.deepEqual(await req('GET','/v1/me/notification-alerts/admin-event'),{kind:'support-new'});
 rows.set('frammanagerAdminGrants/u',{uid:'u',role:'super-admin',active:false,expiresAt:{toMillis:()=>2000},capabilities:['tickets']});
 await assert.rejects(req('GET','/v1/me/notification-alerts/admin-event'),{status:404});
});
test('session révoquée depuis un autre appareil : ne pas remettre la notification au fournisseur',async()=>{
 const {s,req,messages}=setup({isSessionActive:async()=>false});
 await req('PUT',dev,'u',{token,platform:'android',consent:true});
 assert.equal((await s.dispatchAlert('event')).skipped,1);assert.deepEqual(messages,[]);
 const guard=firebaseDeviceSessionGuard({getUser:async uid=>({uid,disabled:false,emailVerified:true,tokensValidAfterTime:'1970-01-01T00:00:10Z'})});
 assert.equal(await guard('u',9),false);assert.equal(await guard('u',10),true);
});
