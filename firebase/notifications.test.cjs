'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {notificationServer}=require('./notifications-server.cjs');
const token='ExpoPushToken[validvector1234]';
function setup(){
 let clock=1000;
 const rows=new Map([
  ['organisations/a',{ownerUid:'u'}],['organisations/a/members/u',{active:true}],
  ['users/u/alerts/event',{id:'event',recipientUid:'u',orgId:'a',kind:'module-link-request',sensitive:'not sent'}],
  ['workspaceAlertEvents/event',{recipientUid:'u'}],
 ]);
 const messages=[];
 const store={transaction:fn=>fn({get:async k=>rows.get(k),set:(k,v)=>rows.set(k,v),delete:k=>rows.delete(k),
  list:async p=>[...rows.keys()].filter(k=>k.startsWith(p+'/')).map(k=>({id:k.split('/').at(-1)}))})};
 const s=notificationServer({store,now:()=>clock,verifyIdToken:async(t,revoke)=>{assert.equal(revoke,true);return {uid:t};},send:async m=>{messages.push(m);return {status:'ok'};}});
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
