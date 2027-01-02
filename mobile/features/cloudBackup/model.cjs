'use strict';
const {validateOrganisation}=require('../partners/model.cjs');
const {hasPendingLocalPhotos}=require('../reports/vet-photo.cjs');
const pieceLimit=100000, maxPieces=12, schema=1;
const keys=['schema','session','localProfile','organisations','requests','feedStores',
 'moduleLinkRequests','devicePreferences','extensionPrefs'];
const forbidden=/^(password|passwd|idToken|refreshToken|accessToken|authorization|apiKey|privateKey|pushToken|expoPushToken)$/i;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const toSeq=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const mutationOf=s=>toSeq(s?.backupMutation);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const validProfile=p=>plain(p)&&/^local-[a-z0-9-]{8,64}$/.test(p.id??'')&&typeof p.name==='string'&&p.name.trim().length>=2&&p.name.length<=70;
const validate=(s)=>{
 if(!plain(s)||s.schema!==1||!validProfile(s.localProfile)||s.session!==s.localProfile.id||
    !Array.isArray(s.organisations)||!Array.isArray(s.requests))throw Error('Sauvegarde locale non valide.');
 for(const k of ['feedStores','moduleLinkRequests'])if(own(s,k)&&!Array.isArray(s[k]))throw Error('Format de sauvegarde incompatible.');
 for(const o of s.organisations)if(!plain(o)||typeof o.id!=='string'||!Array.isArray(o.farms)||
   !Array.isArray(o.members)||!Array.isArray(o.roles)||!validateOrganisation(o)||o.farms.some(f=>!plain(f)||typeof f.id!=='string'||!Array.isArray(f.bands)))
     throw Error('Format des entreprises incompatible.');
 return s;
};
function pack(state){
 validate(state);
 if(hasPendingLocalPhotos(state))throw Error('Une photo vétérinaire locale attend sa préparation. Réessayez la sauvegarde dans quelques instants ; aucune donnée n’a été effacée.');
 // Never enable this transfer for a future synced/shared workspace without a scoped export.
 if(state.cloudWorkspace||state.cloudOrganisations||state.remoteOrganisations)throw Error('Les espaces déjà partagés en ligne ne sont pas exportés ici.');
 let localFiles=0;
 const snapshot=Object.fromEntries(keys.filter(k=>own(state,k)).map(k=>[k,state[k]]));
 const payload=JSON.stringify(snapshot,(key,value)=>{
  if(forbidden.test(key))return undefined;
  if(typeof value==='string'&&/^(file|content|blob):/i.test(value)){localFiles++;return null;}
  if(key==='pdf'&&plain(value)&&typeof value.key==='string'&&/\.pdf$/i.test(value.key))localFiles++;
  return value;
 });
 const parts=[];
 for(let i=0;i<payload.length;){
  let end=Math.min(i+pieceLimit,payload.length);
  if(end<payload.length&&/[\uD800-\uDBFF]/.test(payload[end-1]))--end;
  parts.push(payload.slice(i,end));i=end;
  if(parts.length>maxPieces)throw Error('Sauvegarde trop volumineuse pour ce mode ; rien n’a été envoyé.');
 }
 return {format:schema,parts,localFiles};
}
function unpack(envelope,parts){
 if(envelope?.format!==schema||!Array.isArray(parts)||parts.length!==envelope.count||
    parts.length<1||parts.length>maxPieces||parts.some(s=>typeof s!=='string'||!s.length||s.length>pieceLimit))
  throw Error('Sauvegarde incomplète ou incompatible ; rien n’a été restauré.');
 let decoded;
 try{decoded=JSON.parse(parts.join(''));}catch{throw Error('Contenu de sauvegarde illisible.');}
 if(!plain(decoded)||Object.keys(decoded).some(k=>!keys.includes(k)))throw Error('Format de sauvegarde incompatible.');
 return validate(decoded);
}
function pristine(s){
 return s?.schema===1&&!s.cloudResetPending&&s.session==null&&s.localProfile==null&&
   Array.isArray(s.organisations)&&!s.organisations.length&&Array.isArray(s.requests)&&!s.requests.length&&
   (s.feedStores?.length??0)===0&&(s.moduleLinkRequests?.length??0)===0;
}
function restoreOnEmpty(current,snapshot,meta){
 if(!pristine(current))throw Error('Cet appareil contient déjà un espace local. La restauration ne le remplacera pas.');
 const snapshotState=validate(snapshot);
 return {...snapshotState,cloudBackupMeta:{...meta,localMutation:mutationOf(current)+1}};
}
function backupMeta(state,uid){const m=state?.cloudBackupMeta;return m?.uid===uid&&Number.isSafeInteger(m.revision)?m.revision:null;}
const snapshotChanged=(before,after)=>keys.some(key=>before[key]!==after[key]);
module.exports={pieceLimit,maxPieces,pack,unpack,pristine,restoreOnEmpty,backupMeta,mutationOf,snapshotChanged};
