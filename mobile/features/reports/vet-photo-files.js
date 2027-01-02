import {Directory,File,Paths} from 'expo-file-system';
const {createPhotoStage}=require('./vet-photo-stage.cjs');
const {MAX_INPUT_BYTES,MAX_B64}=require('./vet-photo.cjs');
const folder=loc=>new Directory(Paths.document,'frammanager-vet-private-v1',...loc.parts);
const raw=loc=>new File(folder(loc),'original.'+loc.format);
const compressed=loc=>new File(folder(loc),'photo.jpg.b64');
async function drop(file){if(file.exists)await file.delete();}
function ensureLocalSource(file){if(!file.exists||!file.size)throw Error('Impossible de lire cette photo. Réessayez, votre brouillon reste intact.');}
const files={
 async header(source){
  ensureLocalSource(source);const handle=source.open();
  try{return await handle.readBytes(8);}finally{handle.close();}
 },
 async copyRaw(loc,source,size){
  await folder(loc).create({idempotent:true,intermediates:true});
  const target=raw(loc),partial=new File(folder(loc),'pending-copy.tmp');
  if(target.exists||compressed(loc).exists)throw Error('Une photo utilise déjà cet identifiant.');
  try{
   await drop(partial);await source.copy(partial);
   if(!partial.exists||partial.size!==size)throw Error('Copie locale incomplète.');
   await partial.move(target);
   if(!target.exists||target.size!==size)throw Error('Copie locale non confirmée.');
  }catch(e){await drop(partial).catch(()=>{});await drop(target).catch(()=>{});throw e;}
 },
 async readCompressed(loc){const f=compressed(loc);return f.exists&&f.size<=MAX_B64?await f.text():null;},
 async readRaw(loc){const f=raw(loc);ensureLocalSource(f);if(f.size>MAX_INPUT_BYTES)throw Error('Photo locale supérieure à 32 Mo.');return new Uint8Array(await f.bytes());},
 async writeCompressed(loc,data){
  const dest=compressed(loc),partial=new File(folder(loc),'photo.tmp');
  await drop(partial);await partial.create();await partial.write(data);
  if(await partial.text()!==data)throw Error('Photo temporaire non confirmée.');
  if(dest.exists)await drop(dest);
  await partial.move(dest);
 },
 dropRaw:loc=>drop(raw(loc)),
 async rawUri(loc){const f=raw(loc);ensureLocalSource(f);return f.uri;}
};
export const vetPhotoStage=createPhotoStage({files});
export function stageVetPhoto({scope,date,photoId,actor,asset}){
 const source=new File(asset?.uri??'');ensureLocalSource(source);
 return vetPhotoStage.stage({scope,date,id:photoId,actor,source,size:source.size,width:asset?.width,height:asset?.height});
}
