'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const m=require('./model.cjs');
const {createLocalProfile,openLocalProfile,closeLocalProfile}=require('./local-profile.cjs');
test('le profil local n’accorde aucun accès avant création et reste celui de cet appareil',()=>{
 const empty=m.initialState();
 assert.equal(m.companies(empty).length,0);
 assert.throws(()=>openLocalProfile(empty),/d’abord/);
 const state=createLocalProfile(empty,'local-12345678','  Personne   Exemple ');
 assert.equal(state.localProfile.name,'Personne Exemple');
 assert.equal(state.session,state.localProfile.id);
 assert.equal(m.companies(state).length,0);
 assert.throws(()=>createLocalProfile(state,'local-abcdefgh','Autre personne'),/existe déjà/);
});
test('la fermeture et la reprise après relecture ne suppriment pas l’entreprise',()=>{
 const state=createLocalProfile(m.initialState(),'local-12345678','Personne Exemple');
 const owned=m.createCompany(state,{id:'org-fixture',name:'Entreprise fictive'});
 const loggedOut=closeLocalProfile(owned);
 assert.equal(m.companies(loggedOut).length,0);
 const reopened=openLocalProfile(JSON.parse(JSON.stringify(loggedOut)));
 assert.equal(m.companies(reopened)[0].id,'org-fixture');
 assert.equal(m.companies(reopened)[0].members[0].name,'Personne Exemple');
});
test('un nom vide et la substitution d’une autre session sont refusés',()=>{
 const state=m.initialState();
 assert.throws(()=>createLocalProfile(state,'local-12345678',' '),/nom de 2/);
 const local=createLocalProfile(state,'local-12345678','Personne Exemple');
 assert.throws(()=>openLocalProfile({...local,session:'other'}),/d’abord la session/);
});
