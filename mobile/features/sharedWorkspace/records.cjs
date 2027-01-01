'use strict';
const {idOK}=require('../publicDirectory/model.cjs');
const reports=require('../reports/model.cjs'),sales=require('../sales/model.cjs');
const {validatedCatalog}=require('./catalog.cjs');
const {validateResult}=require('./result.cjs');
const {validateCostSummary}=require('./cost-summary.cjs');
const {cleanStock}=require('./inventory-view.cjs');
const tariffLogic=require('./tariffs.cjs');
const {normalizeMovement,fromMilli,validCommandId}=require('./stock-command.cjs');
const vetPhotos=require('../reports/vet-photo.cjs');
const MAX_BYTES=18000,LIMIT=30;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const names={report:'reports',sale:'sales',expense:'expenses'};
const validKind=k=>Object.hasOwn(names,k);
const rightFor=kind=>({report:'band.reports',sale:'band.sales',expense:'band.expenses'}[kind]);
const validKey=(kind,key)=>kind==='expense'?idOK(key):validDate(key);
const validMutation=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(id);
const blank=(date)=>({id:'fictitious-for-validation',arrivalDate:date,live:0,received:0,deaths:0,consumed:0,sacks:0,archived:false});
function normalize(kind,date,payload){
 if(!validKind(kind)||!validKey(kind,date)||!payload||typeof payload!=='object')throw Error('Déclaration partagée invalide.');
 if(kind==='expense'){
  if(!validDate(payload.date)||payload.id!==undefined&&payload.id!==date||payload.deleted!==undefined&&typeof payload.deleted!=='boolean')throw Error('Dépense partagée invalide.');
  const b={...blank(payload.date),feedCostMode:'manual'};
  const entry=reports.addExpense(b,{id:date,date:payload.date,category:payload.category,label:payload.label,amount:payload.amount}).manualExpenses[0];
  const {attachment,...safe}=entry;
  return {...safe,...(payload.deleted===true?{deleted:true}:{})};
 }
 if(payload.deleted===true)return kind==='report'?{deleted:true,deaths:0,consumed:0,sacks:0,products:[],ration:'',observations:'',heating:null,fuel:null}:{deleted:true,lines:[]};
 const b=blank(date);
 if(kind==='report'){
  const draft={deaths:payload.deaths,sacks:payload.sacks,consumed:payload.consumed,ration:payload.ration,observations:payload.observations,
   heating:payload.heating,fuel:payload.fuel,products:Array.isArray(payload.products)?payload.products.map(p=>({id:p.id,name:p.name,quantity:p.quantity,price:p.price,priceBasis:p.priceBasis,catalogId:p.catalogId,unit:p.unit,...vetPhotos.photoFields(p,{local:false})})):[]};
  const saved=reports.saveReport(b,date,draft,'validation-only').reports[date];
  return {deaths:saved.deaths,consumed:saved.consumed,sacks:saved.sacks,ration:saved.ration,observations:saved.observations,heating:saved.heating,fuel:saved.fuel,products:saved.products};
 }
 if(!Array.isArray(payload.lines)||payload.lines.length>100)throw Error('Lignes de vente invalides.');
 const saved=sales.saveSale(b,date,payload.lines,'validation-only').salesRecords[date];
 return {lines:saved.lines};
}
function encodePayload(kind,date,payload){
 const value=normalize(kind,date,payload),text=JSON.stringify(value);
 if(text.length>MAX_BYTES)throw Error('Déclaration trop longue.');
 return text;
}
function equivalentPayload(kind,date,a,b){
 if(!a||!b)return a===b;
 if(kind!=='sale')return encodePayload(kind,date,a)===encodePayload(kind,date,b);
 const signature=p=>{const value=normalize(kind,date,p);return JSON.stringify({deleted:Boolean(value.deleted),lines:value.lines.map(({id,...line})=>JSON.stringify(line)).sort()});};
 return signature(a)===signature(b);
}
const stringValue=stringValue=>({stringValue});
const intValue=integerValue=>({integerValue:String(integerValue)});
function parse(doc,kind,date){
 if(!doc)return null;
 const f=doc.fields,revision=Number(f?.revision?.integerValue),mutationId=f?.mutationId?.stringValue,raw=f?.payload?.stringValue,writerUid=f?.writerUid?.stringValue;
 if(!Number.isSafeInteger(revision)||revision<1||!validMutation(mutationId)||typeof raw!=='string'||raw.length>MAX_BYTES||typeof writerUid!=='string')throw Error('Déclaration en ligne illisible.');
 const payload=normalize(kind,date,JSON.parse(raw));
 if(kind!=='expense'&&Boolean(payload.deleted)!==Boolean(f.voided?.booleanValue))throw Error('Annulation distante non conforme.');
 return {kind,date,revision,mutationId,writerUid,payload,updatedAt:f.updatedAt?.timestampValue};
}
function createSharedRecords({projectId,auth,fetchImpl=globalThis.fetch,emulatorOrigin,prepareLocalPhoto}){
 if(!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??'')||typeof fetchImpl!=='function')throw Error('Espace partagé non configuré.');
 if(emulatorOrigin&&!/^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):[0-9]{2,5}$/.test(emulatorOrigin))throw Error('Émulateur invalide.');
 const root='projects/'+projectId+'/databases/(default)/documents',url=(emulatorOrigin??'https://firestore.googleapis.com')+'/v1/'+root;
 function path(scope,kind,date){
  if(![scope.orgId,scope.farmId,scope.bandId].every(idOK)||!validKind(kind)||date!==undefined&&!validKey(kind,date))throw Error('Portée de la déclaration invalide.');
  return '/frammanagerSharedWorkspacesV1/'+scope.orgId+'/farms/'+scope.farmId+'/bands/'+scope.bandId+(date===undefined?'':'/'+names[kind]+'/'+date);
 }
 async function identity(expectedUid){
  await auth.maintainSession?.();
  const user=auth.getCurrentUser(),epoch=auth.getSessionVersion?.();
  if(!user?.emailVerified||expectedUid&&expectedUid!==user.uid)throw Error('Compte d’intégration non disponible.');
  const alive=()=>{if(auth.getCurrentUser()?.uid!==user.uid||auth.getSessionVersion?.()!==epoch)throw Error('Le compte a changé.');};
  const token=await auth.getIdToken();alive();if(!token)throw Error('Connexion à renouveler automatiquement.');
  return {uid:user.uid,token,alive};
 }
 async function request(s,p,method='GET',body,missing=false){
  s.alive();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),emulatorOrigin?60000:15000);
  let result,data;
  try{result=await fetchImpl(url+p,{method,signal:controller.signal,headers:{Authorization:'Bearer '+s.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});data=await result.json();}
  catch{throw Error('Transmission non confirmée. Conservez la saisie.');}finally{clearTimeout(timer);}
  s.alive();
  if(missing&&result.status===404)return null;
  if(!result.ok)throw Object.assign(Error(result.status===403?'Droits insuffisants pour cette déclaration.':'Transmission non confirmée.'),{status:result.status});
  return data;
 }
 async function get(scope,kind,date,expectedUid){const s=await identity(expectedUid);return parse(await request(s,path(scope,kind,date),'GET',undefined,true),kind,date);}
 async function list(scope,kind,after=null,expectedUid){
  const s=await identity(expectedUid),parent=path(scope,kind);
  const structuredQuery={from:[{collectionId:names[kind]}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT};
  if(after)structuredQuery.startAt={values:[{referenceValue:root+path(scope,kind,after)}],before:false};
  const rows=await request(s,parent+':runQuery','POST',{structuredQuery});
  if(!Array.isArray(rows))throw Error('Liste des déclarations indisponible.');
  const docs=rows.flatMap(r=>r.document?[r.document]:[]);
  const items=[],invalid=[];
  for(const doc of docs){const date=doc.name?.split('/').at(-1);try{items.push(parse(doc,kind,date));}catch{invalid.push({date,error:'Déclaration distante non conforme : isolée sans écraser les données locales.'});}}
  return {items,invalid,next:docs.length===LIMIT?docs.at(-1).name.split('/').at(-1):null};
 }
 // Server-timed changes, including updates to older dates and expense tombstones.
 // The next poll includes the last timestamp again to avoid losing equal-time writes.
 async function listChanges(scope,kind,since=null,after=null,expectedUid){
  const s=await identity(expectedUid),parent=path(scope,kind);
  const query={from:[{collectionId:names[kind]}],orderBy:[{field:{fieldPath:'updatedAt'},direction:'ASCENDING'},{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT};
  if(since)query.where={fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:since}}};
  if(after)query.startAt={values:[{timestampValue:after.stamp},{referenceValue:root+path(scope,kind,after.date)}],before:false};
  const rows=await request(s,parent+':runQuery','POST',{structuredQuery:query});
  if(!Array.isArray(rows))throw Error('Liste des changements indisponible.');
  const docs=rows.flatMap(r=>r.document?[r.document]:[]),items=[],invalid=[];
  let last=null;
  for(const doc of docs){
   const date=doc.name?.split('/').at(-1),stamp=doc.fields?.updatedAt?.timestampValue;
   if(!validKey(kind,date)||typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp)))throw Error('Position de synchronisation invalide.');
   last={stamp,date};
   try{items.push(parse(doc,kind,date));}catch{invalid.push({date,error:'Déclaration distante non conforme : isolée sans écraser les données locales.'});}
  }
  return {items,invalid,last,next:docs.length===LIMIT?last:null};
 }
 // Historic versions are immutable and only the owner may list them.
 // Starting at the previous known revision retains the precise before/after.
 async function listVersions(scope,kind,date,fromRevision,throughRevision,after,expectedUid) {
  const s=await identity(expectedUid),parent=path(scope,kind,date);
  if(!Number.isSafeInteger(fromRevision)||fromRevision<1||!Number.isSafeInteger(throughRevision)||throughRevision<fromRevision)throw Error('Révisions invalides.');
  const query={from:[{collectionId:'versions'}],orderBy:[{field:{fieldPath:'revision'},direction:'ASCENDING'}],limit:LIMIT,
   where:{compositeFilter:{op:'AND',filters:[{fieldFilter:{field:{fieldPath:'revision'},op:'GREATER_THAN_OR_EQUAL',value:intValue(fromRevision)}},{fieldFilter:{field:{fieldPath:'revision'},op:'LESS_THAN_OR_EQUAL',value:intValue(throughRevision)}}]}}};
  if(after)query.startAt={values:[intValue(after)],before:false};
  const rows=await request(s,parent+':runQuery','POST',{structuredQuery:query});
  if(!Array.isArray(rows))throw Error('Historique distant indisponible.');
  const items=rows.flatMap(r=>r.document?[parse(r.document,kind,date)]:[]);
  return {items,next:items.length===LIMIT?items.at(-1).revision:null};
 }
 function photoPath(scope,date,photoId){
  if(!validDate(date)||!vetPhotos.validId(photoId))throw Error('Photo de rapport invalide.');
  return path(scope,'report',date)+'/photos/'+photoId;
 }
 function parsePhoto(doc){
  if(!doc)return null;
  const f=doc.fields??{},value=f.photoB64?.stringValue;
  if(!vetPhotos.validPhotoB64(value))throw Error('Photo vétérinaire non conforme.');
  return value;
 }
 async function getPhoto(scope,date,photoId,expectedUid){
  const s=await identity(expectedUid);return parsePhoto(await request(s,photoPath(scope,date,photoId),'GET',undefined,true));
 }
 async function preparePhotoWrites(s,scope,date,payload,mutationId){
  const writes=[];
  for(const photo of vetPhotos.photosForReport(payload.products)){
   const p=photoPath(scope,date,photo.photoId),existing=parsePhoto(await request(s,p,'GET',undefined,true));
   // A pending file is resolved only in the already-authorized sync. Stable
   // photoId + cached canonical JPEG make retries byte-identical.
   let encoded=photo.photoB64;
   if(photo.photoPending){
    if(photo.photoPending.startsWith('member-')&&!photo.photoPending.startsWith('member-'+s.uid+'.'))throw Error('Photo locale d’un autre compte.');
    try{if(typeof prepareLocalPhoto!=='function')throw Error('Préparation locale indisponible.');encoded=await prepareLocalPhoto(scope,date,photo);s.alive();}
    catch(e){throw Object.assign(Error(e.message||'Photo locale à vérifier. Reprenez la photo ; la saisie est conservée.'),{status:422});}
   }
   if(existing){if(encoded&&encoded!==existing)throw Error('Une autre photo porte cet identifiant.');continue;}
   if(!vetPhotos.validPhotoB64(encoded))throw Error('Photo vétérinaire manquante. Conservez le brouillon et réessayez.');
   writes.push({update:{name:root+p,fields:{photoB64:stringValue(encoded),writerUid:stringValue(s.uid),mutationId:stringValue(mutationId)}},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]});
  }
  return writes;
 }
 // A collaborator may create a new record. An edit to an existing record
 // is an immutable, scoped proposal; the authoritative record is untouched.
 function proposalPath(scope,kind,id){
  if(id!==undefined&&!validMutation(id))throw Error('Identifiant de demande invalide.');
  return path(scope,kind)+'/'+kind+'Proposals'+(id===undefined?'':'/'+id);
 }
 function parseProposal(doc,kind){
  if(!doc)return null;
  const f=doc.fields??{},id=doc.name?.split('/').at(-1),date=f.date?.stringValue,writerUid=f.writerUid?.stringValue,status=f.status?.stringValue;
  const baseRevision=Number(f.baseRevision?.integerValue),observedRevision=Number(f.observedRevision?.integerValue),observedMutationId=f.observedMutationId?.stringValue;
  const payload=f.payload?.stringValue,observedPayload=f.observedPayload?.stringValue;
  if(!validMutation(id)||!validKey(kind,date)||!writerUid||!['pending','accepted','rejected'].includes(status)||
   !Number.isSafeInteger(baseRevision)||baseRevision<0||!Number.isSafeInteger(observedRevision)||observedRevision<1||baseRevision>observedRevision||!validMutation(observedMutationId)||
   typeof payload!=='string'||payload.length>MAX_BYTES||typeof observedPayload!=='string'||observedPayload.length>MAX_BYTES)throw Error('Demande de modification illisible.');
  const decisionRevision=f.decisionRevision===undefined?null:Number(f.decisionRevision.integerValue);
  if(status!=='pending'&&(!Number.isSafeInteger(decisionRevision)||decisionRevision<1||!f.decisionBy?.stringValue||!validMutation(f.decisionMutationId?.stringValue)))throw Error('Décision de modification illisible.');
  return {id,kind,date,writerUid,status,baseRevision,observedRevision,observedMutationId,payload:normalize(kind,date,JSON.parse(payload)),previous:normalize(kind,date,JSON.parse(observedPayload)),createdAt:f.createdAt?.timestampValue??null,decisionBy:f.decisionBy?.stringValue??null,decisionAt:f.decisionAt?.timestampValue??null,decisionRevision,decisionMutationId:f.decisionMutationId?.stringValue??null,decisionPrevious:f.decisionPreviousPayload?normalize(kind,date,JSON.parse(f.decisionPreviousPayload.stringValue)):null};
 }
 async function getProposal(scope,kind,id,expectedUid){
  const s=await identity(expectedUid);
  return parseProposal(await request(s,proposalPath(scope,kind,id),'GET',undefined,true),kind);
 }
 async function listProposals(scope,kind,after=null,expectedUid){
  const s=await identity(expectedUid),parent=path(scope,kind);
  const query={from:[{collectionId:kind+'Proposals'}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT};
  if(after)query.startAt={values:[{referenceValue:root+proposalPath(scope,kind,after)}],before:false};
  const rows=await request(s,parent+':runQuery','POST',{structuredQuery:query});
  if(!Array.isArray(rows))throw Error('Demandes de modification indisponibles.');
  const docs=rows.flatMap(r=>r.document?[r.document]:[]),items=[],invalid=[];
  for(const doc of docs)try{items.push(parseProposal(doc,kind));}catch{invalid.push({id:doc.name?.split('/').at(-1),error:'Demande non conforme, conservée en ligne.'});}
  return {items,invalid,next:docs.length===LIMIT?docs.at(-1).name.split('/').at(-1):null};
 }
 // Re-read only the last server timestamp and newer decisions/submissions.
 // No full history scan every 12 seconds on Spark.
 async function listProposalChanges(scope,kind,since=null,after=null,expectedUid){
  const s=await identity(expectedUid),parent=path(scope,kind);
  const query={from:[{collectionId:kind+'Proposals'}],orderBy:[{field:{fieldPath:'updatedAt'},direction:'ASCENDING'},{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT};
  if(since)query.where={fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:since}}};
  if(after)query.startAt={values:[{timestampValue:after.stamp},{referenceValue:root+proposalPath(scope,kind,after.id)}],before:false};
  const rows=await request(s,parent+':runQuery','POST',{structuredQuery:query});
  if(!Array.isArray(rows))throw Error('Demandes de modification indisponibles.');
  const docs=rows.flatMap(r=>r.document?[r.document]:[]),items=[],invalid=[];let last=null;
  for(const doc of docs){
   const id=doc.name?.split('/').at(-1),stamp=doc.fields?.updatedAt?.timestampValue;
   if(!validMutation(id)||typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp)))throw Error('Position des demandes invalide.');
   last={stamp,id};
   try{items.push(parseProposal(doc,kind));}catch{invalid.push({id,error:'Demande non conforme, conservée en ligne.'});}
  }
  return {items,invalid,last,next:docs.length===LIMIT?last:null};
 }
 async function propose(s,scope,kind,date,payload,encoded,mutationId,baseRevision,before,beforeDoc){
  const p=proposalPath(scope,kind,mutationId);
  const same=row=>row?.writerUid===s.uid&&row.date===date&&row.baseRevision===(baseRevision??0)&&encodePayload(kind,date,row.payload)===encoded;
  const prior=parseProposal(await request(s,p,'GET',undefined,true),kind);
  if(prior){if(!same(prior))throw Error('Identifiant déjà utilisé pour une autre demande.');return prior;}
  if(!before||baseRevision!==null&&baseRevision>before.revision)throw Error('Version de départ indisponible. Conservez le brouillon.');
  const fields={date:stringValue(date),writerUid:stringValue(s.uid),status:stringValue('pending'),payload:stringValue(encoded),baseRevision:intValue(baseRevision??0),observedRevision:intValue(before.revision),observedMutationId:stringValue(before.mutationId),observedPayload:stringValue(beforeDoc.fields.payload.stringValue)};
  // Keep photo evidence and its pending proposal atomic. No orphan upload,
  // no public file, no image bytes in the journal or proposed payload.
  const photoWrites=kind==='report'&&!payload.deleted?await preparePhotoWrites(s,scope,date,payload,mutationId):[];
  try{await request(s,':commit','POST',{writes:[{update:{name:root+p,fields},currentDocument:{exists:false},updateTransforms:['createdAt','updatedAt'].map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))},...photoWrites]});}
  catch(e){const existing=parseProposal(await request(s,p,'GET',undefined,true).catch(()=>null),kind);if(same(existing))return existing;throw e;}
  const confirmed=parseProposal(await request(s,p,'GET',undefined,true),kind);
  if(!same(confirmed))throw Error('Demande non confirmée. Conservez le brouillon.');return confirmed;
 }
 async function resolveProposal(scope,kind,id,accept,expected,mutationId,expectedUid){
  if(typeof accept!=='boolean'||!expected||!Number.isSafeInteger(expected.revision)||!validMutation(expected.mutationId)||!validMutation(mutationId))throw Error('Décision invalide.');
  const s=await identity(expectedUid),p=proposalPath(scope,kind,id),doc=await request(s,p,'GET',undefined,true),proposal=parseProposal(doc,kind);
  if(!proposal)throw Error('Demande introuvable.');
  const status=accept?'accepted':'rejected';
  if(proposal.status!== 'pending'){
   if(proposal.status===status)return proposal;
   throw Error('Demande déjà traitée. Actualisez.');
  }
  const target=path(scope,kind,proposal.date),beforeDoc=await request(s,target,'GET',undefined,true),before=parse(beforeDoc,kind,proposal.date);
  if(!before||before.revision!==expected.revision||before.mutationId!==expected.mutationId)throw Object.assign(Error('La version en ligne a changé. Comparez à nouveau.'),{code:'conflict',record:before});
  const transforms=[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}],writes=[];
  const revision=before.revision+(accept?1:0),op=accept?mutationId:before.mutationId;
  if(accept){
   // Pending evidence is private to the reporter and PDG. Verify that each
   // referenced photo exists before publishing the accepted report.
   if(kind==='report'&&!proposal.payload.deleted)await preparePhotoWrites(s,scope,proposal.date,proposal.payload,mutationId);
   const fields={mutationId:stringValue(mutationId),writerUid:stringValue(s.uid),payload:stringValue(encodePayload(kind,proposal.date,proposal.payload)),revision:intValue(revision),...(kind!=='expense'&&proposal.payload.deleted===true?{voided:{booleanValue:true}}:{})};
   writes.push({update:{name:root+target,fields},currentDocument:{updateTime:beforeDoc.updateTime},updateTransforms:transforms},{update:{name:root+target+'/versions/'+mutationId,fields},currentDocument:{exists:false},updateTransforms:transforms});
  }
  writes.push({update:{name:root+p,fields:{status:stringValue(status),decisionRevision:intValue(revision),decisionMutationId:stringValue(op),decisionBy:stringValue(s.uid),decisionPreviousPayload:stringValue(beforeDoc.fields.payload.stringValue)}},updateMask:{fieldPaths:['status','decisionRevision','decisionMutationId','decisionBy','decisionPreviousPayload']},currentDocument:{updateTime:doc.updateTime},updateTransforms:['decisionAt','updatedAt'].map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))});
  try{await request(s,':commit','POST',{writes});}
  catch(e){const confirmed=parseProposal(await request(s,p,'GET',undefined,true).catch(()=>null),kind);if(confirmed?.status===status)return confirmed;throw e;}
  const confirmed=parseProposal(await request(s,p,'GET',undefined,true),kind);
  if(confirmed?.status!==status)throw Error('Décision non confirmée.');return confirmed;
 }
 async function save(scope,kind,date,payload,mutationId,baseRevision,expectedUid,{reviewExisting=false,previousProposalId=null}={}){

  if(!validMutation(mutationId)||!(baseRevision===null||Number.isSafeInteger(baseRevision)&&baseRevision>=1))throw Error('Révision invalide.');
  const encoded=encodePayload(kind,date,payload),p=path(scope,kind,date),s=await identity(expectedUid);
  const same=row=>row?.mutationId===mutationId&&row.writerUid===s.uid&&encodePayload(kind,date,row.payload)===encoded;
  const beforeDoc=await request(s,p,'GET',undefined,true),before=parse(beforeDoc,kind,date);
  if(same(before))return before;
  async function submitExisting(doc,prior=null){
   // Distinct saves remain distinct proposals; the server's official revision never
   // changes until a PDG accepts one. If a response was lost, the operation ID is reused.
   const actual=parse(doc,kind,date);
   if(!actual)throw Error('Déclaration officielle indisponible. Conservez le brouillon.');
   const previous=validMutation(previousProposalId)&&previousProposalId!==mutationId
    ?parseProposal(await request(s,proposalPath(scope,kind,previousProposalId),'GET',undefined,true),kind):null;
   const ownPending=previous?.status==='pending'&&previous.writerUid===s.uid&&previous.date===date?previous:null;
   if(!prior&&ownPending&&equivalentPayload(kind,date,ownPending.payload,payload))return {...actual,kind,date,reviewPending:true,proposal:ownPending};
   if(!prior&&!ownPending&&equivalentPayload(kind,date,actual.payload,payload))return actual;
   try{
    const proposal=await propose(s,scope,kind,date,payload,encoded,mutationId,baseRevision,actual,doc);
    return {...actual,kind,date,reviewPending:true,proposal};
   }catch(e){
    // The official version may have changed while this proposal was submitted.
    // Re-observe once without asking the employee to resolve an owner conflict.
    const currentDoc=await request(s,p,'GET',undefined,true).catch(()=>null),current=parse(currentDoc,kind,date);
    if(!current||current.revision===actual.revision&&current.mutationId===actual.mutationId)throw e;
    const proposal=await propose(s,scope,kind,date,payload,encoded,mutationId,baseRevision,current,currentDoc);
    return {...current,kind,date,reviewPending:true,proposal};
   }
  }
  if(reviewExisting){
   const prior=parseProposal(await request(s,proposalPath(scope,kind,mutationId),'GET',undefined,true),kind);
   if(prior||before){
    // A previously confirmed initial creation is also idempotent after the PDG
    // has reviewed a later version. Never reconstruct it as a new proposal.
    if(!prior&&before&&before.revision>1){
     const version=parse(await request(s,p+'/versions/'+mutationId,'GET',undefined,true),kind,date);
     if(same(version))return before;
    }
    return submitExisting(beforeDoc,prior);
   }
  }
  if((before?.revision??null)!==baseRevision)throw Object.assign(Error('Une autre saisie existe déjà. Comparez avant de remplacer.'),{code:'conflict',record:before});
  const fields={mutationId:stringValue(mutationId),writerUid:stringValue(s.uid),payload:stringValue(encoded),revision:intValue((baseRevision??0)+1),...(kind!=='expense'&&payload.deleted===true?{voided:{booleanValue:true}}:{})};
  const photoWrites=kind==='report'&&!payload.deleted?await preparePhotoWrites(s,scope,date,payload,mutationId):[];
  const transforms=[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}];
  const writes=[{update:{name:root+p,fields},currentDocument:beforeDoc?{updateTime:beforeDoc.updateTime}:{exists:false},updateTransforms:transforms},{update:{name:root+p+'/versions/'+mutationId,fields},currentDocument:{exists:false},updateTransforms:transforms},...photoWrites];
  try{await request(s,':commit','POST',{writes});}catch(e){
   const actualDoc=await request(s,p,'GET',undefined,true).catch(()=>null),actual=parse(actualDoc,kind,date);
   if(same(actual))return actual;
   if(reviewExisting&&actual)return submitExisting(actualDoc);
   if(actual&&(actual.revision!==baseRevision))throw Object.assign(Error('Une autre saisie a été enregistrée. Conservez votre brouillon.'),{code:'conflict',record:actual});
   throw e;
  }
  const confirmed=parse(await request(s,p,'GET',undefined,true),kind,date);
  if(!same(confirmed)){
   if(reviewExisting&&confirmed){const version=parse(await request(s,p+'/versions/'+mutationId,'GET',undefined,true),kind,date);if(same(version))return confirmed;}
   throw Error('Transmission non confirmée. Conservez la saisie.');
  }
  return confirmed;
 }
 function catalogPath(scope){return path(scope,'report')+'/meta/report-catalog';}
 function parseCatalog(doc){
  if(!doc)return [];
  const raw=doc.fields?.catalog?.stringValue;
  if(typeof raw!=='string'||raw.length>25000)throw Error('Catalogue en ligne illisible.');
  return validatedCatalog(JSON.parse(raw));
 }
 async function getCatalog(scope,expectedUid){
  const s=await identity(expectedUid);return parseCatalog(await request(s,catalogPath(scope),'GET',undefined,true));
 }
 async function publishCatalog(scope,catalog,expectedUid){
  const normalized=validatedCatalog(catalog),raw=JSON.stringify(normalized),s=await identity(expectedUid),p=catalogPath(scope);
  if(raw.length>25000)throw Error('Catalogue partagé trop volumineux.');
  const current=await request(s,p,'GET',undefined,true);
  if(current&&JSON.stringify(parseCatalog(current))===raw)return {unchanged:true};
  const writes=[{update:{name:root+p,fields:{catalog:stringValue(raw)}},currentDocument:current?{updateTime:current.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}];
  await request(s,':commit','POST',{writes});
  const saved=parseCatalog(await request(s,p,'GET',undefined,true));if(JSON.stringify(saved)!==raw)throw Error('Catalogue non confirmé.');
  return {published:true};
 }
 function farmPath(scope){
  if(![scope.orgId,scope.farmId].every(idOK))throw Error('Portée de ferme invalide.');
  return '/frammanagerSharedWorkspacesV1/'+scope.orgId+'/farms/'+scope.farmId;
 }
 function stockCommandPath(scope,id){if(!validCommandId(id))throw Error('Identifiant de déclaration invalide.');return farmPath(scope)+'/stockCommands/'+id;}
 function parseCommand(doc){
  if(!doc)return null;
  const f=doc.fields??{},id=doc.name?.split('/').at(-1),status=f.status?.stringValue,writerUid=f.writerUid?.stringValue;
  if(!validCommandId(id)||!['pending','applied','needs_review'].includes(status)||typeof writerUid!=='string'||!writerUid)throw Error('Déclaration de stock illisible.');
  const payload=fromMilli({kind:f.kind?.stringValue,itemId:f.itemId?.stringValue,unit:f.unit?.stringValue,direction:f.direction?.stringValue,date:f.date?.stringValue,quantityMilli:Number(f.quantityMilli?.integerValue),reason:f.reason?.stringValue,productName:f.productName?.stringValue,category:f.category?.stringValue,receiptId:f.receiptId?.stringValue,...(f.amountTotal!==undefined?{amountTotal:Number(f.amountTotal.integerValue)}:{})});
  return {id,payload,status,writerUid,createdAt:f.createdAt?.timestampValue??null,handledAt:f.handledAt?.timestampValue??null,message:f.message?.stringValue??''};
 }
 async function getStockCommand(scope,id,uid){const s=await identity(uid);return parseCommand(await request(s,stockCommandPath(scope,id),'GET',undefined,true));}
 async function submitStockCommand(scope,id,input,uid){
  const payload=normalizeMovement(input),p=stockCommandPath(scope,id),s=await identity(uid);
  const same=row=>row?.writerUid===s.uid&&JSON.stringify(row.payload)===JSON.stringify(payload);
  const previous=parseCommand(await request(s,p,'GET',undefined,true));
  if(previous){if(same(previous))return previous;throw Error('Identifiant déjà utilisé pour une autre déclaration.');}
  const fields=Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,typeof v==='number'?intValue(v):stringValue(v)]));
  Object.assign(fields,{writerUid:stringValue(s.uid),status:stringValue('pending')});
  try{await request(s,':commit','POST',{writes:[{update:{name:root+p,fields},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]}]});}
  catch(e){const existing=parseCommand(await request(s,p,'GET',undefined,true).catch(()=>null));if(same(existing))return existing;throw e;}
  const confirmed=parseCommand(await request(s,p,'GET',undefined,true));if(!same(confirmed))throw Error('Déclaration non confirmée.');
  return confirmed;
 }
 async function listStockCommands(scope,uid,{pendingOnly=false,after=null}={}){
  const s=await identity(uid),query={from:[{collectionId:'stockCommands'}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT};
  if(pendingOnly)query.where={fieldFilter:{field:{fieldPath:'status'},op:'EQUAL',value:stringValue('pending')}};
  if(after)query.startAt={values:[{referenceValue:root+stockCommandPath(scope,after)}],before:false};
  const rows=await request(s,farmPath(scope)+':runQuery','POST',{structuredQuery:query});
  if(!Array.isArray(rows))throw Error('Déclarations de stock indisponibles.');
  const docs=rows.flatMap(r=>r.document?[r.document]:[]),items=[],invalid=[];
  for(const doc of docs)try{items.push(parseCommand(doc));}catch{invalid.push({id:doc.name?.split('/').at(-1),error:'Déclaration non conforme, conservée en ligne.'});}
  return {items,invalid,next:docs.length===LIMIT?docs.at(-1).name.split('/').at(-1):null};
 }
 async function acknowledgeStockCommand(scope,id,status,message,uid){
  if(!['applied','needs_review'].includes(status)||typeof message!=='string'||message.length>200)throw Error('Validation de stock invalide.');
  const s=await identity(uid),p=stockCommandPath(scope,id),doc=await request(s,p,'GET',undefined,true),existing=parseCommand(doc);
  if(!existing)throw Error('Déclaration introuvable.');
  if(existing.status===status)return existing;
  if(existing.status!=='pending')throw Error('Déclaration déjà traitée.');
  const fields={status:stringValue(status),message:stringValue(message)};
  await request(s,':commit','POST',{writes:[{update:{name:root+p,fields},updateMask:{fieldPaths:['status','message']},currentDocument:{updateTime:doc.updateTime},updateTransforms:[{fieldPath:'handledAt',setToServerValue:'REQUEST_TIME'}]}]});
  const confirmed=parseCommand(await request(s,p,'GET',undefined,true));if(confirmed?.status!==status)throw Error('Traitement non confirmé.');
  return confirmed;
 }
 function inventoryPath(scope){
  if(![scope.orgId,scope.farmId].every(idOK))throw Error('Portée de stock invalide.');
  return '/frammanagerSharedWorkspacesV1/'+scope.orgId+'/farms/'+scope.farmId+'/meta/inventory';
 }
 function parseStock(doc){
  if(!doc)return null;
  const raw=doc.fields?.stock?.stringValue;
  if(typeof raw!=='string'||raw.length>65000)throw Error('Stock en ligne illisible.');
  return {...cleanStock(JSON.parse(raw)),updatedAt:doc.fields?.updatedAt?.timestampValue??null};
 }
 async function getFarmStock(scope,expectedUid){
  const s=await identity(expectedUid);return parseStock(await request(s,inventoryPath(scope),'GET',undefined,true));
 }
 async function publishFarmStock(scope,stock,expectedUid){
  const value=cleanStock(stock),raw=JSON.stringify(value),s=await identity(expectedUid),p=inventoryPath(scope);
  if(raw.length>65000)throw Error('Stock trop volumineux ; publication non effectuée.');
  const current=await request(s,p,'GET',undefined,true);
  if(current&&JSON.stringify(cleanStock(parseStock(current)))===raw)return {unchanged:true};
  const writes=[{update:{name:root+p,fields:{stock:stringValue(raw)}},currentDocument:current?{updateTime:current.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}];
  await request(s,':commit','POST',{writes});
  if(JSON.stringify(cleanStock(parseStock(await request(s,p,'GET',undefined,true))))!==raw)throw Error('Stock non confirmé.');
  return {published:true};
 }
 function statusPath(scope){return path(scope,'report')+'/meta/band-status';}
 function parseStatus(doc){
  if(!doc)return null;
  const value=doc.fields?.status?.stringValue;
  if(!['active','archived','removed'].includes(value))throw Error('Statut de bande illisible.');
  return value;
 }
 async function getBandStatus(scope,expectedUid){
  const s=await identity(expectedUid);return parseStatus(await request(s,statusPath(scope),'GET',undefined,true));
 }
 async function publishBandStatus(scope,status,expectedUid){
  if(!['active','archived','removed'].includes(status))throw Error('Statut de bande invalide.');
  const s=await identity(expectedUid),p=statusPath(scope),current=await request(s,p,'GET',undefined,true);
  if(parseStatus(current)===status)return {unchanged:true};
  const writes=[{update:{name:root+p,fields:{status:stringValue(status)}},currentDocument:current?{updateTime:current.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}];
  await request(s,':commit','POST',{writes});
  if(parseStatus(await request(s,p,'GET',undefined,true))!==status)throw Error('Statut de bande non confirmé.');
  return {published:true};
 }
 function tariffPath(scope){return path(scope,'report')+'/meta/tariffs';}
 function parseTariffs(doc){
  if(!doc)return null;
  const raw=doc.fields?.catalog?.stringValue;
  if(typeof raw!=='string'||raw.length>65000)throw Error('Catalogue des tarifs illisible.');
  return {...tariffLogic.cleanCatalog(JSON.parse(raw)),updatedAt:doc.fields?.updatedAt?.timestampValue??null};
 }
 async function getTariffs(scope,uid){const s=await identity(uid);return parseTariffs(await request(s,tariffPath(scope),'GET',undefined,true));}
 async function publishTariffs(scope,value,uid){
  const raw=JSON.stringify(tariffLogic.cleanCatalog(value)),s=await identity(uid),p=tariffPath(scope);
  if(raw.length>65000)throw Error('Catalogue des tarifs trop volumineux.');
  const current=await request(s,p,'GET',undefined,true);
  if(current&&JSON.stringify(tariffLogic.cleanCatalog(parseTariffs(current)))===raw)return {unchanged:true};
  await request(s,':commit','POST',{writes:[{update:{name:root+p,fields:{catalog:stringValue(raw)}},currentDocument:current?{updateTime:current.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]});
  if(JSON.stringify(tariffLogic.cleanCatalog(parseTariffs(await request(s,p,'GET',undefined,true))))!==raw)throw Error('Catalogue non confirmé.');
  return {published:true};
 }
 function tariffCommandPath(scope,id){if(!validCommandId(id))throw Error('Identifiant de tarif invalide.');return path(scope,'report')+'/tariffCommands/'+id;}
 function parseTariffCommand(doc){
  if(!doc)return null;
  const f=doc.fields??{},id=doc.name?.split('/').at(-1),status=f.status?.stringValue,writerUid=f.writerUid?.stringValue;
  if(!validCommandId(id)||!['pending','applied','needs_review'].includes(status)||typeof writerUid!=='string'||!writerUid)throw Error('Demande de tarif illisible.');
  return {id,payload:tariffLogic.normalizeTariffRequest({storeId:f.storeId?.stringValue,tariffId:f.tariffId?.stringValue,date:f.date?.stringValue}),status,writerUid,createdAt:f.createdAt?.timestampValue,message:f.message?.stringValue??''};
 }
 async function getTariffCommand(scope,id,uid){const s=await identity(uid);return parseTariffCommand(await request(s,tariffCommandPath(scope,id),'GET',undefined,true));}
 async function submitTariffCommand(scope,id,input,uid){
  const payload=tariffLogic.normalizeTariffRequest(input),p=tariffCommandPath(scope,id),s=await identity(uid);
  const same=row=>row?.writerUid===s.uid&&JSON.stringify(row.payload)===JSON.stringify(payload);
  const previous=parseTariffCommand(await request(s,p,'GET',undefined,true));
  if(previous){if(same(previous))return previous;throw Error('Identifiant déjà utilisé pour un autre tarif.');}
  const fields=Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,stringValue(v)]));
  Object.assign(fields,{writerUid:stringValue(s.uid),status:stringValue('pending')});
  try{await request(s,':commit','POST',{writes:[{update:{name:root+p,fields},currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]}]});}
  catch(e){const existing=parseTariffCommand(await request(s,p,'GET',undefined,true).catch(()=>null));if(same(existing))return existing;throw e;}
  const confirmed=parseTariffCommand(await request(s,p,'GET',undefined,true));if(!same(confirmed))throw Error('Tarif non confirmé.');
  return confirmed;
 }
 async function listTariffCommands(scope,uid){
  const s=await identity(uid),query={from:[{collectionId:'tariffCommands'}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:LIMIT,where:{fieldFilter:{field:{fieldPath:'status'},op:'EQUAL',value:stringValue('pending')}}};
  const rows=await request(s,path(scope,'report')+':runQuery','POST',{structuredQuery:query});if(!Array.isArray(rows))throw Error('Demandes de tarif indisponibles.');
  const items=[],invalid=[];for(const doc of rows.flatMap(r=>r.document?[r.document]:[]))try{items.push(parseTariffCommand(doc));}catch{invalid.push({id:doc.name?.split('/').at(-1)});}
  return {items,invalid};
 }
 async function acknowledgeTariffCommand(scope,id,status,message,uid){
  if(!['applied','needs_review'].includes(status)||typeof message!=='string'||message.length>200)throw Error('Validation de tarif invalide.');
  const s=await identity(uid),p=tariffCommandPath(scope,id),doc=await request(s,p,'GET',undefined,true),existing=parseTariffCommand(doc);
  if(!existing)throw Error('Tarif introuvable.');if(existing.status===status)return existing;if(existing.status!=='pending')throw Error('Tarif déjà traité.');
  await request(s,':commit','POST',{writes:[{update:{name:root+p,fields:{status:stringValue(status),message:stringValue(message)}},updateMask:{fieldPaths:['status','message']},currentDocument:{updateTime:doc.updateTime},updateTransforms:[{fieldPath:'handledAt',setToServerValue:'REQUEST_TIME'}]}]});
  const confirmed=parseTariffCommand(await request(s,p,'GET',undefined,true));if(confirmed?.status!==status)throw Error('Traitement non confirmé.');
  return confirmed;
 }
 function costPath(scope){return path(scope,'report')+'/meta/cost-summary';}
 function parseCosts(doc){
  if(!doc)return null;
  const raw=doc.fields?.summary?.stringValue;
  if(typeof raw!=='string'||raw.length>65000)throw Error('Résumé des charges illisible.');
  return {...validateCostSummary(JSON.parse(raw)),updatedAt:doc.fields?.updatedAt?.timestampValue??null};
 }
 async function getBandCosts(scope,uid){const s=await identity(uid);return parseCosts(await request(s,costPath(scope),'GET',undefined,true));}
 async function publishBandCosts(scope,summary,uid){
  const raw=JSON.stringify(validateCostSummary(summary)),s=await identity(uid),p=costPath(scope);
  if(raw.length>65000)throw Error('Résumé des charges trop volumineux.');
  const current=await request(s,p,'GET',undefined,true);
  if(current&&JSON.stringify(validateCostSummary(parseCosts(current)))===raw)return {unchanged:true};
  await request(s,':commit','POST',{writes:[{update:{name:root+p,fields:{summary:stringValue(raw)}},currentDocument:current?{updateTime:current.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]});
  if(JSON.stringify(validateCostSummary(parseCosts(await request(s,p,'GET',undefined,true))))!==raw)throw Error('Résumé des charges non confirmé.');
  return {published:true};
 }
 function resultPath(scope){return path(scope,'report')+'/meta/band-result';}
 function parseResult(doc){
  if(!doc)return null;
  const f=doc.fields??{},value={};
  for(const k of ['received','live','deaths','consumed','sacks','charges','sales','balance','unpriced']){
   if(f[k]?.integerValue===undefined&&f[k]?.doubleValue===undefined)throw Error('Bilan en ligne illisible.');
   value[k]=Number(f[k].integerValue??f[k].doubleValue);
  }
  value.provisional=f.provisional?.booleanValue;
  return {...validateResult(value),updatedAt:f.updatedAt?.timestampValue??null};
 }
 async function getResult(scope,expectedUid){
  const s=await identity(expectedUid);return parseResult(await request(s,resultPath(scope),'GET',undefined,true));
 }
 async function publishResult(scope,result,expectedUid){
  const value=validateResult(result),s=await identity(expectedUid),p=resultPath(scope);
  const current=await request(s,p,'GET',undefined,true);
  const before=parseResult(current);
  if(before&&JSON.stringify(validateResult(before))===JSON.stringify(value))return {unchanged:true};
  const fields=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,typeof v==='boolean'?{booleanValue:v}:Number.isSafeInteger(v)?intValue(v):{doubleValue:v}]));
  const writes=[{update:{name:root+p,fields},currentDocument:current?{updateTime:current.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}];
  await request(s,':commit','POST',{writes});
  const confirmed=parseResult(await request(s,p,'GET',undefined,true));
  if(!confirmed||JSON.stringify(validateResult(confirmed))!==JSON.stringify(value))throw Error('Bilan non confirmé.');
  return {published:true};
 }
 return {get,list,listChanges,listVersions,save,getPhoto,getProposal,listProposals,listProposalChanges,resolveProposal,getCatalog,publishCatalog,getResult,publishResult,getBandCosts,publishBandCosts,getBandStatus,publishBandStatus,getFarmStock,publishFarmStock,getStockCommand,submitStockCommand,listStockCommands,acknowledgeStockCommand,getTariffs,publishTariffs,getTariffCommand,submitTariffCommand,listTariffCommands,acknowledgeTariffCommand};
}
module.exports={equivalentPayload,createSharedRecords,normalize,encodePayload,parse,validDate,validKey,rightFor,MAX_BYTES};
