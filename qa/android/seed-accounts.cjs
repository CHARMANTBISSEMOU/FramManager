'use strict';
const assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../../mobile/features/access/firebase-auth.cjs');
const projectId='demo-frammanager',A='http://127.0.0.1:9099';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Emulator-only fixture');
const password='FramQANative1234';
(async()=>{
 for(const role of ['owner','member']){
  const email='native-'+role+'@example.invalid';
  const auth=createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
  await auth.signUp(email,password);await auth.sendVerification();
  const codes=await(await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json();
  const code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
  assert.ok(code);assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);
  assert.equal(await auth.recheckVerification(),true);
 }
 console.log('Two verified fictitious identities prepared, emulator only.');
})().catch(e=>{console.error(e);process.exitCode=1;});
