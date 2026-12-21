'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {configure}=require('./controller.cjs');
function setup(){
 let opted=false,uid='u';const events=[];
 const native={AndroidImportance:{DEFAULT:3},setNotificationChannelAsync:async()=>events.push('channel'),
  getPermissionsAsync:async()=>({granted:false,canAskAgain:true}),
  requestPermissionsAsync:async()=>{events.push('consent');return {granted:true};},
  getExpoPushTokenAsync:async()=>{events.push('token');return {data:'example'};}};
 const api={request:async(u,m,p)=>{events.push(m);return {orgId:'a',kind:'module-link-request'};}};
 const options={native,api,consent:{get:async()=>opted,set:async(_,v)=>{opted=v;}},currentUid:()=>uid,isPhysical:true,
  platform:'android',installationId:'phone',projectId:'project',go:x=>events.push(x),canOpenOrganisation:(u,o)=>u==='u'&&o==='a'};
 return {events,options,c:configure(options),changeUser:v=>{uid=v;}};
}
const response={notification:{request:{content:{data:{type:'organisation-alert',alertId:'opaque'}}}}};
test('aucun jeton demandé avant action explicite; consentement puis révocation',async()=>{
 const {c,events}=setup();await c.refresh();
 assert.ok(!events.includes('token'));
 await c.enable();assert.deepEqual(events,['DELETE','channel','consent','token','PUT']);
 await c.disable();assert.equal(events.at(-1),'DELETE');
});
test('un clic vérifie serveur et droits locaux, une seule navigation',async()=>{
 const {c,events}=setup();
 assert.equal(await c.onTap(response),true);assert.equal(await c.onTap(response),false);
 assert.deepEqual(events,['GET',{name:'module-links',orgId:'a'}]);
});
test('pas de navigation après changement de compte en vol',async()=>{
 const {options,events,changeUser}=setup();
 options.api.request=async()=>{changeUser('other');return {orgId:'a',kind:'module-link-request'};};
 assert.equal(await configure(options).onTap(response),false);assert.deepEqual(events,[]);
});
