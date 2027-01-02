'use strict';
const codec=require('../publicDirectory/photo.cjs');
const MAX_B64=600000,MAX_EDGE=1600,MAX_PER_REPORT=10,MAX_INPUT_BYTES=32*1024*1024;
const INPUT_LIMITS=Object.freeze({maxInput:MAX_INPUT_BYTES,maxDim:10000,maxPixels:32000000,maxPngPixels:16000000,maxMemoryMB:256});
const localTag=v=>typeof v==='string'&&/^(owner-local-[a-z0-9-]{8,64}|member-[A-Za-z0-9_-]{1,128})\.(jpg|png)$/.test(v);
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(v);
const validPhotoB64=b64=>codec.validPhotoB64(b64,MAX_B64,MAX_EDGE);
function compress(bytes){return codec.makeThumbnail(bytes,MAX_EDGE,MAX_B64,INPUT_LIMITS);}
function photoFields(row,{local=true}={}){
 if(row?.photoId==null&&row?.photoB64==null&&row?.photoPending==null)return {};
 if(!validId(row.photoId)||row.photoB64!=null&&!validPhotoB64(row.photoB64)||row.photoPending!=null&&(!localTag(row.photoPending)||row.photoB64!=null))throw Error('Photo vétérinaire non conforme. Reprenez la photo.');
 return {photoId:row.photoId,...(local&&row.photoB64?{photoB64:row.photoB64}:{}),...(local&&row.photoPending?{photoPending:row.photoPending}:{})};
}
function photosForReport(rows,{local=true}={}){
 const seen=new Set(),photos=[];
 for(const row of rows??[]){
  const photo=photoFields(row,{local});
  if(!photo.photoId)continue;
  if(seen.has(photo.photoId))throw Error('Une photo est déjà associée à une autre ligne.');
  seen.add(photo.photoId);photos.push(photo);
 }
 if(photos.length>MAX_PER_REPORT)throw Error('Ce rapport peut contenir au maximum '+MAX_PER_REPORT+' photos.');
 return photos;
}
// Called only after a successful, verified save with the owner's own
// report data. The private immutable photo document then serves as canonical
// storage; the local report/outbox retain its reference, not duplicate bytes.
// Never remove unconfirmed images or touch other dates, drafts or audit rows.
function pruneConfirmedPhotoBytes(band,remote){
 if(remote?.kind!=='report'||!remote.payload?.products)return band;
 const ids=new Set(remote.payload.products.map(x=>x.photoId).filter(Boolean));
 if(!ids.size)return band;
 function clean(row){
  if(!row?.products?.some(p=>ids.has(p.photoId)&&(p.photoB64||p.photoPending)))return row;
  return {...row,products:row.products.map(p=>{
   if(!ids.has(p.photoId)||!(p.photoB64||p.photoPending))return p;
   const {photoB64,photoPending,...reference}=p;return reference;
  })};
 }
 const before=band.reports?.[remote.date],current=clean(before);
 let changed=current!==before;
 const outbox=(band.localOutbox??[]).map(op=>{
  if(op.kind!=='report'||op.key!==remote.date)return op;
  const payload=clean(op.payload);
  if(payload===op.payload)return op;changed=true;return {...op,payload};
 });
 return changed?{...band,...(current!==before?{reports:{...band.reports,[remote.date]:current}}:{}),localOutbox:outbox}:band;
}
const label=row=>row?.name?.trim()||'Produit à identifier';
const quantityLabel=row=>row.quantity==null||row.quantity===''?'Quantité à préciser':String(row.quantity)+' '+(row.unit??'');
const pendingPhotos=payload=>(payload?.products??[]).some(row=>row?.photoPending!=null);
function hasPendingLocalPhotos(state){
 for(const org of state?.organisations??[])for(const farm of org.farms??[])for(const band of [...(farm.bands??[]),...(farm.trashedBands??[]).map(x=>x.band).filter(Boolean)]){
  if(Object.values(band.reports??{}).some(pendingPhotos)||Object.values(band.reportDrafts??{}).some(pendingPhotos)||(band.localOutbox??[]).some(x=>x.kind==='report'&&pendingPhotos(x.payload)))return true;
 }return false;
}
module.exports={localTag,pendingPhotos,hasPendingLocalPhotos,MAX_B64,MAX_EDGE,MAX_PER_REPORT,MAX_INPUT_BYTES,validId,validPhotoB64,compress,photoFields,photosForReport,pruneConfirmedPhotoBytes,label,quantityLabel};
