'use strict';
const photo=require('./vet-photo.cjs');
const safeScope=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function location(scope,date,ref){
 const row=photo.photoFields(ref);
 if(!row.photoPending||![scope?.orgId,scope?.farmId,scope?.bandId].every(safeScope)||!/^\d{4}-\d{2}-\d{2}$/.test(date??''))throw Error('Emplacement privé de la photo invalide.');
 const [actor,format]=row.photoPending.split('.');
 return {parts:[actor,scope.orgId,scope.farmId,scope.bandId,date,row.photoId],format,tag:row.photoPending,id:row.photoId};
}
function imageType(header){
 if(header?.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>n===header[i]))return 'png';
 if(header?.length>=3&&header[0]===255&&header[1]===216&&header[2]===255)return 'jpg';
 throw Error('Photo illisible. Choisissez une photo JPEG ou PNG.');
}
function validateInput({size,width,height},format){
 if(!Number.isSafeInteger(size)||size<8||size>photo.MAX_INPUT_BYTES)throw Error('Photo illisible ou supérieure à 32 Mo. Utilisez « Recadrer une image ».');
 if(width!=null&&height!=null&&(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>10000||height>10000||width*height>(format==='png'?16000000:32000000)))throw Error('Photo exceptionnellement grande. Utilisez « Recadrer une image ».');
}
function createPhotoStage({files,compress=photo.compress}){
 const running=new Map();
 async function stage({scope,date,id,actor,source,size,width,height}){
  validateInput({size},'jpg');
  const format=imageType(await files.header(source));validateInput({size,width,height},format);
  const ref={photoId:id,photoPending:actor+'.'+format};
  const where=location(scope,date,ref);
  await files.copyRaw(where,source,size); // copy and verify persist BEFORE showing success
  return ref;
 }
 async function prepare(scope,date,ref){
  const where=location(scope,date,ref),key=where.parts.join('/')+'.'+where.format;
  if(running.has(key))return running.get(key);
  const work=(async()=>{
   const cached=await files.readCompressed(where);
   if(photo.validPhotoB64(cached))return cached;
   const bytes=await files.readRaw(where);
   validateInput({size:bytes?.length},where.format);
   if(imageType(bytes)!==where.format)throw Error('Photo locale illisible. Reprenez la photo.');
   const encoded=await compress(bytes);
   if(!photo.validPhotoB64(encoded))throw Error('Compression de la photo non conforme.');
   await files.writeCompressed(where,encoded);
   if(await files.readCompressed(where)!==encoded)throw Error('Copie comprimée non confirmée. La photo originale est conservée.');
   // Cleanup is best effort; failures are not a reason to issue a second write.
   await Promise.resolve().then(()=>files.dropRaw(where)).catch(()=>{});
   return encoded;
  })();
  running.set(key,work);try{return await work;}finally{if(running.get(key)===work)running.delete(key);}
 }
 async function preview(scope,date,ref){
  const where=location(scope,date,ref),cached=await files.readCompressed(where);
  if(photo.validPhotoB64(cached))return 'data:image/jpeg;base64,'+cached;
  return files.rawUri(where);
 }
 return {stage,prepare,preview};
}
function ownerPhotoJobs(state){
 const jobs=[],seen=new Set(),actor='owner-'+state.session;
 if(!/^owner-local-[a-z0-9-]{8,64}$/.test(actor))return jobs;
 for(const org of state.organisations??[])if(org.owner===state.session)for(const farm of org.farms??[])for(const band of [...(farm.bands??[]),...(farm.trashedBands??[]).map(x=>x.band).filter(Boolean)]){
  const scope={orgId:org.id,farmId:farm.id,bandId:band.id};
  const collect=(date,payload)=>{
   for(const row of payload?.products??[])if(row.photoPending?.startsWith(actor+'.')){
    const ref=photo.photoFields(row),loc=location(scope,date,ref),key=loc.parts.join('/');
    if(!seen.has(key)){seen.add(key);jobs.push({scope,date,ref,key});}
   }
  };
  for(const [day,row] of Object.entries(band.reportDrafts??{}))collect(day,row);
  for(const [day,row] of Object.entries(band.reports??{}))collect(day,row);
  for(const op of band.localOutbox??[])if(op.kind==='report')collect(op.key,op.payload);
 }
 return jobs;
}
function materializeOwnerPhoto(state,job,encoded){
 if(!photo.validPhotoB64(encoded)||!job.ref.photoPending?.startsWith('owner-'+state.session+'.'))return state;
 let changed=false;
 const updateBand=band=>{
  if(band.id!==job.scope.bandId)return band;
  const clean=row=>{
   if(!row?.products?.some(p=>p.photoId===job.ref.photoId&&p.photoPending===job.ref.photoPending))return row;
   changed=true;return {...row,products:row.products.map(p=>{
    if(p.photoId!==job.ref.photoId||p.photoPending!==job.ref.photoPending)return p;
    const {photoPending,...rest}=p;return {...rest,photoB64:encoded};
   })};
  };
  const updateMap=map=>map?.[job.date]?{...map,[job.date]:clean(map[job.date])}:map;
  const nextReports=updateMap(band.reports),nextDrafts=updateMap(band.reportDrafts),nextOutbox=(band.localOutbox??[]).map(op=>op.kind==='report'&&op.key===job.date?{...op,payload:clean(op.payload)}:op);
  return {...band,...(nextReports?{reports:nextReports}:{}),...(nextDrafts?{reportDrafts:nextDrafts}:{}),...(band.localOutbox?{localOutbox:nextOutbox}:{})};
 };
 const organisations=(state.organisations??[]).map(org=>org.owner!==state.session||org.id!==job.scope.orgId?org:{...org,farms:org.farms.map(farm=>farm.id!==job.scope.farmId?farm:{...farm,bands:(farm.bands??[]).map(updateBand),...(farm.trashedBands?{trashedBands:farm.trashedBands.map(t=>({...t,band:updateBand(t.band)}))}:{})})});
 return changed?{...state,organisations}:state;
}
module.exports={imageType,validateInput,location,createPhotoStage,ownerPhotoJobs,materializeOwnerPhoto};
