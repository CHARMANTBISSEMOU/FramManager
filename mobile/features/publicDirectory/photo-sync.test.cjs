'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const access=require('../access/model.cjs'),{createLocalProfile}=require('../access/local-profile.cjs');
const {syncPublishedPhoto}=require('./photo-sync.cjs');
const jpeg=require('./vendor/jpeg-encoder.cjs');
const user={uid:'owner',emailVerified:true};
let s=createLocalProfile(access.initialState(),'local-owner-001','PDG fictif');
s=access.createCompany(s,{id:'org-fictive',name:'Poulets fictifs',published:true,description:'Public',registered:'2026'});
s=access.updatePublicProfile(s,'org-fictive',{published:true,description:'Public',onlineUid:'owner'});
const file=new Uint8Array(jpeg({width:16,height:16,data:Buffer.alloc(16*16*4,230)},80).data);
test('photo privée non autorisée jamais publiée, photo publique modifiée sans toucher aux autres champs',async()=>{
 let photo,updates=0;
 const api={ownerStatus:async()=>({owned:true,card:{id:'org-fictive',name:'Poulets fictifs',description:'Public',registered:'2026',published:true,photoB64:photo}}),
 updatePhoto:async(id,b64,uid)=>{assert.equal(id,'org-fictive');assert.equal(uid,'owner');photo=b64;updates++;return {photoB64:b64};}};
 const loadPhoto=async()=>file;
 let state=access.updateCompanyPhoto(s,'org-fictive','file:///private.jpg');
 assert.equal((await syncPublishedPhoto({state,orgId:'org-fictive',user,api,loadPhoto})).skipped,true);
 assert.equal(updates,0);
 state=access.updatePublicProfile(state,'org-fictive',{published:true,description:'Public',onlineUid:'owner',includePhoto:true});
 await syncPublishedPhoto({state,orgId:'org-fictive',user,api,loadPhoto});assert.equal(updates,1);assert.ok(photo);
 await syncPublishedPhoto({state,orgId:'org-fictive',user,api,loadPhoto});assert.equal(updates,1);
 const missing={...state,organisations:state.organisations.map(o=>({...o,photo:null}))};
 await syncPublishedPhoto({state:missing,orgId:'org-fictive',user,api,loadPhoto});assert.equal(updates,1);
 state=access.updateCompanyPhoto(state,'org-fictive',null);
 await syncPublishedPhoto({state,orgId:'org-fictive',user,api,loadPhoto});assert.equal(updates,2);assert.equal(photo,undefined);
});
