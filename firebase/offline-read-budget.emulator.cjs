'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createPublicDirectory}=require('../mobile/features/publicDirectory/transport.cjs');
const {createJoinRequests}=require('../mobile/features/publicDirectory/join.cjs');
const {createSharedRecords}=require('../mobile/features/sharedWorkspace/records.cjs');
const {buildPersonalGrant}=require('../mobile/features/sharedWorkspace/grant.cjs');
const access=require('../mobile/features/access/model.cjs'),{createLocalProfile}=require('../mobile/features/access/local-profile.cjs');
const projectId='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Émulateurs locaux requis.');
const auth=()=>createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
const make=(factory,a)=>factory({projectId,auth:a,emulatorOrigin:F});
const joins=a=>make(createJoinRequests,a),dir=a=>make(createPublicDirectory,a),records=a=>make(createSharedRecords,a);
async function verify(label){
 const email='shared-'+label+'-'+Date.now()+'@example.invalid',a=auth();
 await a.signUp(email,'Fictif-Sync-782!');await a.sendVerification();
 const codes=await (await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json(),code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.equal(typeof code,'string');assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);
 assert.equal(await a.recheckVerification(),true);return a;
}
const {createOfflineWorkspace}=require('../mobile/features/sharedWorkspace/offline.cjs');
test('five real Firebase emulator identities: first download, idle, reconnect and old correction',async()=>{
 const [owner,...members]=await Promise.all(['budget-owner','budget-a','budget-b','budget-c','budget-d','budget-e'].map(verify));
 const oid=owner.getCurrentUser().uid,orgId='read-budget-fake-org',farmId='farm-budget';
 const card={id:orgId,name:'Ferme budget fictive',description:'Recette',registered:'2026',published:true};
 let state=createLocalProfile(access.initialState(),'local-budget-owner','PDG fictif');
 state=access.createCompany(state,{...card});state=access.createFarm(state,orgId,{id:farmId,name:'Ferme fictive'});
 const scopes=['band-a','band-b'].map(bandId=>({orgId,farmId,bandId}));
 for(const s of scopes)state=access.createBand(state,orgId,farmId,{id:s.bandId,name:s.bandId,type:'Poulets de chair',arrivalDate:'2026-01-01',received:1000});
 await dir(owner).publish(card,oid);state=access.updatePublicProfile(state,orgId,{published:true,description:card.description,onlineUid:oid});
 const grant=buildPersonalGrant(access.orgOf(state,orgId),state.session,'Employé fictif',['band.reports','band.reports.write'],[farmId],scopes.map(s=>farmId+'/'+s.bandId));
 const ownerApi=records(owner);
 const payload={deaths:0,consumed:0,sacks:1,products:[],observations:'Recette fictive'};
 for(const s of scopes){
  await ownerApi.publishBandStatus(s,'active',oid);
  for(let offset=0;offset<45;offset++){
   const date=new Date(Date.UTC(2026,0,1+offset)).toISOString().slice(0,10);
   await ownerApi.save(s,'report',date,payload,'budget-history-'+s.bandId+'-'+offset,null,oid);
  }
 }
 let time=1000000,queries=0,documents=0;
 const phones=[];
 for(const member of members){
  const uid=member.getCurrentUser().uid,j=joins(member),r=await j.send({orgId,companyName:card.name,name:'Employé fictif',message:'Recette'},uid);
  await joins(owner).respond(r.id,'accepted','Droits définis',oid,grant);
  const real=records(member),cache=new Map();let connected=true;
  const api={...real,list:async(...args)=>{const page=await real.list(...args);queries++;documents+=page.items.length+page.invalid.length;return page;}};
  const storage={getItem:async k=>cache.get(k)??null,setItem:async(k,v)=>cache.set(k,v),removeItem:async k=>cache.delete(k)};
  const workspace=createOfflineWorkspace({storage,auth:{getOfflineUid:()=>uid,getCurrentUser:()=>connected?member.getCurrentUser():null},join:j,records:api,now:()=>time});
  const {rows}=await workspace.refreshMemberships(uid);
  await workspace.prime(uid,rows);phones.push({uid,workspace,rows,cut:()=>connected=false,rejoin:()=>connected=true});
 }
 assert.equal(documents,450);assert.equal(queries,20);
 time+=120000;
 for(const p of phones)await p.workspace.prime(p.uid,p.rows);
 assert.equal(documents,450);assert.equal(queries,20);
 // An older day changes while a collaborator is offline. Fresh server
 // membership and history are checked on reconnection, not an idle rescan.
 const p=phones[0],s=scopes[0],date='2026-01-01';
 p.cut();await p.workspace.refreshMemberships(p.uid);
 assert.equal((await p.workspace.records.get(s,'report',date,p.uid)).payload.deaths,0);
 await ownerApi.save(s,'report',date,{...payload,deaths:2},'budget-history-correction-001',1,oid);
 p.rejoin();const {rows}=await p.workspace.refreshMemberships(p.uid);await p.workspace.prime(p.uid,rows);
 p.cut();await p.workspace.refreshMemberships(p.uid);
 assert.equal((await p.workspace.records.get(s,'report',date,p.uid)).payload.deaths,2);
 assert.equal((await p.workspace.records.list(s,'report',null,p.uid)).items[0].payload.deaths,2);
 assert.equal(documents,540);assert.equal(queries,24);
 console.log('FRAM_READ_BUDGET_REAL_EMULATOR_OK: initial 450 returned documents / 20 history queries, idle +0, reconnect +90 / 4, old correction present offline');
});
