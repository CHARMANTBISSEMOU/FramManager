'use strict';
const {project}=require('./model.cjs');
const {makePublicThumbnail,MAX_INPUT_BYTES}=require('./photo.cjs');
async function syncPublishedPhoto({state,orgId,user,api,loadPhoto}){
 const org=state.organisations.find(o=>o.id===orgId);
 if(!org?.published||org.directoryOnlineUid!==user?.uid||!user?.emailVerified||org.owner!==state.session||
    typeof org.directoryPhotoVisibility!=='boolean')return {skipped:true};
 const info=await api.ownerStatus(orgId,user.uid);
 if(!info.owned||!info.card)return {skipped:true};
 project(state,orgId,user,info.card.description);
 if(org.directoryPhotoVisibility&&!org.photo&&!org.directoryPhotoRemoved)return {skipped:true};
 let photoB64;
 if(org.directoryPhotoVisibility&&org.photo){
  const data=await loadPhoto(org.photo,MAX_INPUT_BYTES);
  photoB64=makePublicThumbnail(data);
 }
 if(photoB64===info.card.photoB64)return {unchanged:true};
 return {card:await api.updatePhoto(orgId,photoB64,user.uid)};
}
module.exports={syncPublishedPhoto};
