'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirebaseAuth}=require('../mobile/features/access/firebase-auth.cjs');
const {createPublicDirectory}=require('../mobile/features/publicDirectory/transport.cjs');
const {createJoinRequests}=require('../mobile/features/publicDirectory/join.cjs');
const {createSharedRecords}=require('../mobile/features/sharedWorkspace/records.cjs');
const {buildPersonalGrant}=require('../mobile/features/sharedWorkspace/grant.cjs');
const {getBand}=require('../mobile/features/sharedWorkspace/reconcile.cjs');
const {syncOwnerScope}=require('../mobile/features/sharedWorkspace/owner-sync.cjs');
const {groups}=require('../mobile/features/sharedWorkspace/audit.cjs');
const reports=require('../mobile/features/reports/model.cjs'),access=require('../mobile/features/access/model.cjs');
const {createLocalProfile}=require('../mobile/features/access/local-profile.cjs');
const photo=require('../mobile/features/reports/vet-photo.cjs'),encode=require('../mobile/features/publicDirectory/vendor/jpeg-encoder.cjs');
const projectId='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Émulateurs locaux requis.');
const auth=()=>createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
const make=(factory,a)=>factory({projectId,auth:a,emulatorOrigin:F});
const joins=a=>make(createJoinRequests,a),dir=a=>make(createPublicDirectory,a),records=a=>make(createSharedRecords,a);
async function verify(label){
 const email='vet-photo-'+label+'-'+Date.now()+'@example.invalid',a=auth();
 await a.signUp(email,'Fictif-Sync-782!');await a.sendVerification();
 const codes=await (await fetch(A+'/emulator/v1/projects/'+projectId+'/oobCodes')).json(),code=codes.oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.equal(typeof code,'string');
 assert.equal((await fetch(A+'/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-only-emulator',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code})})).ok,true);
 assert.equal(await a.recheckVerification(),true);return a;
}
test('photo vétérinaire identifiée plus tard : rapport seul, document privé immuable, alertes et révocation',async()=>{
 const [owner,member,outsider]=await Promise.all(['owner','member','other'].map(verify));
 const oid=owner.getCurrentUser().uid,mid=member.getCurrentUser().uid,scope={orgId:'vet-photo-fake-org',farmId:'farm-a',bandId:'band-a'};
 let state=createLocalProfile(access.initialState(),'local-owner-vet-photo','PDG fictif');
 state=access.createCompany(state,{id:scope.orgId,name:'Entreprise vétérinaire fictive',published:true,description:'Fiche test',registered:'2026'});
 state=access.createFarm(state,scope.orgId,{id:scope.farmId,name:'Ferme A'});
 state=access.createBand(state,scope.orgId,scope.farmId,{id:scope.bandId,name:'Bande A',type:'Poulets de chair',arrivalDate:'2026-12-01',received:100});
 const card={id:scope.orgId,name:'Entreprise vétérinaire fictive',description:'Fiche test',registered:'2026',published:true};
 await dir(owner).publish(card,oid);state=access.updatePublicProfile(state,card.id,{published:true,description:card.description,onlineUid:oid});
 const request=await joins(member).send({orgId:card.id,companyName:card.name,name:'Employé photo fictif',message:'Rapports seuls'},mid);
 const grant=buildPersonalGrant(access.orgOf(state,card.id),state.session,'Agent de rapport',['band.reports','band.reports.write'],[scope.farmId],[scope.farmId+'/'+scope.bandId]);
 await records(owner).publishBandStatus(scope,'active',oid);
 await joins(owner).respond(request.id,'accepted','Rapports seuls',oid,grant);
 const date='2026-12-02',photoId='vet-photo-0001';
 // Synthetic high-detail texture, to exercise the practical attachment bound
 // through the actual Firestore REST request and rules.
 let seed=42;const image=new Uint8Array(1600*1200*4);
 for(let i=0;i<image.length;i+=4){for(let j=0;j<3;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;image[i+j]=seed>>>24;}image[i+3]=255;}
 const photoB64=photo.compress(new Uint8Array(encode({width:1600,height:1200,data:image},80).data));
 assert(photoB64.length>160000&&photoB64.length<=photo.MAX_B64);
 const input={products:[{id:'row-vet',name:'',quantity:'5',unit:'g',photoId,photoB64}],observations:'Produit à identifier'};
 // Standalone writes cannot upload arbitrary documents, and a restricted grant
 // cannot create pharmacy stock or publish a report catalogue.
 const path='projects/'+projectId+'/databases/(default)/documents/frammanagerSharedWorkspacesV1/'+scope.orgId+'/farms/'+scope.farmId+'/bands/'+scope.bandId+'/reports/'+date+'/photos/'+photoId;
 const direct=(candidate=photoId)=>fetch(F+'/v1/projects/'+projectId+'/databases/(default)/documents:commit',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({writes:[{update:{name:path.slice(0,path.lastIndexOf('/')+1)+candidate,fields:{photoB64:{stringValue:photoB64},mutationId:{stringValue:'photo-op-0001'},writerUid:{stringValue:mid}}},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]}]})});
 const token=await member.getIdToken();assert.equal((await direct()).status,403);
 await assert.rejects(records(member).publishCatalog(scope,[],mid),/Droits/);
 await assert.rejects(records(member).getFarmStock(scope,mid),/Droits/);
 const remote=await records(member).save(scope,'report',date,input,'photo-op-0001',null,mid);
 assert.equal(remote.revision,1);assert.equal(remote.payload.products[0].name,'');assert.equal(remote.payload.products[0].price,null);
 assert.equal(remote.payload.products[0].photoId,photoId);assert(!JSON.stringify(remote).includes(photoB64));
 assert.equal(await records(owner).getPhoto(scope,date,photoId,oid),photoB64);
 assert.equal(await records(member).getPhoto(scope,date,photoId,mid),photoB64);
 await assert.rejects(records(outsider).getPhoto(scope,date,photoId,outsider.getCurrentUser().uid),/Droits/);
 await assert.rejects(records(member).getPhoto({...scope,bandId:'ungranted'},date,photoId,mid),/Droits/);
 await assert.rejects(records(member).getPhoto({...scope,orgId:'different-org'},date,photoId,mid),/Droits/);
 assert.equal((await direct('vet-other-unattached')).status,403);
 assert.deepEqual(await records(member).save(scope,'report',date,input,'photo-op-0001',null,mid),remote);
 const sync=()=>syncOwnerScope({api:records(owner),scope,kind:'report',uid:oid,requests:[{...request,orgId:scope.orgId,requesterUid:mid,name:'Employé photo fictif'}],getState:()=>state,commit:async fn=>{state=fn(state);return state;}});
 assert.equal((await sync()).received,1);
 assert.equal(getBand(state,scope).reports[date].products[0].photoId,photoId);
 assert.equal(reports.totalCharges(getBand(state,scope)),0);
 assert.equal(groups(state)[0].author,'Employé photo fictif');assert.equal(groups(state)[0].rows[0].payload.products[0].photoId,photoId);
 // The owner can identify the photo later and preserve it in history.
 state=access.updateBand(state,scope.orgId,scope.farmId,scope.bandId,b=>reports.saveReport(b,date,{...reports.draftShape(b,date),products:[{...b.reports[date].products[0],name:'Vitamine fictive',price:'10'}]},'photo-op-owner-02'),'band.reports.write');
 assert.equal((await sync()).sent,1);const corrected=await records(member).get(scope,'report',date,mid);
 assert.equal(corrected.payload.products[0].name,'Vitamine fictive');assert.equal(corrected.payload.products[0].photoId,photoId);
 assert.equal(await records(member).getPhoto(scope,date,photoId,mid),photoB64);
 const history=await records(owner).listVersions(scope,'report',date,1,2,null,oid);
 assert.equal(history.items[0].payload.products[0].photoId,photoId);
 assert.equal((await dir(outsider).get(card.id)).photoB64,undefined);
 // The former outsider becomes a legitimate report reader. This must still
 // not grant access to a pending/rejected proposal's image by known ID.
 const third=outsider.getCurrentUser().uid;
 const readerGrant=buildPersonalGrant(access.orgOf(state,card.id),state.session,'Lecteur du rapport',['band.reports'],[scope.farmId],[scope.farmId+'/'+scope.bandId]);
 const reader=await joins(outsider).send({orgId:card.id,companyName:card.name,name:'Lecteur photo fictif',message:'Lecture rapport'},third);
 await joins(owner).respond(reader.id,'accepted','Lecture seule',oid,readerGrant);
 const proposedPhoto='vet-photo-pending-002';
 const proposalPayload={...corrected.payload,products:[{...corrected.payload.products[0],photoId:proposedPhoto,photoB64}]};
 const pending=await records(member).save(scope,'report',date,proposalPayload,'photo-proposal-001',corrected.revision,mid,{reviewExisting:true});
 assert.equal(pending.reviewPending,true);assert.equal(pending.proposal.status,'pending');
 assert.equal((await records(outsider).get(scope,'report',date,third)).payload.products[0].photoId,photoId);
 assert.equal(await records(member).getPhoto(scope,date,proposedPhoto,mid),photoB64);
 assert.equal(await records(owner).getPhoto(scope,date,proposedPhoto,oid),photoB64);
 await assert.rejects(records(outsider).getPhoto(scope,date,proposedPhoto,third),/Droits/);
 const accepted=await records(owner).resolveProposal(scope,'report',pending.proposal.id,true,corrected,'photo-approval-001',oid);
 assert.equal(accepted.status,'accepted');
 const approvedRecord=await records(outsider).get(scope,'report',date,third);
 assert.equal(approvedRecord.payload.products[0].photoId,proposedPhoto);
 assert.equal(await records(outsider).getPhoto(scope,date,proposedPhoto,third),photoB64);
 assert.equal(await records(outsider).getPhoto(scope,date,photoId,third),photoB64);
 const rejectedPhoto='vet-photo-rejected-003';
 const rejectedDraft={...approvedRecord.payload,products:[{...approvedRecord.payload.products[0],photoId:rejectedPhoto,photoB64}]};
 const pending2=await records(member).save(scope,'report',date,rejectedDraft,'photo-proposal-002',approvedRecord.revision,mid,{reviewExisting:true});
 assert.equal(pending2.reviewPending,true);
 await assert.rejects(records(outsider).getPhoto(scope,date,rejectedPhoto,third),/Droits/);
 const rejected=await records(owner).resolveProposal(scope,'report',pending2.proposal.id,false,approvedRecord,'photo-approval-002',oid);
 assert.equal(rejected.status,'rejected');
 await assert.rejects(records(outsider).getPhoto(scope,date,rejectedPhoto,third),/Droits/);
 assert.equal(await records(owner).getPhoto(scope,date,rejectedPhoto,oid),photoB64);
 assert.equal(await records(member).getPhoto(scope,date,rejectedPhoto,mid),photoB64);
 assert.equal((await records(outsider).get(scope,'report',date,third)).payload.products[0].photoId,proposedPhoto);

 await joins(owner).respond(request.id,'accepted','Lecture seule',oid,{...grant,rights:['band.reports']});
 assert.equal(await records(member).getPhoto(scope,date,photoId,mid),photoB64);
 await assert.rejects(records(member).save(scope,'report','2026-12-03',input,'photo-op-next-03',null,mid),/Droits/);
 await joins(owner).respond(request.id,'revoked','Fin de recette',oid);
 await assert.rejects(records(member).getPhoto(scope,date,photoId,mid),/Droits/);
 await assert.rejects(records(member).getPhoto(scope,date,rejectedPhoto,mid),/Droits/);
});
