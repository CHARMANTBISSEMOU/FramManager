'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const a=require('./model.cjs'),feed=require('../feed/model.cjs');
const {createLocalProfile}=require('./local-profile.cjs');
const {createLocalState}=require('../storage/local-state.cjs');
const backup=require('../cloudBackup/model.cjs');
function fixture(){
 let s=createLocalProfile(a.initialState(),'local-rename-test','Propriétaire');
 s=a.createCompany(s,{id:'org',name:'Entreprise test',published:true,description:'Fiche publique test',registered:'Décembre 2026'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme test'});
 s=a.createBand(s,'org','farm',{id:'band',name:'Janvier',arrivalDate:'2026-12-01',received:100,type:'Chair'});
 s=a.createCompany(s,{id:'other',name:'Autre entreprise'});
 s=feed.create(s,{id:'store',name:'Magasin test'});
 const o=a.orgOf(s,'org');o.members.push({id:'guest',name:'Invité',role:'manager',active:true,farms:['farm'],bands:['band']});
 o.invitations.push({id:'invite',code:'123456',scope:'company',active:true,role:'manager'});
 return s;
}
test('renommage PDG : identifiant et associations inchangés, annuaire actualisé',()=>{
 const s=fixture(),before=a.orgOf(s,'org'),next=a.renameCompany(s,'org','  Nouveau nom  '),after=a.orgOf(next,'org');
 assert.equal(after.name,'Nouveau nom');assert.equal(after.id,before.id);
 for(const k of Object.keys(before))if(k!=='name')assert.equal(after[k],before[k]);
 assert.equal(a.publicCard(after).name,'Nouveau nom');
 assert.equal(a.orgOf(next,'other'),a.orgOf(s,'other'));
 assert.equal(next.feedStores,s.feedStores);
 assert.equal(a.renameCompany(next,'org','Nouveau nom'),next);
});
test('nom vide, trop long, invité, session absente ou entreprise absente : aucun changement',()=>{
 const s=fixture();
 assert.throws(()=>a.renameCompany(s,'org',' '),/texte/);
 assert.throws(()=>a.renameCompany(s,'org','a'.repeat(71)),/texte/);
 assert.throws(()=>a.renameCompany({...s,session:'guest'},'org','Intrusion'),/PDG/);
 assert.throws(()=>a.renameCompany({...s,session:null},'org','Intrusion'),/PDG/);
 assert.throws(()=>a.renameCompany(s,'missing','Intrusion'),/PDG/);
 assert.equal(a.orgOf(s,'org').name,'Entreprise test');
});
test('le nouveau nom survit au redémarrage et apparaît dans la sauvegarde privée',async()=>{
 let raw=JSON.stringify(fixture());
 const db=createLocalState({getItem:async()=>raw,setItem:async(_,v)=>{raw=v;}});
 await db.load();const changed=await db.commit(s=>a.renameCompany(s,'org','Ferme renommée'));
 assert.equal(changed.backupMutation,1);
 const restored=await createLocalState({getItem:async()=>raw}).load();
 assert.equal(a.orgOf(restored,'org').name,'Ferme renommée');
 const packed=backup.pack(restored);
 assert.equal(a.orgOf(backup.unpack({format:1,count:packed.parts.length},packed.parts),'org').name,'Ferme renommée');
});
