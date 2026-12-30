'use strict';
const access=require('../access/model.cjs');
const {validPhotoB64}=require('./photo.cjs');
const idOK=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
function project(state,orgId,user,description){
 const org=access.orgOf(state,orgId);
 if(!org||org.owner!==state.session||!access.memberOf(org,state.session))throw Error('Seul le propriétaire local peut publier la fiche.');
 if(!user?.emailVerified||typeof user.uid!=='string'||!(/^[a-zA-Z0-9_-]{1,128}$/.test(user.uid)))throw Error('Connectez votre compte Firebase avec une adresse vérifiée.');
 if([state.cloudBackupMeta?.uid,state.cloudBackupPreference?.uid,state.cloudResetPending?.uid].some(uid=>uid&&uid!==user.uid)||state.cloudResetPending)throw Error('Vérifiez le compte Firebase associé à cet espace.');
 const desc=String(description??org.description??'').trim();
 const registered=String(org.registered??'').trim();
 if(!idOK(org.id)||!text(org.name,2,70)||!text(desc,0,240)||!text(registered,1,80))throw Error('Vérifiez les informations publiques.');
 return {id:org.id,name:org.name.trim(),description:desc,registered,published:true};
}
function parseCard(id,fields){
 const name=fields?.name?.stringValue,description=fields?.description?.stringValue,registered=fields?.registered?.stringValue;
 if(!idOK(id)||fields?.published?.booleanValue!==true||!text(name,2,70)||!text(description,0,240)||!text(registered,1,80))return null;
 const photo=fields?.photoB64?.stringValue;
 return {id,name,description,registered,published:true,...(validPhotoB64(photo)?{photoB64:photo}:{})};
}
function mergeDirectory(local,remote){
 const online=new Set(remote.map(x=>x.id));
 return [...remote.map(x=>({...x,...(x.photoB64?{photo:'data:image/jpeg;base64,'+x.photoB64}:{}),online:true})),...local.filter(x=>!online.has(x.id)).map(x=>({...x,online:false}))];
}
module.exports={project,parseCard,mergeDirectory,idOK};
