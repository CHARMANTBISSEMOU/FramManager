'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const access=require('./model.cjs'),{createLocalProfile}=require('./local-profile.cjs');
const {mayGrant,localCandidates,eligibleRemote,addedBandGrant}=require('./band-members.cjs');
function setup(){let s=createLocalProfile(access.initialState(),'local-owner-profile','PDG fictif');s=access.createCompany(s,{id:'org',name:'Entreprise fictive'});s=access.createFarm(s,'org',{id:'farm',name:'Ferme fictive'});s=access.createFarm(s,'org',{id:'other',name:'Autre ferme'});let o=access.orgOf(s,'org');o.directoryOnlineUid='owner-auth';o.members.push({id:'member-a',name:'Alice',role:'manager',active:true,farms:['farm','other'],bands:['old','other-band']},{id:'member-b',name:'Bob',role:'accountant',active:true,farms:['farm'],bands:['old']},{id:'member-c',name:'Claire',role:'manager',active:false,farms:['farm'],bands:[]},{id:'member-d',name:'Didier',role:'manager',active:true,farms:['other'],bands:[]});return s;}
const data={id:'band-new',name:'Nouvelle bande',type:'Poulets de chair',arrivalDate:'2026-12-31',received:100};
test('création locale attribue uniquement aux membres sélectionnés, conserve les autres droits et interdit un accès hors ferme',()=>{
 const start=setup(),o=access.orgOf(start,'org'),f=o.farms[0];
 assert(mayGrant(o,start.session,f));assert.deepEqual(localCandidates(o,start.session,f).map(x=>x.id),['member-a','member-b']);
 const next=access.createBand(start,'org','farm',{...data,memberIds:['member-a']});const updated=access.orgOf(next,'org'),farm=updated.farms[0],band=farm.bands[0];
 assert(access.canBand(updated,'member-a',farm,band));assert(access.can(updated,'member-a','band.reports.write'));assert(!access.can(updated,'member-a','band.expenses'));
 assert.deepEqual(access.memberOf(updated,'member-a').bands,['old','other-band','band-new']);assert(!access.canBand(updated,'member-b',farm,band));assert(!access.canBand(updated,'member-d',farm,band));assert.equal(farm.bands.length,1);assert.deepEqual(o.farms[0].bands,[]);
 assert.throws(()=>access.createBand(start,'org','farm',{...data,memberIds:['member-d']}),/ferme/);
 assert.throws(()=>access.createBand(start,'org','farm',{...data,memberIds:['member-c']}),/ferme/);
 assert.throws(()=>access.grantLocalBandMembers({...next,session:'member-a'},'org','farm','band-new',['member-b']),/PDG/);
 const after=access.grantLocalBandMembers(next,'org','farm','band-new',['member-b']);assert(access.canBand(access.orgOf(after,'org'),'member-b',farm,band));assert.equal(access.orgOf(after,'org').farms[0].bands.length,1);
});
test('nouvelle bande et sélection distante durable conservées au redémarrage, annulation explicite sans dupliquer',()=>{
 const start=setup(),next=access.createBand(start,'org','farm',{...data,remoteOwner:'owner-auth',remoteMembers:['org~member-x']});
 const reload=JSON.parse(JSON.stringify(next));assert.deepEqual(access.orgOf(reload,'org').farms[0].bands[0].pendingBandMembers,{ownerUid:'owner-auth',ids:['org~member-x']});
 assert.throws(()=>access.setPendingBandMembers(reload,'org','farm','band-new','other-uid',[]),/invalid/);
 const confirmed=access.setPendingBandMembers(reload,'org','farm','band-new','owner-auth',[]);assert.equal(access.orgOf(confirmed,'org').farms[0].bands.length,1);assert.equal(access.orgOf(confirmed,'org').farms[0].bands[0].pendingBandMembers,null);
 assert.throws(()=>access.createBand(start,'org','farm',{...data,remoteOwner:'owner-auth',remoteMembers:['other~member-x']}),/entreprise/);
});
test('grant distant additif garde poste, actions et scopes existants; aucun droit supplémentaire ni ferme nouvelle',()=>{
 const base={id:'org~member-x',orgId:'org',status:'accepted',grant:{role:'Ouvrier',rights:['band.reports','band.reports.write'],farms:{farm:{name:'Ferme A',bands:{old:{name:'Ancienne bande',arrivalDate:'2026-12-01'}}},other:{name:'Ferme B',bands:{otherband:{name:'Autre bande',arrivalDate:'2026-12-01'}}}}}};
 assert(eligibleRemote(base,'org','farm'));const g=addedBandGrant(base,'org','farm',data);assert.deepEqual(g.rights,base.grant.rights);assert.equal(g.role,base.grant.role);assert.deepEqual(g.farms.other,base.grant.farms.other);assert.deepEqual(g.farms.farm.bands.old,base.grant.farms.farm.bands.old);assert.equal(g.farms.farm.bands['band-new'].name,data.name);assert(!base.grant.farms.farm.bands['band-new']);
 assert.throws(()=>addedBandGrant(base,'org','missing',data),/accéder/);assert.throws(()=>addedBandGrant({...base,status:'revoked'},'org','farm',data),/accéder/);assert.throws(()=>addedBandGrant({...base,grant:{...base.grant,rights:[]}},'org','farm',data),/accéder/);
});
