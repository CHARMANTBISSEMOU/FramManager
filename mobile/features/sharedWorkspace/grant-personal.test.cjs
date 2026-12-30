'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),a=require('../access/model.cjs'),{createLocalProfile}=require('../access/local-profile.cjs');
const {buildGrant,buildPersonalGrant,toggleRight,modelRights,sharedRights,hasRight}=require('./grant.cjs');
function fixture(){
 let s=createLocalProfile(a.initialState(),'local-owner-personal','PDG fictif');
 s=a.createCompany(s,{id:'org',name:'Entreprise fictive'});s=a.createFarm(s,'org',{id:'farm',name:'Ferme fictive'});s=a.createBand(s,'org','farm',{id:'band',name:'Bande A',type:'chair',arrivalDate:'2026-12-01',received:100});
 s=a.createBand(s,'org','farm',{id:'band2',name:'Bande B',type:'chair',arrivalDate:'2026-12-01',received:100});
 return {org:a.orgOf(s,'org'),owner:s.session};
}
test('custom position is independent of rights and limited to checked scopes',()=>{
 const {org,owner}=fixture(),g=buildPersonalGrant(org,owner,'Directeur général',toggleRight([],'band.sales.write',true),['farm'],['farm/band']);
 assert.equal(g.role,'Directeur général');assert.deepEqual(g.rights,['band.sales','band.sales.write']);
 assert.equal(hasRight(g,'farm','band','band.sales.write'),true);assert.equal(hasRight(g,'farm','band2','band.sales.write'),false);assert.equal(hasRight(g,'farm','band','band.reports'),false);
 const guest=buildPersonalGrant(org,owner,'',[],[],[]);assert.equal(guest.role,'Collaborateur');assert.deepEqual(guest.rights,[]);
});
test('changing one checkbox preserves other actions and read prerequisite',()=>{
 let r=toggleRight([],'band.sales.write',true);r=toggleRight(r,'band.reports.write',true);r=toggleRight(r,'band.sales.write',false);
 assert.deepEqual(r,['band.reports','band.reports.write','band.sales']);
 r=toggleRight(r,'band.reports',false);assert.deepEqual(r,['band.sales']);
 r=toggleRight(r,'farm.inventory.manage',true);assert(r.includes('farm.inventory.view'));r=toggleRight(r,'farm.inventory.view',false);assert(!r.includes('farm.inventory.manage'));
 assert.throws(()=>toggleRight(r,'company.members',true),/non disponible/);
});
test('personal grant cannot invent remote rights, forget required spaces, or be issued by outsider',()=>{
 const {org,owner}=fixture();
 assert.throws(()=>buildPersonalGrant(org,owner,'PDG',['company.members'],['farm'],['farm/band']),/non autorisés/);
 assert.throws(()=>buildPersonalGrant(org,owner,'PDG',['band.sales.write'],['farm'],['farm/band']),/consultation/);
 assert.throws(()=>buildPersonalGrant(org,owner,'PDG',['band.sales'],['farm'],[]),/bande/);
 assert.throws(()=>buildPersonalGrant(org,owner,'PDG',['farm.inventory.view'],[],[]),/ferme/);
 assert.throws(()=>buildPersonalGrant(org,'other','PDG',[],[],[]),/PDG/);
});
test('copying a role is optional and does not modify or bind the role',()=>{
 const {org,owner}=fixture(),old=buildGrant(org,owner,'manager',['farm'],['farm/band']);
 const model=org.roles.find(x=>x.id==='manager'),custom=buildPersonalGrant(org,owner,old.role,toggleRight(modelRights(model),'band.sales.write',false),['farm'],['farm/band']);
 assert(!custom.rights.includes('band.sales.write'));assert(model.rights.includes('band.sales.write'));assert(old.rights.includes('band.sales.write'));
 assert(sharedRights.every(x=>typeof x==='string'));
});
