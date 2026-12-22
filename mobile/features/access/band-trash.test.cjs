'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('./model.cjs'),p=require('./local-profile.cjs'),inv=require('../inventory/model.cjs');
const ff=require('../feedForecast/model.cjs'),vf=require('../vetForecast/model.cjs'),recipes=require('../feed/recipes.cjs'),backup=require('../cloudBackup/model.cjs'),{createLocalState}=require('../storage/local-state.cjs');
function fixture(){
 let s=p.createLocalProfile(a.initialState(),'local-owner-demo','Propriétaire');
 s=a.createCompany(s,{id:'org',name:'Entreprise'});
 s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});
 s=inv.setModuleEnabled(s,'org','vet',true);
 for(const b of ['flock1','flock2','flock3','active']){
  s=a.createBand(s,'org','farm',{id:b,name:'Bande '+b,arrivalDate:'2026-01-01',type:'Poulets de chair',received:100});
  s=a.updateBand(s,'org','farm',b,x=>({...x,costs:123,sales:900,reports:{'2026-01-01':{date:'2026-01-01',sacks:2,products:[]}}}));
  if(b!=='active')s=a.archiveBand(s,'org','farm',b,'2026-01-01T12:00:00Z');
 }
 return s;
}
const farm=s=>s.organisations[0].farms[0],time='2026-01-02T00:00:00Z';
const remove=(s,id)=>a.trashBand(s,'org','farm',id,'Bande '+id,time);
test('suppression restaurable exclut archives et prévisions, conserve l’état complet et interdit modification/id réutilisé',()=>{
 const s=fixture(),before=farm(s).bands[0],originalInventory=farm(s).inventory;
 assert.equal(ff.histories(s,'org','farm').length,3);
 assert.equal(vf.history(s,{orgId:'org',farmId:'farm'}).archived.length,3);
 const removed=remove(s,'flock1');
 assert.deepEqual(farm(removed).trashedBands[0],{band:before,deletedAt:time,deletedBy:s.session});
 assert.equal(farm(removed).inventory,originalInventory);
 assert.equal(ff.histories(removed,'org','farm').length,2);
 assert.equal(vf.history(removed,{orgId:'org',farmId:'farm'}).archived.length,2);
 assert.equal(farm(removed).bands.reduce((n,b)=>n+b.costs,0),369);
 assert.throws(()=>a.updateBand(removed,'org','farm','flock1',b=>b),/non modifiable/);
 assert.throws(()=>a.createBand(removed,'org','farm',{id:'flock1',name:'Autre',type:'Poulets',arrivalDate:'2026-01-01',received:1}),/corbeille/);
 assert.throws(()=>remove(removed,'flock1'),/indisponible/);
 const restored=a.restoreBand(removed,'org','farm','flock1');
 assert.deepEqual(farm(restored).bands.at(-1),before);
 assert.equal(ff.histories(restored,'org','farm').length,3);
 assert.equal(farm(restored).trashedBands.length,0);
});
test('permission explicite, confirmation du nom, retrait ferme et accès restauré interdits après révocation',()=>{
 let s=fixture();
 assert.throws(()=>a.trashBand(s,'org','farm','active','Bande autre',time),/exactement/);
 const o=s.organisations[0];o.roles.push({id:'custom',label:'Gestion',rights:['band.manage']});
 o.members.push({id:'manager',active:true,role:'custom',farms:['farm'],bands:['active']});
 const acting={...s,session:'manager'};
 assert.throws(()=>remove(acting,'active'),/non autorisée/);
 o.roles.at(-1).rights.push('band.delete');
 const removed=remove(acting,'active');
 assert.equal(a.trashEntries(removed.organisations[0],'manager',farm(removed)).length,1);
 const owner={...removed,session:s.session},revoked=a.revokeFarm(owner,'org','farm','manager');
 const revokedActor={...revoked,session:'manager'};
 assert.throws(()=>a.restoreBand(revokedActor,'org','farm','active'),/indisponible/);
 assert.deepEqual(a.trashEntries(revokedActor.organisations[0],'manager',farm(revokedActor)),[]);
 assert.equal(a.restoreBand(revoked,'org','farm','active').organisations[0].farms[0].bands.at(-1).id,'active');
});
test('corbeille persiste avec l’enregistrement local et sauvegarde Firebase existante',async()=>{
 let s=fixture(),raw=JSON.stringify(s);const storage={getItem:async()=>raw,setItem:async(_,v)=>{raw=v;}};
 let store=createLocalState(storage);await store.load();
 const deleted=await store.commit(s=>remove(s,'active'));
 const snapshot=backup.pack(deleted);
 const decoded=backup.unpack({format:snapshot.format,count:snapshot.parts.length},snapshot.parts);
 assert.deepEqual(farm(decoded).trashedBands,farm(deleted).trashedBands);
 store=createLocalState(storage);const opened=await store.load();assert.equal(farm(opened).bands.length,3);
 assert.deepEqual(a.activeBands(farm(opened)),[]);
 const restored=await store.commit(s=>a.restoreBand(s,'org','farm','active'));
 assert.equal(a.activeBands(farm(restored)).length,1);
});
