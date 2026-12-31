'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createPublicDirectory}=require('../mobile/features/publicDirectory/transport.cjs');
const {createJoinRequests}=require('../mobile/features/publicDirectory/join.cjs');
const {createSharedRecords}=require('../mobile/features/sharedWorkspace/records.cjs');
const projectId=process.env.GCLOUD_PROJECT,authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST,fireHost=process.env.FIRESTORE_EMULATOR_HOST;
if(!['demo-frammanager','demo-fram-band-members'].includes(projectId)||!/^127\.0\.0\.1:\d+$/.test(authHost??'')||!/^127\.0\.0\.1:\d+$/.test(fireHost??''))throw Error('Émulateurs locaux requis.');
const A='http://'+authHost,F='http://'+fireHost;
const uid=a=>a.getCurrentUser().uid,auth=()=>createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
const make=(factory,a)=>factory({projectId,auth:a,emulatorOrigin:F});
const joins=a=>make(createJoinRequests,a),dir=a=>make(createPublicDirectory,a),records=a=>make(createSharedRecords,a);
async function verify(label){const email='band-grant-'+label+'-'+Date.now()+'@example.invalid',a=auth();await a.signUp(email,'Fictif-Band-782!');await a.sendVerification();const codes=await(await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json(),code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;assert.ok(code);assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);assert.equal(await a.recheckVerification(),true);return a;}
const selection=row=>({id:row.id,updatedAt:row.updatedAt});
test('lot de droits additif: deux membres sélectionnés, un exclu, accès ancien conservé, rapport autorisé et vente interdite, race et retry sans duplication',async()=>{
 const [owner,alice,bob,claire]=await Promise.all(['owner','alice','bob','claire'].map(verify)),orgId='band-members-org',farmId='farm-a';
 const card={id:orgId,name:'Entreprise fictive',description:'Test band',registered:'Décembre 2026',published:true};await dir(owner).publish(card,uid(owner));
 const initial={role:'Gestionnaire',rights:['band.reports','band.reports.write'],farms:{[farmId]:{name:'Ferme A',bands:{old:{name:'Ancienne bande',arrivalDate:'2026-12-01'}}},other:{name:'Ferme B',bands:{another:{name:'Autre bande',arrivalDate:'2026-12-01'}}}}};
 async function accept(a,name){const r=await joins(a).send({orgId,companyName:card.name,name,message:'Test local'},uid(a));return joins(owner).respond(r.id,'accepted','Droits choisis',uid(owner),initial);}
 const [ra,rb,rc]=await Promise.all([accept(alice,'Alice'),accept(bob,'Bob'),accept(claire,'Claire')]);
 const band={id:'new-band',name:'Nouvelle bande',arrivalDate:'2026-12-31'},scope={orgId,farmId,bandId:band.id};
 const input={orgId,farmId,band,selected:[selection(ra),selection(rb)]};
 await records(owner).publishBandStatus(scope,'active',uid(owner));
 const draft={deaths:2,consumed:0,sacks:1,products:[],observations:'Rapport fictif'};
 await assert.rejects(records(alice).save(scope,'report','2026-12-31',draft,'band-op-0001',null,uid(alice)),/Droits/);
 // Une modification d’un membre pendant le choix invalide le lot entier.
 const changed=await joins(owner).respond(rb.id,'accepted','Droits modifiés',uid(owner),initial,rb.updatedAt);
 await assert.rejects(joins(owner).grantBand(input,uid(owner)),/changé/);
 assert.equal((await joins(alice).mine(orgId)).grant.farms[farmId].bands[band.id],undefined);
 await assert.rejects(joins(alice).grantBand({...input,selected:[selection(ra)]},uid(alice)),/accès/);
 assert.equal(await joins(owner).grantBand({...input,selected:[selection(ra),selection(changed)]},uid(owner)),true);
 for(const a of [alice,bob]){let r=await joins(a).mine(orgId);assert.equal(r.grant.farms[farmId].bands[band.id].name,band.name);assert.deepEqual(r.grant.rights,initial.rights);assert.deepEqual(r.grant.farms.other,initial.farms.other);assert.deepEqual(r.grant.farms[farmId].bands.old,initial.farms[farmId].bands.old);}
 assert.equal((await joins(claire).mine(orgId)).grant.farms[farmId].bands[band.id],undefined);
 const first=await joins(alice).mine(orgId);assert.equal(await joins(owner).grantBand({...input,selected:[selection(ra),selection(changed)]},uid(owner)),true);assert.equal((await joins(alice).mine(orgId)).updatedAt,first.updatedAt);
 const row=await records(alice).save(scope,'report','2026-12-31',draft,'band-op-0002',null,uid(alice));assert.equal((await records(owner).get(scope,'report','2026-12-31',uid(owner))).mutationId,row.mutationId);
 await assert.rejects(records(alice).save(scope,'sale','2026-12-31',{lines:[{id:'line',label:'Fictif',quantity:2,unitPrice:100,discount:0}]},'band-op-0003',null,uid(alice)),/Droits/);
 await assert.rejects(records(claire).get(scope,'report','2026-12-31',uid(claire)),/Droits/);
 const wrong={...input,farmId:'another-farm',band:{...band,id:'other-new'},selected:[selection(rc)]};await assert.rejects(joins(owner).grantBand(wrong,uid(owner)),/accéder/);
});
