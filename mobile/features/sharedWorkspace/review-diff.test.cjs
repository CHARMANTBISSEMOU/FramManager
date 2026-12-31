'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {differences,entrySummary}=require('./review-diff.cjs');
const periods=require('./period.cjs');
test('exact changed report fields and independent photo references; no secret/image bytes rendered',()=>{
 const before={deaths:2,sacks:3,products:[{id:'a',name:'Inconnu',quantity:5,unit:'g',photoId:'old-photo-fake',photoB64:'IMAGE_BYTES'}]};
 const after={deaths:4,sacks:3,products:[{id:'a',name:'Inconnu',quantity:5,unit:'ml',photoId:'new-photo-fake',photoB64:'IMAGE_BYTES_CHANGED'}]};
 const changed=differences('report',before,after);
 a.deepEqual(changed.map(x=>x.label),['Mortalités','Produit Inconnu · Unité','Produit Inconnu · Photo du produit']);
 a.deepEqual(changed[0],{label:'Mortalités',before:'2',after:'4'});
 a(!JSON.stringify(changed).includes('IMAGE_BYTES'));
});
test('period review receipt is durable before removing original draft; official and pending counts distinct',async()=>{
 const scope={orgId:'org',farmId:'farm',bandId:'band'},uid='member',band={arrivalDate:'2026-12-01',archived:false},date='2026-12-02';
 const key=periods.dateKey(periods.draftPrefix(uid,scope,'report'),date),draft={payload:{deaths:2,sacks:1,products:[]},mutationId:'request-123',baseRevision:1};
 const map=new Map([[key,JSON.stringify(draft)]]),storage={getAllKeys:async()=>[...map.keys()],getItem:async k=>map.get(k)??null,setItem:async(k,v)=>map.set(k,v),removeItem:async k=>{a.ok(map.has(periods.reviewKey(k)));map.delete(k);}};
 const api={save:async(...args)=>{a.deepEqual(args.at(-1),{reviewExisting:true});return {date,reviewPending:true,proposal:{id:'request-123',status:'pending'}};}};
 const result=await periods.savePeriodDrafts({storage,api,scope,kind:'report',uid,band,period:{start:date,end:date}});
 a.equal(result.saved.length,0);a.equal(result.proposed.length,1);a.equal(map.has(key),false);
 a.deepEqual(JSON.parse(map.get(periods.reviewKey(key))),{id:'request-123'});
});

test('new sale shows one readable summary, never the technical identifier or unchanged fields',()=>{
 const payload={lines:[{id:'mybj4mqz-cebldbxp',label:'',quantity:5,unitPrice:3500,discount:0,net:17500}]};
 const normal=s=>s.replace(/\s+/g,' ');
 a.equal(normal(entrySummary('sale',payload)),'5 poulets × 3 500 FCFA · Total 17 500 FCFA');
 const result=differences('sale',null,payload);
 a.equal(result.length,1);a.equal(normal(result[0].after),normal(entrySummary('sale',payload)));
 a(!JSON.stringify(result).includes('mybj4mqz-cebldbxp'));
 const updated={lines:[{...payload.lines[0],label:null,quantity:6,net:21000}]};
 const diff=differences('sale',payload,updated);
 a.deepEqual(diff.map(x=>x.label),['Vente n° 1 · Quantité vendue','Vente n° 1 · Total net']);
 a(!JSON.stringify(diff).includes('mybj4mqz-cebldbxp'));
});
test('photo replacement and pharmacy association do not leak technical identifiers',()=>{
 const before={products:[{id:'private-row-id',name:'Vitamines',photoId:'secret-old-photo',catalogId:'secret-old-catalog'}]};
 const after={products:[{...before.products[0],photoId:'secret-new-photo',catalogId:'secret-new-catalog'}]};
 const result=differences('report',before,after);
 a.equal(result.length,2);a(!JSON.stringify(result).includes('secret-'));a(!JSON.stringify(result).includes('private-row-id'));
});
