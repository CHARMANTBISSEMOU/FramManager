'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const sales=require('../sales/model.cjs'),{normalize,equivalentPayload}=require('./records.cjs'),p=require('./period.cjs');
const day='2026-12-31';
const first={id:'client-line-a',label:'',quantity:'5',unitPrice:'3500',discount:'0'};
const empty={id:'client-line-blank',label:' ',quantity:'',unitPrice:'',discount:'0'};
test('une vente valide accompagnée de lignes vides à remise zéro est conservée exactement une fois',()=>{
 const result=normalize('sale',day,{lines:[empty,first,{...empty,id:'empty-2',discount:0}]});
 a.equal(result.lines.length,1);a.equal(result.lines[0].quantity,5);a.equal(result.lines[0].net,17500);
 a.equal(sales.saleEntered([empty]),false);a.equal(p.shouldSend('sale',{payload:{lines:[empty]}}),false);
 for(const line of [{...empty,quantity:'3'},{...empty,unitPrice:'500'},{...empty,discount:'3'},{...empty,discount:'abc'}]){
  a.equal(sales.saleEntered([line]),true);a.throws(()=>normalize('sale',day,{lines:[first,line]}),/Ligne/);
 }
});
test('deux saisies mêmes valeurs avec identifiants de ligne renouvelés ne sont pas des modifications',()=>{
 const a1={lines:[first,empty]},b1={lines:[{...first,id:'client-line-b',quantity:5,unitPrice:3500,discount:0}]};
 a.equal(equivalentPayload('sale',day,a1,b1),true);
 a.equal(equivalentPayload('sale',day,a1,{lines:[{...first,quantity:6}]}),false);
 a.equal(equivalentPayload('sale',day,a1,{lines:[first,{...first,id:'other-line'}]}),false);
 a.equal(equivalentPayload('sale',day,a1,{deleted:true,lines:[]}),false);
});
test('la dernière proposition personnelle remplace l’ancienne dans la saisie locale et reste éditable',()=>{
 let n=0;const id=()=>String(++n),blank=()=>({lines:[]});
 const official={revision:1,payload:{lines:[first]}};
 const version=(n,qty)=>({id:'proposal-'+n,status:'pending',observedRevision:1,payload:{lines:[{...first,quantity:qty}]}});
 const v2=version(2,6),v3=version(3,7);
 const state2=p.refreshedDraft(null,official,blank,id,v2);a.equal(state2.payload.lines[0].quantity,6);
 a.strictEqual(p.refreshedDraft(state2,official,blank,id,v2),state2);
 const state3=p.refreshedDraft(state2,official,blank,id,v3);a.equal(state3.payload.lines[0].quantity,7);a.notEqual(state3.mutationId,state2.mutationId);
 a.strictEqual(p.refreshedDraft(state3,official,blank,id,v3),state3);
 const decided=p.refreshedDraft(state3,{...official,revision:2,payload:v2.payload},blank,id,{...v3,status:'rejected'});
 a.equal(decided.payload.lines[0].quantity,6);a.equal(decided.baseRevision,2);a.equal(decided.sourceProposalId,undefined);
 const tombstone={revision:2,payload:null};
 const afterRestore=p.refreshedDraft(null,tombstone,blank,id,v3);
 a.equal(afterRestore.baseRevision,2);a.equal(afterRestore.payload.lines[0].quantity,7);a.equal(sales.compute(afterRestore.payload.lines).net,24500);
});
test('reçu persistant : un enregistrement répété compare à la dernière proposition, pas seulement à Firebase',async()=>{
 const scope={orgId:'org',farmId:'farm',bandId:'band'},uid='employee',key=p.dateKey(p.draftPrefix(uid,scope,'sale'),day);
 const map=new Map([[key,JSON.stringify({payload:{lines:[first]},mutationId:'employee-retry-01',baseRevision:1})]]);
 const storage={getAllKeys:async()=>[...map.keys()],getItem:async k=>map.get(k)??null,setItem:async(k,v)=>map.set(k,v),removeItem:async k=>map.delete(k)};
 const proposal={id:'previous-proposal',status:'pending',observedRevision:1,payload:{lines:[{...first,quantity:7}]}};
 await p.rememberReview(storage,key,proposal);a.deepEqual((await p.readReview(storage,key)).proposal,proposal);
 const opts=await p.employeeSaveOptions(storage,key);a.deepEqual(opts,{reviewExisting:true,previousProposalId:'previous-proposal'});
 const result=await p.savePeriodDrafts({storage,api:{save:async(...args)=>{a.deepEqual(args.at(-1),opts);a.equal(JSON.parse(map.get(key)).attempted,true);return {date:day,reviewPending:true,proposal};}},scope,uid,kind:'sale',band:{arrivalDate:day},period:{start:day,end:day}});
 a.equal(result.proposed.length,1);a(!map.has(key));a.equal((await p.readReview(storage,key)).id,'previous-proposal');
});
