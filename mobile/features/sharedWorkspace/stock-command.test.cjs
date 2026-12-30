'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),a=require('../access/model.cjs'),inv=require('../inventory/model.cjs');
const {createLocalProfile}=require('../access/local-profile.cjs'),{applyMovement,normalizeMovement}=require('./stock-command.cjs'),{syncStockCommands}=require('./stock-sync.cjs');
const scope={orgId:'org',farmId:'farm'},input={kind:'feed',itemId:'feed-item',unit:'sac',direction:'out',date:'2026-12-01',quantity:'10,5',reason:'Déclaration employé'};
function fixture(){
 let s=createLocalProfile(a.initialState(),'local-owner-inventory','PDG fictif');s=a.createCompany(s,{id:'org',name:'Entreprise'});s=a.createFarm(s,'org',{id:'farm',name:'Ferme'});s=inv.setModuleEnabled(s,'org','feed',true);
 s=inv.addItem(s,'org','farm','feed',{id:'feed-item',name:'Aliment fictif',unit:'sac'});
 return inv.recordMovement(s,'org','farm','feed','feed-item',{id:'initial-purchase',date:'2026-12-01',direction:'in',quantity:1,reason:'Achat'});
}
const command={id:'remote-command-01',writerUid:'member-online',payload:normalizeMovement(input),status:'pending'};
test('remote declared stock overdraw is kept with audit identity; replay cannot subtract twice',()=>{
 const s=fixture(),next=applyMovement(s,scope,command),data=inv.list(next,'org','farm','feed');
 assert.equal(inv.availableMilli(data,'feed-item'),-9500);
 const movement=data.movements.find(x=>x.sharedCommandId===command.id);
 assert.equal(movement.sharedWriterUid,'member-online');assert.equal(movement.deltaMilli,-10500);
 assert.strictEqual(applyMovement(next,scope,command),next);
 assert.throws(()=>applyMovement(next,scope,{...command,writerUid:'other'}),/Identifiant/);
 assert.throws(()=>applyMovement(s,scope,{...command,payload:{...command.payload,unit:'ml'}}),/invalide/);
});
test('owner applies to SQLite state before acknowledgement; retries survive a network failure',async()=>{
 let state=fixture(),acked=[],fail=true;
 const api={listStockCommands:async()=>({items:[command],invalid:[]}),acknowledgeStockCommand:async(s,id,status)=>{if(fail)throw Error('offline');acked.push(status);}};
 const sync=()=>syncStockCommands({api,scope,uid:'owner',getState:()=>state,commit:async f=>state=f(state)});
 await assert.rejects(sync(),/offline/);assert.equal(inv.availableMilli(inv.list(state,'org','farm','feed'),'feed-item'),-9500);
 fail=false;assert.equal((await sync()).applied,1);assert.deepEqual(acked,['applied']);
 assert.equal(inv.availableMilli(inv.list(state,'org','farm','feed'),'feed-item'),-9500);
});
