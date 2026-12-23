'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{prepareNativeAdmin}=require('./bootstrap-native-admin.cjs');
test('préparation sans mutation, compte isolé vérifié avec TOTP, activation explicite et échec fermé',async()=>{
 let user={uid:'test-admin',emailVerified:true,email:'admin@example.invalid',multiFactor:{enrolledFactors:[{factorId:'totp'}]},customClaims:{unrelated:true}},grant,hasBackup=false,fail=false,writes=0;
 const auth={getUser:async()=>user,setCustomUserClaims:async(uid,claims)=>{writes++;if(fail)throw Error();user={...user,customClaims:claims};}};
 const db={collection:c=>({doc:()=>c==='backupVaults'?{get:async()=>({exists:hasBackup})}:{get:async()=>({data:()=>grant}),create:async v=>{writes++;grant=v;},update:async v=>{writes++;grant={...grant,...v};}}})};
 const options={auth,db,uid:'test-admin',backupUid:'test-backup',email:user.email};
 a.equal((await prepareNativeAdmin(options)).status,'pret');a.equal(writes,0);
 await a.rejects(prepareNativeAdmin({...options,backupUid:'test-admin'}));
 hasBackup=true;await a.rejects(prepareNativeAdmin(options));hasBackup=false;
 await a.rejects(prepareNativeAdmin({...options,apply:true,confirmation:'wrong'}));a.equal(writes,0);
 fail=true;await a.rejects(prepareNativeAdmin({...options,apply:true,confirmation:'ACTIVER test-admin'}));a.equal(grant.active,false);
 grant=undefined;fail=false;const result=await prepareNativeAdmin({...options,apply:true,confirmation:'ACTIVER test-admin'});
 a.equal(result.status,'active');a.equal(grant.active,true);a.equal(user.customClaims.unrelated,true);a.equal(user.customClaims.frammanagerGlobalAdmin,true);
 await a.rejects(prepareNativeAdmin(options)); // never silently overwrite
});
