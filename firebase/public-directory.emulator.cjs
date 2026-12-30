'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createPublicDirectory,COLLECTION,CLAIMS}=require('../mobile/features/publicDirectory/transport.cjs');
const projectId='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Émulateurs locaux requis.');
const root=F+'/v1/projects/'+projectId+'/databases/(default)/documents';
const auth=()=>createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
const dir=a=>createPublicDirectory({projectId,auth:a,emulatorOrigin:F});
async function verify(email){
 const a=auth();await a.signUp(email,'Fictif-directory-782!');
 await a.sendVerification();
 const codes=await (await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json();
 const code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.equal(typeof code,'string');
 assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);
 assert.equal(await a.recheckVerification(),true);return a;
}
test('deux téléphones indépendants, publication authentifiée, consultation anonyme, accès privé refusé et retrait',async()=>{
 const owner=await verify('public-owner@example.invalid'),other=await verify('public-other@example.invalid');
 const unverified=auth();await unverified.signUp('public-unverified@example.invalid','Fictif-782!');
 const uid=owner.getCurrentUser().uid,otherId=other.getCurrentUser().uid;
 const card={id:'company-fictive',name:'Entreprise fictive',description:'Fiche publique',registered:'Décembre 2026',published:true};
 assert.deepEqual((await dir(null).list()).cards,[]);
 await assert.rejects(dir(unverified).publish(card,unverified.getCurrentUser().uid),/vérifiée/);
 assert.deepEqual(await dir(owner).publish(card,uid),card);
 assert.deepEqual((await dir(null).list()).cards,[card]);
 assert.deepEqual(await dir(other).get(card.id),card);
 await assert.rejects(dir(other).publish({...card,name:'Usurpation'},otherId),/refusé|autre compte/);
 await assert.rejects(dir(other).remove(card.id,otherId),/refusé|autre compte/);
 assert.equal((await fetch(root+'/'+CLAIMS+'/'+card.id)).status,403);
 assert.equal((await fetch(root+'/backupVaults/'+uid)).status,403);
 assert.equal((await fetch(root+'/organisations/'+card.id)).status,403);
 const token=await owner.getIdToken();
 const fields={name:{stringValue:'Fraude'},description:{stringValue:''},registered:{stringValue:'Décembre'},published:{booleanValue:true},capital:{integerValue:'10'}};
 const bad=await fetch(root+'/'+COLLECTION+'/'+card.id,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields})});
 assert.equal(bad.status,403,'aucun champ privé supplémentaire');
 assert.equal((await fetch(root+'/'+COLLECTION)).status,403,'requête non filtrée refusée');
 assert.deepEqual(await dir(owner).publish({...card,name:'Renommée'},uid),{...card,name:'Renommée'});
 assert.equal(await dir(owner).remove(card.id,uid),true);
 assert.equal(await dir(null).get(card.id),null);assert.deepEqual((await dir(other).list()).cards,[]);
 await assert.rejects(dir(other).publish(card,otherId),/refusé|autre compte/);
 assert.deepEqual(await dir(owner).publish(card,uid),card);
 // 31 entries exercise the real query cursor, not merely a mock.
 for(let offset=0;offset<30;offset+=5)await Promise.all(Array.from({length:5},(_,i)=>dir(owner).publish({...card,id:'page-'+String(offset+i).padStart(2,'0'),name:'Fictive '+(offset+i)},uid)));
 const first=await dir(null).list(),second=await dir(null).list(first.next);
 assert.equal(first.cards.length,30);assert.equal(second.cards.length,1);
 assert.equal(new Set([...first.cards,...second.cards].map(x=>x.id)).size,31);assert.equal(second.next,null);
});
