'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createPublicDirectory}=require('../mobile/features/publicDirectory/transport.cjs');
const {createJoinRequests}=require('../mobile/features/publicDirectory/join.cjs');
const {createSharedRecords}=require('../mobile/features/sharedWorkspace/records.cjs');
const {buildPersonalGrant}=require('../mobile/features/sharedWorkspace/grant.cjs');
const {getBand}=require('../mobile/features/sharedWorkspace/reconcile.cjs');
const {syncOwnerScope}=require('../mobile/features/sharedWorkspace/owner-sync.cjs');
const {groups,reviewChange,restoreChange}=require('../mobile/features/sharedWorkspace/audit.cjs');
const access=require('../mobile/features/access/model.cjs'),{createLocalProfile}=require('../mobile/features/access/local-profile.cjs');
const projectId=process.env.GCLOUD_PROJECT;
const authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST,fsHost=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^demo-frammanager(?:-review)?$/.test(projectId??'')||!/^127\.0\.0\.1:\d+$/.test(authHost??'')||!/^127\.0\.0\.1:\d+$/.test(fsHost??''))throw Error('Émulateurs locaux fictifs requis.');
const A='http://'+authHost,F='http://'+fsHost;
const auth=()=>createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
const make=(factory,a)=>factory({projectId,auth:a,emulatorOrigin:F});
async function verify(label){
 const email='review-'+label+'-'+Date.now()+'@example.invalid',a=auth();
 await a.signUp(email,'Fake-Review-782!');await a.sendVerification();
 const codes=await(await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json(),code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.ok(code);assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);
 assert.equal(await a.recheckVerification(),true);return a;
}
test('review existing record: distinct accounts, owner-only decision, exact history, no stale overwrite, new record and reversal',async()=>{
 const [owner,member,outside]=await Promise.all(['owner','member','outside'].map(verify)),uid=owner.getCurrentUser().uid,mid=member.getCurrentUser().uid,oid=outside.getCurrentUser().uid;
 const api=make(createSharedRecords,owner),ma=make(createSharedRecords,member),oa=make(createSharedRecords,outside),join=a=>make(createJoinRequests,a);
 const scope={orgId:'review-org',farmId:'farm',bandId:'band'};
 let state=createLocalProfile(access.initialState(),'local-review-owner','PDG QA');
 const card={id:scope.orgId,name:'Entreprise review QA',description:'Fiche fictive',registered:'2026',published:true};
 state=access.createCompany(state,card);state=access.createFarm(state,card.id,{id:scope.farmId,name:'Ferme'});
 state=access.createBand(state,card.id,scope.farmId,{id:scope.bandId,name:'Bande',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
 await make(createPublicDirectory,owner).publish(card,uid);state=access.updatePublicProfile(state,card.id,{published:true,onlineUid:uid,description:card.description});
 const request=await join(member).send({orgId:card.id,companyName:card.name,name:'Employé QA',message:'Saisie rapport'},mid);
 const grant=buildPersonalGrant(access.orgOf(state,card.id),state.session,'Rapporteur QA',['band.reports','band.reports.write','band.sales','band.sales.write'],[scope.farmId],[scope.farmId+'/'+scope.bandId]);
 await api.publishBandStatus(scope,'active',uid);await join(owner).respond(request.id,'accepted','Accès QA',uid,grant);
 const day='2026-12-03',newDay='2026-12-02',payload={deaths:2,sacks:3,products:[]},commit=async fn=>state=fn(state),caches={report:{},sale:{}},sync=kind=>syncOwnerScope({api,scope,kind,uid,cache:caches[kind],requests:[request],getState:()=>state,commit});
 state=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,b=>require('../mobile/features/reports/model.cjs').saveReport(b,day,payload,'review-first-owner'),'band.reports.write');
 await sync('report');assert.equal(getBand(state,scope).live,98);
 const first=await ma.get(scope,'report',day,mid);
 // Direct updates from the old app must be denied; new entry still works.
 await assert.rejects(ma.save(scope,'report',day,{...payload,deaths:4},'review-old-client',1,mid),/Droits/);
 await ma.save(scope,'report',newDay,{...payload,deaths:1},'review-new-employee',null,mid,{reviewExisting:true});
 assert.equal((await sync('report')).received,1);assert.equal(getBand(state,scope).live,97);
 const submit=(newDeaths,id,rev=1)=>ma.save(scope,'report',day,{...payload,deaths:newDeaths},id,rev,mid,{reviewExisting:true});
 const p=await submit(4,'review-employee-001');
 assert.equal(p.reviewPending,true);assert.equal(p.proposal.status,'pending');assert.equal(p.proposal.previous.deaths,2);assert.equal(p.payload.deaths,2);
 const retry=(await submit(4,'review-employee-001')).proposal;assert.equal(retry.id,p.proposal.id);
 await assert.rejects(submit(5,'review-employee-001'),/Identifiant/);
 assert.equal((await ma.get(scope,'report',day,mid)).payload.deaths,2);
 await assert.rejects(oa.getProposal(scope,'report',p.proposal.id,oid),/Droits/);
 await assert.rejects(ma.listProposals(scope,'report',null,mid),/Droits/);
 await assert.rejects(ma.resolveProposal(scope,'report',p.proposal.id,true,first,'review-unauth-decide',mid),/Droits/);
 await assert.rejects(ma.save({...scope,bandId:'wrong'},'report',day,payload,'review-other-band',1,mid,{reviewExisting:true}),/Droits/);
 await sync('report');assert.equal(getBand(state,scope).live,97);assert.ok(caches.report.proposalWatermark);
 const byId=id=>groups(state).flatMap(g=>g.rows).find(r=>r.mutationId===id);
 let row=byId(p.proposal.id);assert.equal(row.author,'Employé QA');assert.equal(row.reviewStatus,'pending');
 const decision=(row,remote,accept,id)=>reviewChange({api,state,scope,row,remote,accept,uid,commit,mutationId:id});
 await decision(row,await api.get(scope,'report',day,uid),false,'review-owner-reject');
 assert.equal(byId(row.mutationId).reviewStatus,'rejected');assert.equal(getBand(state,scope).live,97);
 assert.equal((await ma.getProposal(scope,'report',row.mutationId,mid)).status,'rejected');
 // A stale UI decision cannot overwrite a newer owner revision.
 const accepted=(await submit(4,'review-employee-002')).proposal;await sync('report');row=byId(accepted.id);
 const stale=await api.get(scope,'report',day,uid);
 state=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,b=>require('../mobile/features/reports/model.cjs').saveReport(b,day,{...payload,sacks:5},'review-update-owner'),'band.reports.write');
 await sync('report');assert.equal(getBand(state,scope).live,97);
 await assert.rejects(decision(row,stale,true,'review-stale-owner'),/changé/);
 // The PDG can explicitly compare against latest current revision and accept.
 await decision(row,await api.get(scope,'report',day,uid),true,'review-owner-accept');
 assert.equal(byId(row.mutationId).reviewStatus,'accepted');assert.equal(getBand(state,scope).live,95);
 assert.equal((await ma.get(scope,'report',day,mid)).payload.deaths,4);
 assert.equal((await ma.getProposal(scope,'report',row.mutationId,mid)).status,'accepted');
 assert.equal((await api.listVersions(scope,'report',day,1,3,null,uid)).items.length,3);
 // Undo uses the exact pre-decision revision, not the stale proposal base (5 sacks, not 3).
 const reviewed=byId(row.mutationId);
 await restoreChange({api,state,scope,row:reviewed,uid,commit,mutationId:'review-owner-undo'});
 assert.equal(getBand(state,scope).live,97);assert.equal(getBand(state,scope).reports[day].sacks,5);
 assert.ok(byId(row.mutationId).restoredBy);
 await sync('report');assert.equal(getBand(state,scope).live,97);
 assert.equal((await ma.get(scope,'report',day,mid)).payload.deaths,2);
 // Sale modifications follow the same gate and do not alter report totals.
 const sp={lines:[{id:'line-1',label:'Client QA',quantity:1,unitPrice:3000,discount:0}]};
 await ma.save(scope,'sale',day,sp,'review-sale-new',null,mid,{reviewExisting:true});await sync('sale');
 const sp2=await ma.save(scope,'sale',day,{lines:[{...sp.lines[0],quantity:2}]},'review-sale-edit',1,mid,{reviewExisting:true});
 await sync('sale');assert.equal(getBand(state,scope).salesRecords[day].net,3000);assert.equal(sp2.proposal.status,'pending');
 await decision(byId(sp2.proposal.id),await api.get(scope,'sale',day,uid),true,'review-sale-accept');assert.equal(getBand(state,scope).salesRecords[day].net,6000);
 await join(owner).respond(request.id,'accepted','Lecture uniquement',uid,{...grant,rights:grant.rights.filter(x=>!x.endsWith('.write'))});
 await assert.rejects(submit(9,'review-no-write',4),/Droits/);
});
