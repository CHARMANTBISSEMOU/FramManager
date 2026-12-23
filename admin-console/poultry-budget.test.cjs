const test=require("node:test"),assert=require("node:assert/strict");
const {sharedBudget}=require("./poultry-budget.cjs");
function fixture(){
 let data,queue=Promise.resolve();
 return {read:()=>data,db:{collection:name=>({doc:id=>name+"/"+id}),runTransaction(fn){
  const run=queue.then(()=>fn({get:async()=>({exists:!!data,data:()=>structuredClone(data)}),set:(_,v)=>data=structuredClone(v)}));
  queue=run.catch(()=>{});return run;
 }}};
}
test("le plafond quotidien est partagé entre deux instances et survit à leur recréation",async()=>{
 const {db,read}=fixture();let at=86400000;
 const args={db,now:()=>at,limit:3};
 const a=sharedBudget(args),b=sharedBudget(args);
 assert.deepEqual(await Promise.all([a(),b(),a(),b()]),[true,true,true,false]);
 assert.deepEqual(read(),{day:1,count:3});
 assert.equal(await sharedBudget(args)(),false);
 at+=86400000;assert.equal(await sharedBudget(args)(),true);
 assert.deepEqual(read(),{day:2,count:1});
 at=0;await assert.rejects(a());
});
test("aucun plafond invalide ni compteur indisponible",async()=>{
 const {db}=fixture();
 for(const limit of [0,Infinity,NaN,1.5,1001])assert.throws(()=>sharedBudget({db,limit}));
 const deny=sharedBudget({db:{...db,runTransaction:async()=>{throw Error("offline");}}});
 await assert.rejects(deny());
});
