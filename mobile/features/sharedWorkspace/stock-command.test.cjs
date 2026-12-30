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

function vetFixture(){
 let s=inv.setModuleEnabled(fixture(),'org','vet',true);
 return inv.addItem(s,'org','farm','vet',{id:'vit-fake',name:'Vitamine fictive',unit:'g'});
}
const purchaseInput={kind:'vet',itemId:'vit-fake',unit:'g',measure:'kg',direction:'purchase',date:'2026-12-02',quantity:'1,25',amountTotal:'12 500'};
test('remote priced purchase converts kg to g and uses actual receipt as reference',()=>{
 const payload=normalizeMovement(purchaseInput),cmd={id:'remote-purchase-01',writerUid:'employee',payload};
 assert.equal(payload.quantityMilli,1250000);assert.equal(payload.amountTotal,12500);
 const next=applyMovement(vetFixture(),scope,cmd),data=inv.list(next,'org','farm','vet');
 assert.equal(inv.availableMilli(data,'vit-fake'),1250000);
 assert.equal(data.movements[0].receipt.amountTotal,12500);
 assert.equal(inv.vetPriceFields(inv.vetReference(data,data.items[0],'2026-12-03')).price,'10');
 assert.equal(inv.vetReference(data,data.items[0],'2026-12-01'),null);
 assert.strictEqual(applyMovement(next,scope,cmd),next);
 assert.throws(()=>applyMovement(next,scope,{...cmd,payload:{...payload,amountTotal:100}}),/Identifiant/);
});
test('remote purchase without price can be completed without duplicate stock',()=>{
 const cmd={id:'remote-purchase-02',writerUid:'employee',payload:normalizeMovement({...purchaseInput,amountTotal:''})};
 const next=applyMovement(vetFixture(),scope,cmd),data=inv.list(next,'org','farm','vet');
 assert.equal(data.movements[0].receipt.amountTotal,null);
 const completed=inv.completeVetPurchasePrice(next,'org','farm','vit-fake',data.movements[0].id,{id:'price-edit-01',total:12500});
 assert.equal(inv.availableMilli(inv.list(completed,'org','farm','vet'),'vit-fake'),1250000);
 assert.strictEqual(applyMovement(completed,scope,cmd),completed);
 assert.throws(()=>normalizeMovement({...purchaseInput,measure:'L'}),/incompatible/);
 assert.throws(()=>normalizeMovement({...purchaseInput,kind:'feed',unit:'sac'}),/vétérinaire/);
 assert.throws(()=>normalizeMovement({...purchaseInput,direction:'out',reason:'Consommation'}),/Prix total/);
 assert.equal(normalizeMovement({...purchaseInput,amountTotal:'0'}).amountTotal,0);
});

test('priced receipt fills matching unpaid consumption, never changes confirmed or earlier charges',()=>{
 const reports=require('../reports/model.cjs'),{getBand}=require('./reconcile.cjs');
 const bandScope={...scope,bandId:'band'};
 let s=a.createBand(vetFixture(),'org','farm',{id:'band',name:'Bande fictive',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
 const record=(date,id,price)=>s=a.updateBand(s,'org','farm','band',b=>reports.saveReport(b,date,{products:[{id,name:'Vitamine fictive',unit:'g',catalogId:'vit-fake',quantity:100,price}]},'report-'+id),'band.reports.write');
 record('2026-12-01','before','');record('2026-12-02','priced','8');record('2026-12-03','pending','');
 const cmd={id:'remote-purchase-03',writerUid:'employee',payload:normalizeMovement(purchaseInput)};
 const next=applyMovement(s,scope,cmd),band=getBand(next,bandScope);
 assert.equal(band.reports['2026-12-01'].products[0].price,null);
 assert.equal(band.reports['2026-12-02'].products[0].price,8);
 assert.equal(band.reports['2026-12-03'].products[0].price,10);
 assert.equal(reports.totalCharges(band),1800);
 assert.strictEqual(applyMovement(next,scope,cmd),next);
});

const creationInput={kind:'vet',itemId:'new-vet-123',unit:'ml',direction:'create-vet',date:'2026-12-02',productName:'Produit fictif',category:'Vitamines'};
test('a new remote product can be created with no purchase and re-sent without duplicate',()=>{
 const cmd={id:'remote-create-01',writerUid:'employee',payload:normalizeMovement(creationInput)};
 const next=applyMovement(vetFixture(),scope,cmd),data=inv.list(next,'org','farm','vet');
 assert.equal(cmd.payload.quantityMilli,0);assert.equal(data.items.at(-1).category,'Vitamines');assert.equal(data.items.at(-1).unit,'ml');
 assert.equal(data.movements.length,0);assert.strictEqual(applyMovement(next,scope,cmd),next);
 assert.throws(()=>applyMovement(next,scope,{...cmd,id:'remote-create-02'}),/Identifiant/);
 assert.throws(()=>applyMovement(next,scope,{...cmd,payload:{...cmd.payload,itemId:'new-other',productName:'Produit fictif'}}),/existe déjà/);
 assert.throws(()=>normalizeMovement({...creationInput,amountTotal:500}),/quantité/);
});
test('new remote product with 1 L and price becomes a precise receipt and prices report by name',()=>{
 const reports=require('../reports/model.cjs'),{getBand}=require('./reconcile.cjs'),bandScope={...scope,bandId:'band'};
 let s=a.createBand(vetFixture(),'org','farm',{id:'band',name:'Bande fictive',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
 s=a.updateBand(s,'org','farm','band',b=>reports.saveReport(b,'2026-12-03',{products:[{id:'prod1',name:'Produit fictif',unit:'ml',quantity:10,price:''}]},'pending-report-1'),'band.reports.write');
 const cmd={id:'remote-create-03',writerUid:'employee',payload:normalizeMovement({...creationInput,measure:'L',quantity:'1',amountTotal:5000})};
 const next=applyMovement(s,scope,cmd),data=inv.list(next,'org','farm','vet');
 assert.equal(data.movements.find(x=>x.id===creationInput.itemId).receipt.amountTotal,5000);
 assert.equal(getBand(next,bandScope).reports['2026-12-03'].products[0].price,5);
 assert.equal(inv.availableMilli(data,creationInput.itemId),990000);
 assert.strictEqual(applyMovement(next,scope,cmd),next);
});

test('employee can complete a specific unpriced remote receipt; no change to quantity or old prices',()=>{
 const purchased={id:'remote-missing-price-01',writerUid:'employee',payload:normalizeMovement({...purchaseInput,amountTotal:''})};
 const first=applyMovement(vetFixture(),scope,purchased);
 const cmd={id:'remote-complete-price-01',writerUid:'employee',payload:normalizeMovement({kind:'vet',itemId:purchaseInput.itemId,unit:'g',direction:'complete-price',date:purchaseInput.date,receiptId:'shared-stock-'+purchased.id,amountTotal:12500})};
 const next=applyMovement(first,scope,cmd),data=inv.list(next,'org','farm','vet');
 assert.equal(data.movements.length,1);assert.equal(data.movements[0].receipt.amountTotal,12500);
 assert.equal(inv.availableMilli(data,purchaseInput.itemId),1250000);assert.strictEqual(applyMovement(next,scope,cmd),next);
 assert.throws(()=>applyMovement(next,scope,{...cmd,writerUid:'other'}),/Identifiant/);
 assert.throws(()=>applyMovement(next,scope,{...cmd,id:'remote-complete-price-02'}),/déjà valorisé/);
 assert.throws(()=>normalizeMovement({...cmd.payload,receiptId:'',amountTotal:100}),/achat/);
});
