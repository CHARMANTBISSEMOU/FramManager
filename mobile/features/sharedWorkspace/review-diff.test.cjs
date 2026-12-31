'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {differences}=require('./review-diff.cjs');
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
