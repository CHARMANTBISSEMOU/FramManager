"use strict";
// Deliberately fail closed outside the local Firebase emulator.
const {test,after}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const admin=require("node:module").createRequire(require.resolve("../admin-console/package.json"));
const {initializeApp,deleteApp}=admin("firebase-admin/app");
const {getFirestore}=admin("firebase-admin/firestore");
const {initializeTestEnvironment,assertFails}=require("@firebase/rules-unit-testing");
const {doc,getDoc,setDoc,deleteDoc}=require("firebase/firestore");
const {sharedBudget}=require("../admin-console/poultry-budget.cjs");
const projectId="demo-frammanager";
if(process.env.FIRESTORE_EMULATOR_HOST!=="127.0.0.1:8080"||process.env.GCLOUD_PROJECT!==projectId)throw Error("Émulateur local requis");
const app=initializeApp({projectId},"poultry-budget");
const db=getFirestore(app);
let environment;
after(async()=>{await environment?.cleanup();await db.terminate();await deleteApp(app);});
test("Firestore : plafond atomique concurrent, persistance et interdiction de lecture/écriture cliente",async()=>{
 environment=await initializeTestEnvironment({projectId,firestore:{host:"127.0.0.1",port:8080,rules:fs.readFileSync(__dirname+"/support-pilot.rules","utf8")}});
 const ref=db.collection("poultryPrivate").doc("inference-budget");
 await ref.delete();
 let time=10*86400000;
 const args={db,limit:3,now:()=>time};
 const results=await Promise.all(Array.from({length:8},()=>sharedBudget(args)()));
 assert.equal(results.filter(Boolean).length,3);
 assert.deepEqual((await ref.get()).data(),{day:10,count:3});
 assert.equal(await sharedBudget(args)(),false);
 for(const ctx of [environment.unauthenticatedContext(),environment.authenticatedContext("test-user",{email_verified:true}),environment.authenticatedContext("test-admin",{email_verified:true,admin:true,role:"super-admin"})]){
  const client=doc(ctx.firestore(),"poultryPrivate","inference-budget");
  await assertFails(getDoc(client));await assertFails(setDoc(client,{day:10,count:0}));await assertFails(deleteDoc(client));
  const grant=doc(ctx.firestore(),"poultryAccess","test-user");
  await assertFails(getDoc(grant));await assertFails(setDoc(grant,{enabled:true,scopes:[]}));await assertFails(deleteDoc(grant));
 }
 time+=86400000;
 assert.equal(await sharedBudget(args)(),true);
 assert.deepEqual((await ref.get()).data(),{day:11,count:1});
 await ref.delete();
});
