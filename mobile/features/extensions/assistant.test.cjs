'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),g=require('./assistant.cjs');
let s=a.createCompany({...a.initialState(),session:'owner'},{id:'sample',name:'Entreprise fictive'});
s=a.createFarm(s,'sample',{id:'f',name:'Ferme fictive'});
for(const id of ['one','two'])s=a.createBand(s,'sample','f',{id,name:'Bande '+id,arrivalDate:'2025-01-01',type:'Chairs',received:100});
const band={name:'band',orgId:'sample',farmId:'f',bandId:'one'};
const asRole=(role,bands=['one'],farms=['f'])=>({
 ...s,session:'member',organisations:s.organisations.map(o=>({...o,members:[...o.members,{id:'member',role,active:true,bands,farms}]})),
});
test('assistant: prépare un formulaire, exige un appui de confirmation, ne modifie pas les données',()=>{
 const before=JSON.stringify(s);
 const result=g.suggest('Je voudrais saisir un rapport !',s,band);
 assert.equal(result.id,'report-period');assert.equal(result.form,true);
 assert.equal(result.detail,'Entreprise fictive › Ferme fictive › Bande one');
 assert.equal(g.confirm({id:result.id},s,band),null);
 assert.deepEqual(g.confirm(result,s,band),{...band,name:'report-period'});
 assert.equal(JSON.stringify(s),before);
});
test('assistant: le compte, la ferme et la bande sont revérifiés à l’ouverture',()=>{
 const m=asRole('manager'),r=g.suggest('enregistrer une vente',m,band);
 assert.equal(r.id,'sales-period');
 for(const newer of [asRole('accountant'),asRole('manager',[]),asRole('manager',['one'],[]),s])
  assert.equal(g.confirm(r,newer,band),null);
 const other={...band,bandId:'two'};
 assert.equal(g.confirm(g.suggest('saisir un rapport',s,band),s,other),null);
 assert.equal(g.suggest('saisir un rapport',m,other).reason,'denied');
});
test('assistant: archives en lecture seule, résultat et export soumis à leurs droits distincts',()=>{
 const archived=a.archiveBand(s,band.orgId,band.farmId,band.bandId,'2026-01-20T12:00:00Z');
 assert.equal(g.suggest('nouvelle vente',archived,band).reason,'denied');
 assert.equal(g.suggest('saisir un rapport',archived,band).reason,'denied');
 assert.equal(g.suggest('résultat par participant',archived,band).id,'result-people');
 assert.equal(g.suggest('export pdf',asRole('director'),band).reason,'denied');
 const p=g.suggest('export pdf',asRole('accountant'),band);
 assert.equal(g.confirm(p,asRole('accountant'),band).name,'result-export');
});
test('assistant: pas de raccourci depuis une saisie et pas de commande arbitraire',()=>{
 for(const name of ['report-day','sales-edit','expense-add','expense-feed-price','band-formula','feed-formula','role-edit']){
  const editor={...band,name};
  assert.deepEqual(g.choices(s,editor),[]);
  assert.equal(g.suggest('ouvrir accueil',s,editor).reason,'unavailable');
  assert.equal(g.confirm(g.suggest('ouvrir accueil',s,band),s,editor),null);
 }
 for(const q of ['supprimer la bande','confirmer et enregistrer','envoyer le pdf','sales-edit','ne pas ouvrir les rapports','ouvrir les rapports puis les ventes']){
  assert.equal(g.suggest(q,s,band).reason,'unknown',q);
 }
 assert.equal(g.suggest('résultat',s,{...band,name:'result'}).reason,'same');
});
test('assistant: permet à un visiteur de trouver le bon parcours sans forcer la connexion',()=>{
 const guest=a.initialState(),home={name:'home'};
 assert.equal(g.suggest('je veux ouvrir les rapports',guest,home).reason,'denied');
 const p=g.suggest('créer une entreprise',guest,home);
 assert.deepEqual(g.confirm(p,guest,home),{name:'login',resume:{name:'create-company'}});
 assert.equal(g.confirm(p,s,home),null);
 assert.ok(!g.choices(guest,home).some(x=>x.id==='company-invitations'));
});
