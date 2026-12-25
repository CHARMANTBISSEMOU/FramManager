'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const a=require('../access/model.cjs'),i=require('../inventory/model.cjs'),p=require('./pharmacy.cjs'),r=require('./model.cjs');
const ids={orgId:'test-org',farmId:'test-north',bandId:'test-band'};
const {orgId:o,farmId:f,bandId:b}=ids,d='2024-01-03',d2='2024-01-04';
const farm=(s,id=f)=>a.orgOf(s,o).farms.find(x=>x.id===id);
const band=s=>farm(s).bands[0];
const stock=s=>farm(s).inventory.vet;
const draft=(s,date,data)=>a.updateBand(s,o,f,b,x=>r.saveDraft(x,date,data),'band.reports.write');
const row=(s,date,qty)=>({...p.select({id:'row',quantity:qty},p.choices(s,ids)[0],date)});
const save=(s,scope=d,start=0)=>p.save(s,ids,scope,()=>String(++start));
function fixture(){
 let s={...a.initialState(),session:'owner'};
 s=a.createCompany(s,{id:o,name:'Organisation fictive'});
 s=a.createFarm(s,o,{id:f,name:'Ferme nord'});
 s=a.createFarm(s,o,{id:'south',name:'Ferme sud'});
 s=a.createBand(s,o,f,{id:b,name:'Bande fictive',type:'Type fictif',arrivalDate:'2024-01-01',received:10});
 s=a.addFarmCatalogItem(s,o,f,'vetProducts','PRODUIT NORD').state;
 s=a.addFarmCatalogItem(s,o,f,'vetProducts','Ancien libellé').state;
 s=i.setModuleEnabled(s,o,'vet',true);
 for(const [farm,id,name] of [[f,'north-product','Produit Nord'],['south','south-product','Produit Sud']]){
  s=i.addItem(s,o,farm,'vet',{id,name,unit:'flacon'});
  s=i.setPrice(s,o,farm,'vet',id,{id:'price',effectiveDate:d,amount:farm===f?'800':'300'});
 }
 return i.recordMovement(s,o,f,'vet','north-product',{id:'in',date:'2024-01-02',quantity:'5',direction:'in',reason:'Stock de test'});
}
test('catalogue de la ferme et anciens libellés sans doublon ; stock et prix enregistrés avec le rapport',()=>{
 let s=fixture();
 assert.deepEqual(p.choices(s,ids).map(x=>x.name),['Produit Nord','Ancien libellé']);
 const v=row(s,d,'1,5');
 assert.equal(v.unit,'flacon');assert.equal(v.price,'800');
 s=save(draft(s,d,{products:[v]}));
 assert.equal(i.availableMilli(stock(s),'north-product'),3500);
 assert.equal(i.availableMilli(farm(s,'south').inventory.vet,'south-product'),0);
 assert.equal(r.journal(band(s))[0].amount,1200);
 assert.equal(save(s),s);
 assert.deepEqual(p.choices(s,{...ids,bandId:'incorrect'}),[]);
});
test('une correction ajuste la différence, conserve le prix et peut retirer la dernière ligne',()=>{
 let s=fixture();
 s=save(draft(s,d,{products:[row(s,d,'2')]}));
 s=i.setPrice(s,o,f,'vet','north-product',{id:'new',effectiveDate:d,amount:'900'});
 const prior=r.draftShape(band(s),d).products[0];
 assert.equal(p.select(prior,p.choices(s,ids)[0],d).price,'800');
 s=save(draft(s,d,{products:[{...prior,quantity:'1'}]}),d,1);
 assert.equal(stock(s).movements.at(-1).deltaMilli,1000);
 assert.throws(()=>i.reverseMovement(s,o,f,'vet',stock(s).movements.at(-1).id,{id:'rev',date:d,reason:'test'}),/rapport/);
 s=save(draft(s,d,{products:[]}),d,2);
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
 assert.equal(r.journal(band(s)).length,0);
});
test('un lot valide les deux journées même si le stock manque et ignore le jour vide',()=>{
 let s=fixture();
 s=draft(s,d,{products:[row(s,d,'2')]});
 s=draft(s,d2,{products:[row(s,d2,'4')]});
 s=draft(s,'2024-01-05',{products:[]});
 const scope={start:d,end:'2024-01-05'};
 s=save(s,scope);
 assert.equal(i.availableMilli(stock(s),'north-product'),-1000);
 assert.equal(r.records(band(s))[d2].products[0].quantity,4);
 assert.equal(Object.keys(r.reportDrafts(band(s))).length,1);
 s=save(draft(s,d2,{products:[row(s,d2,'3')]}),scope,2);
 assert.equal(Object.keys(r.records(band(s))).length,2);
 assert.equal(i.availableMilli(stock(s),'north-product'),0);
});
test('gestionnaire de la bande peut enregistrer, sans gérer le stock ni croiser les fermes',()=>{
 let s=fixture();
 const org=a.orgOf(s,o);
 s={...s,session:'writer',organisations:[{...org,members:[...org.members,{id:'writer',active:true,role:'manager',farms:[f],bands:[b]}]}]};
 assert.equal(i.canEdit(s,o,f,'vet'),false);
 s=save(draft(s,d,{products:[{id:'row',name:'Produit Sud',quantity:'1',catalogId:'south-product',unit:'flacon'}]}));
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
 s=save(draft(s,d,{products:[row(s,d,'1')]}),d,1);
 assert.equal(i.availableMilli(stock(s),'north-product'),4000);
 assert.throws(()=>save({...s,session:null}),/non autorisée/);
});
test('le rapport manuel reste possible module désactivé, prix vide différent de zéro',()=>{
 let s=i.setModuleEnabled(fixture(),o,'vet',false);
 assert.equal(p.choices(s,ids).some(x=>x.item),false);
 s=save(draft(s,d,{products:[{id:'manual',name:'Produit ponctuel',quantity:'1',price:''}]}));
 assert.equal(r.journal(band(s))[0].amount,null);
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
});

const boxed={id:'boxed',name:'Produit boîte',type:'boîte',measure:'g',capacity:'1000',count:'5',amount:'4500',boughtOn:d,effectiveDate:d};
const packageRow=(s,date,quantity,id='boxed')=>p.select({id:'pack-row',quantity},p.choices(s,ids).find(c=>c.item?.id===id),date);
test('cinq boîtes de 1 000 g, prix d’une seule boîte : stock en grammes et coût dans le bilan de la bande',()=>{
 let s=i.createVetProduct(fixture(),o,f,boxed);
 assert.equal(i.availableMilli(stock(s),'boxed'),5000000);
 assert.deepEqual(stock(s).movements.at(-1).purchase,{count:5,packaging:{type:'boîte',measure:'g',capacity:1000},amount:4500});
 const v=packageRow(s,d,'125');
 assert.equal(v.unit,'g');assert.equal(v.price,'4.5');
 s=save(draft(s,d,{products:[v]}));
 assert.equal(i.availableMilli(stock(s),'boxed'),4875000);
 assert.equal(r.journal(band(s))[0].amount,563);
 assert.equal(r.totalCharges(band(s)),563);
});
test('la contenance d’un flacon et le prix fractionnaire donnent le coût exact en millilitres',()=>{
 let s=i.createVetProduct(fixture(),o,f,{...boxed,id:'liquid',type:'flacon',measure:'ml',capacity:'3',count:'2',amount:'1'});
 const v=packageRow(s,d,'1,5','liquid');
 assert.equal(v.unit,'ml');assert.equal(v.price,'0.333333333333');
 s=save(draft(s,d,{products:[v]}));
 assert.equal(r.journal(band(s))[0].amount,1);
 assert.equal(i.availableMilli(stock(s),'liquid'),4500);
 const reopened=JSON.parse(JSON.stringify(s));
 assert.deepEqual(r.draftShape(band(reopened),d).products[0].priceBasis,{amount:1,capacity:3});
});
test('modifier le nom et la contenance conserve le stock et l’ancien tarif ; les usages suivants reprennent la nouvelle contenance',()=>{
 let s=i.createVetProduct(fixture(),o,f,boxed);
 s=save(draft(s,d,{products:[packageRow(s,d,'100')]}));
 s=i.editVetProduct(s,o,f,'boxed',{...boxed,id:'correction',name:'Produit corrigé',capacity:'500',effectiveDate:d2});
 assert.equal(i.availableMilli(stock(s),'boxed'),4900000);
 assert.equal(r.journal(band(s))[0].amount,450);
 assert.equal(packageRow(s,d,'100').price,'4.5');
 const next=packageRow(s,d2,'100');
 assert.equal(next.name,'Produit corrigé');assert.equal(next.price,'9');
 s=save(draft(s,d2,{products:[next]}),d2,1);
 assert.deepEqual(r.journal(band(s)).map(x=>x.amount),[900,450]);
 s=save(draft(s,d,{products:[{...r.draftShape(band(s),d).products[0],quantity:'50'}]}),d,2);
 assert.equal(i.availableMilli(stock(s),'boxed'),4850000);
 assert.throws(()=>i.editVetProduct(s,o,f,'boxed',{...boxed,id:'bad',measure:'ml'}),/déjà utilisée/);
});
test('achat et prix facultatifs ; archives et anciens produits ne sont pas réinterprétés',()=>{
 const s0=fixture();
 let s=i.createVetProduct(s0,o,f,{...boxed,count:'',amount:''});
 const v=packageRow(s,d,'3');
 assert.equal(v.price,'');
 s=save(draft(s,d,{products:[v]}));
 assert.equal(r.journal(band(s))[0].amount,null);
 assert.equal(i.availableMilli(stock(s),'boxed'),-3000);
 s=i.editVetProduct(s,o,f,'north-product',{name:'Nom changé',keepLegacy:true,effectiveDate:d});
 assert.equal(i.applicableVetPrice(stock(s).items[0],d).amount,800);
 assert.equal(i.availableMilli(stock(s),'north-product'),5000);
 assert.throws(()=>i.createVetProduct(s0,o,f,{...boxed,capacity:'0'}),/Contenance/);
 assert.throws(()=>i.createVetProduct(s0,o,f,{...boxed,count:'1,5'}),/nombre entier/);
 assert.throws(()=>i.createVetProduct({...s0,session:'unknown'},o,f,boxed),/droit/);
});
test('créer et utiliser est atomique : achat, produit et ligne du rapport sont persistés ensemble',()=>{
 const s=fixture(), input={purchaseMode:'bulk',name:'Nouveau vrac',measure:'kg',quantity:'1,5',total:'2250'};
 const source={products:[{id:'new-row',name:'',quantity:'500',price:''}]};
 const result=p.createAndSelect(s,ids,d,d2,input,'create-use',source,'new-row');
 assert.equal(i.availableMilli(stock(result.state),'create-use'),1500000);
 assert.equal(r.reportDrafts(band(result.state))[d].products[0].catalogId,'create-use');
 assert.equal(result.draft.products[0].price,''); // achat postérieur au rapport
 assert.equal(stock(s).items.some(x=>x.id==='create-use'),false);
 assert.throws(()=>p.createAndSelect(s,ids,d,d2,input,'discarded',source,'removed-row'),/ligne.*retirée/);
 assert.throws(()=>p.createAndSelect(s,{...ids,bandId:'unknown'},d,d2,input,'denied',source,'new-row'),/Bande non modifiable/);
 assert.equal(stock(s).items.some(x=>x.id==='denied'),false);
});

test('prix pharmacie : saisies multiples par nom normalisé, rattrapage des lignes anciennes et montant confirmé intact',()=>{
 let s=fixture();
 s=i.createVetProduct(s,o,f,{id:'med',name:'Vitamines Santé',purchaseMode:'bulk',measure:'g',quantity:'1000',total:'5000',effectiveDate:d,boughtOn:d});
 const used=(id,quantity,price='')=>({id,name:'  vitamines  sante ',unit:'g',quantity,price});
 s=save(draft(s,d,{products:[used('first','2')]}),d,10);
 assert.equal(r.records(band(s))[d].products[0].price,5);
 assert.equal(r.records(band(s))[d].products[0].catalogId,'med');
 s=save(draft(s,d2,{products:[used('second','4')]}),d2,11);
 assert.equal(r.records(band(s))[d2].products[0].price,5);
 const old='2024-01-05',earlier='2024-01-02';
 // Historical manual rows emulate the prior app, without matching catalog linkage.
 s=a.updateBand(s,o,f,b,x=>r.saveReport(x,old,{products:[used('legacy','3')]},'legacy-mutation'));
 s=a.updateBand(s,o,f,b,x=>r.saveReport(x,earlier,{products:[used('early','4')]},'early-mutation'));
 assert.equal(r.records(band(s))[old].products[0].price,null);
 s=i.refreshVetPrices(s,o,f,'refresh');
 assert.equal(r.records(band(s))[old].products[0].price,5);
 assert.equal(r.records(band(s))[earlier].products[0].price,null);
 assert.equal(i.availableMilli(stock(s),'med'),991000);
 assert.equal(i.refreshVetPrices(s,o,f,'again'),s);
 s=i.setPrice(s,o,f,'vet','med',{id:'new-quote',effectiveDate:d2,amount:'7'});
 assert.equal(r.records(band(s))[d2].products[0].price,5);
 const quote=i.vetReference(stock(s),stock(s).items.find(x=>x.id==='med'),d2);
 s=p.applyKnownPrice(s,ids,earlier,'early',quote,d2,'manual-quote');
 assert.equal(r.records(band(s))[earlier].products[0].price,7);
 assert.equal(i.availableMilli(stock(s),'med'),987000);
 assert.equal(r.records(band(s))[d].products[0].price,5);
});
test('produit déclaré sans fiche apparaît dans la pharmacie et rapprochement refuse ambiguïté ou unité différente',()=>{
 let s=fixture();s=a.updateBand(s,o,f,b,x=>r.saveReport(x,d,{products:[{id:'x',name:'Nouveau remède',quantity:'2',unit:'ml'}]},'declared'));
 assert.deepEqual(i.declaredVetProducts(farm(s),stock(s),a.orgOf(s,o),s.session),[{name:'Nouveau remède',unit:'ml'}]);
 const row=r.records(band(s))[d].products[0];assert.equal(i.matchVetItem({items:[{id:'x',name:row.name,unit:'g'}]},row),null);
 assert.equal(i.matchVetItem({items:[{id:'x',name:row.name,unit:'ml'},{id:'y',name:row.name,unit:'ml'}]},row),null);
 s=i.createVetProduct(s,o,f,{id:'new-med',name:row.name,purchaseMode:'bulk',measure:'ml',quantity:'100',total:'1000',effectiveDate:d,boughtOn:d});
 assert.equal(r.records(band(s))[d].products[0].price,10);assert.equal(r.records(band(s))[d].products[0].catalogId,'new-med');
 assert.deepEqual(i.declaredVetProducts(farm(s),stock(s),a.orgOf(s,o),s.session),[]);
});

test('mouvement déjà déduit : prix existant à la date remonte au rapport sans deuxième sortie',()=>{
 let s=fixture();s=i.createVetProduct(s,o,f,{id:'dose',name:'Dose réelle',purchaseMode:'bulk',measure:'ml',quantity:'100',total:'1000',effectiveDate:d,boughtOn:d});
 s=a.updateBand(s,o,f,b,x=>r.saveReport(x,d2,{products:[{id:'linked',catalogId:'dose',name:'Dose réelle',unit:'ml',quantity:'5'}]},'previous-version'));
 const original=r.records(band(s))[d2];const inventory=i.reconcileReports(stock(s),b,[original],s.session,'vet');
 s={...s,organisations:s.organisations.map(org=>({...org,farms:org.farms.map(farm=>farm.id===f?{...farm,inventory:{...farm.inventory,vet:inventory}}:farm)}))};
 assert.equal(original.products[0].price,null);assert.equal(i.availableMilli(stock(s),'dose'),95000);assert(i.hasRepairableVetPrices(s,o,f));
 const fixed=i.refreshVetPrices(s,o,f,'repair-existing');assert.equal(r.records(band(fixed))[d2].products[0].price,10);assert.equal(r.journal(band(fixed))[0].amount,50);
 assert.deepEqual(stock(fixed),inventory);assert(!i.hasRepairableVetPrices(fixed,o,f));
 assert.equal(r.records(band(fixed))[d2].products[0].quantity,5);
});
