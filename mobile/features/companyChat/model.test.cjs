'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('./model.cjs'),{createLocalState}=require('../storage/local-state.cjs');
const member=(id,active=true)=>({id,name:id,active});
const data={schema:1,requests:[],session:'alice',organisations:[{id:'a',name:'A',members:[member('alice'),member('bob'),member('eve',false)]},{id:'b',name:'B',members:[member('bob')]}]};
test('historique strictement séparé, deux membres actifs et non-membre refusé',()=>{
 const first=m.add(data,'a',{id:'first-msg',text:'bonjour'});
 const second=m.add({...first,session:'bob'},'a',{id:'reply-msg',text:'réponse'});
 assert.deepEqual(m.history(second,'a').map(x=>x.authorId),['alice','bob']);
 assert.deepEqual(m.history(second,'b'),[]);
 assert.throws(()=>m.history({...second,session:'eve'},'a'),/non autorisée/);
 assert.throws(()=>m.add({...second,session:'eve'},'a',{id:'eves-msg',text:'non'}),/non autorisée/);
 assert.throws(()=>m.history({...second,session:'alice'},'b'),/non autorisée/);
 assert.deepEqual(m.rooms({...second,session:'eve'}),[]);
});
test('aucune URI brute stockée, mêmes envois idempotents, chemin autorisé uniquement',()=>{
 const input={id:'doc-12345',pdf:{key:'doc-12345.pdf',name:'Bilan.pdf',uri:'https://not-local.test'}};
 const s=m.add(data,'a',input);
 assert.deepEqual(m.history(s,'a')[0].pdf,{key:'doc-12345.pdf',name:'Bilan.pdf'});
 assert.equal(m.add(s,'a',input),s);
 assert.throws(()=>m.add(data,'a',{...input,pdf:{key:'../oops',name:'x'}}));
 const cache='file:///private/app/cache/';
 assert.equal(m.validPdfUri(cache+'expo-123.pdf',cache),true);
 assert.equal(m.validPdfUri(cache+'Print/0739bb-0631.pdf',cache),true);
 for(const uri of [cache+'../x.pdf',cache+'Print/../x.pdf',cache+'Other/x.pdf',cache+'%2fx.pdf','content://elsewhere/x.pdf','https://host/x.pdf',cache+'x.pdf?foo=bar',cache+'x.png'])assert.equal(m.validPdfUri(uri,cache),false);
});
test('historique rechargé par la couche locale utilisée avec SQLite',async()=>{
 const profile={id:'alice',name:'Alice'};
 let raw=JSON.stringify({...data,localProfile:profile});
 const storage={getItem:async()=>raw,setItem:async(_,value)=>{raw=value;}};
 const one=createLocalState(storage);await one.load();await one.commit(s=>m.add(s,'a',{id:'saved-msg',text:'persisté'}));
 const two=createLocalState(storage);const reopened=await two.load();assert.equal(m.history(reopened,'a')[0].text,'persisté');
});
test('un PDF de bande exige encore les droits d’export au moment de l’envoi',()=>{
 let s=aFixture();
 assert.equal(m.canSendReport(s,{orgId:'x',farmId:'farm',bandId:'flock'}),true);
 assert.equal(m.canSendReport(s,{orgId:'other',farmId:'farm',bandId:'flock'}),false);
 assert.equal(m.canSendReport({...s,session:'visitor'},{orgId:'x',farmId:'farm',bandId:'flock'}),false);
});
function aFixture(){
 const a=require('../access/model.cjs');
 let s=a.createCompany({...a.initialState(),session:'owner'},{id:'x',name:'Entreprise fictive'});
 s=a.createFarm(s,'x',{id:'farm',name:'Ferme fictive'});
 return a.createBand(s,'x','farm',{id:'flock',name:'Bande fictive',type:'Poulet',arrivalDate:'2026-03-02',received:100});
}
