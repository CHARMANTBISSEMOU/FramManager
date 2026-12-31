'use strict';
const all = ['farm.create','farm.access','farm.settings','farm.inventory.view','farm.inventory.manage','band.create','band.manage','band.delete','company.evolution','company.invite','company.members','company.partners.view','company.partners.manage','band.reports','band.reports.write','band.sales','band.sales.write','band.expenses','band.expenses.write','band.result','band.result.finance','band.result.export'];
const baseRoles = () => [{id:'director',label:'Directeur',rights:['company.evolution','band.result']},{id:'accountant',label:'Comptable',rights:['band.expenses','band.expenses.write','band.result','band.result.export','band.sales']},{id:'manager',label:'Gestionnaire',rights:['band.reports','band.reports.write','band.sales','band.sales.write']}];
const exampleBand = (id,name,day,extra={}) => ({id,name,day,type:'Poulets de chair',arrivalDate:'2026-03-01',received:0,live:0,deaths:0,sacks:0,consumed:0,costs:0,sales:0,archived:false,...extra});
const exampleFarm = (id,name,bands=[]) => ({id,name,bands,preferences:{feedLabels:'Démarrage, Croissance, Finition',notes:''}});
function initialState() { return {schema:1,session:null,organisations:[],requests:[]}; }
const orgOf=(s,id)=>s.organisations.find(o=>o.id===id);
const memberOf=(o,id)=>id?o?.members.find(m=>m.id===id&&m.active):undefined;
const can=(o,id,right)=>Boolean(memberOf(o,id)&&(o.owner===id||o.roles.find(r=>r.id===memberOf(o,id).role)?.rights.includes(right)));
const canFarm=(o,id,farm)=>Boolean(farm&&memberOf(o,id)&&(o.owner===id||memberOf(o,id).farms.includes(farm.id)));
const canBand=(o,id,farm,band)=>Boolean(band&&canFarm(o,id,farm)&&(o.owner===id||memberOf(o,id).bands.includes(band.id)));
const companies=(s,id=s.session)=>s.organisations.filter(o=>memberOf(o,id));
const publicCard=o=>o?.published?{id:o.id,name:o.name,description:o.description,registered:o.registered,...(o.photo?{photo:o.photo}:{})}:null;
const directory=s=>s.organisations.map(publicCard).filter(Boolean);
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const label=(value,max=70)=>{const v=String(value??'').trim();check(v.length>1&&v.length<=max,'Vérifiez le texte saisi.');return v;};
const patchOrg=(s,id,edit)=>({...s,organisations:s.organisations.map(o=>o.id===id?edit(o):o)});
const patchFarm=(s,id,fid,edit)=>patchOrg(s,id,o=>({...o,farms:o.farms.map(f=>f.id===fid?edit(f):f)}));
const assertRight=(s,id,right)=>{const o=orgOf(s,id);check(can(o,s.session,right),'Action non autorisée.');return o;};
const activeBands=f=>f.bands.filter(b=>!b.archived);
const parseCatalog=v=>[...new Set((Array.isArray(v)?v:String(v??'').split(/\r?\n|;/)).map(x=>String(x).trim()).filter(Boolean))].slice(0,60).map(x=>label(x,90));
function renameCompany(s,id,rawName){
 const o=orgOf(s,id);
 check(o&&o.owner===s.session&&memberOf(o,s.session),'Seul le PDG peut modifier le nom de l’entreprise.');
 const title=label(rawName);
 if(title===o.name)return s;
 return patchOrg(s,id,old=>({...old,name:title}));
}
function updatePublicProfile(s,id,{published,description,onlineUid=null,includePhoto}){
 const o=orgOf(s,id);check(o&&o.owner===s.session&&memberOf(o,s.session),'Seul le PDG peut modifier la fiche publique.');
 const desc=String(description??'').trim();check(desc.length<=240,'Description trop longue.');
 return patchOrg(s,id,old=>({...old,published:published===true,description:desc,directoryOnlineUid:published&&onlineUid?onlineUid:null,...(typeof includePhoto==='boolean'?{directoryPhotoVisibility:includePhoto}:{})}));
}
function updateCompanyPhoto(s,id,photo){
 const o=orgOf(s,id);check(o&&o.owner===s.session&&memberOf(o,s.session),'Seul le PDG peut modifier la photo du profil.');
 check(photo===null||/^file:\/\/[^\r\n]+$/i.test(photo),'Photo locale invalide.');
 return patchOrg(s,id,x=>({...x,photo,directoryPhotoRemoved:photo===null}));
}
function addFarmCatalogItem(s,id,fid,catalog,value){
 const o=assertRight(s,id,'farm.settings'),f=o.farms.find(x=>x.id===fid);
 check(canFarm(o,s.session,f),'Ferme indisponible.');
 check(['vetProducts','miscLabels'].includes(catalog),'Liste indisponible.');
 const name=label(value,90),items=f.preferences?.[catalog]??[];
 const same=items.find(x=>x.toLocaleLowerCase('fr')===name.toLocaleLowerCase('fr'));
 if(same)return {state:s,name:same};
 check(items.length<60,'Cette liste contient déjà 60 libellés.');
 return {state:patchFarm(s,id,fid,old=>({...old,preferences:{...old.preferences,[catalog]:[...items,name]}})),name};
}
function createCompany(s,input) {
 check(s.session,'Connectez-vous pour continuer.');check(!orgOf(s,input.id),'Entreprise déjà créée.');
 const name=label(input.name);
 const o={id:input.id,name,owner:s.session,published:!!input.published,registered:input.registered,description:input.published?label(input.description,240):'',roles:baseRoles(),invitations:[],farms:[],members:[{id:s.session,name:s.localProfile?.id===s.session?s.localProfile.name:'Propriétaire',role:'owner',active:true,farms:[],bands:[]}]};
 return {...s,organisations:[...s.organisations,o]};
}
function createFarm(s,id,input) {
 const o=assertRight(s,id,'farm.create'), name=label(input.name);
 check(!o.farms.some(f=>f.id===input.id||f.name.toLocaleLowerCase()===name.toLocaleLowerCase()),'Cette ferme existe déjà.');
 return patchOrg(s,id,current=>({...current,farms:[...current.farms,exampleFarm(input.id,name)],members:current.members.map(m=>m.id!==s.session||o.owner===s.session?m:{...m,farms:[...m.farms,input.id]})}));
}
function updateFarm(s,id,fid,input) {
 const o=assertRight(s,id,'farm.settings');const f=o.farms.find(x=>x.id===fid);
 check(canFarm(o,s.session,f),'Ferme indisponible.');const name=label(input.name);
 check(!o.farms.some(other=>other.id!==fid&&other.name.toLocaleLowerCase()===name.toLocaleLowerCase()),'Ce nom est déjà utilisé.');
 return patchFarm(s,id,fid,old=>({...old,name,preferences:{...old.preferences,feedLabels:String(input.feedLabels??'').trim(),notes:String(input.notes??'').trim(),vetProducts:parseCatalog(input.vetProducts),miscLabels:parseCatalog(input.miscLabels)}}));
}
function createBand(s,id,fid,input) {
 const o=assertRight(s,id,'band.create'),f=o.farms.find(x=>x.id===fid);
 check(canFarm(o,s.session,f),'Ferme indisponible.');
 const name=label(input.name),type=label(input.type);
 check(![...f.bands,...(f.trashedBands??[]).map(t=>t.band)].some(x=>x.id===input.id),'Bande déjà créée ou dans la corbeille.');
 check(/^\d{4}-\d{2}-\d{2}$/.test(input.arrivalDate),'Saisissez une date au format AAAA-MM-JJ.');
 const test=new Date(input.arrivalDate+'T00:00:00Z');
 check(!isNaN(test)&&test.toISOString().slice(0,10)===input.arrivalDate,'Date invalide.');
 const received=Number(input.received);check(Number.isSafeInteger(received)&&received>0,'Indiquez un effectif positif.');
 const selected=input.memberIds??[],remote=input.remoteMembers??[];
 check(Array.isArray(selected)&&new Set(selected).size===selected.length&&Array.isArray(remote)&&new Set(remote).size===remote.length&&remote.length<=20,'Sélection des membres invalide.');
 if(selected.length||remote.length)check(o.owner===s.session,'Seul le PDG peut attribuer les accès.');
 check(selected.every(uid=>uid!==o.owner&&canFarm(o,uid,f)),'Un des membres sélectionnés n’a plus accès à cette ferme.');
 if(remote.length)check(typeof input.remoteOwner==='string'&&input.remoteOwner===o.directoryOnlineUid&&remote.every(key=>typeof key==='string'&&key.startsWith(id+'~')&&/^[a-zA-Z0-9_-]{1,128}$/.test(key.slice(id.length+1))),'Les accès distants doivent appartenir à cette entreprise.');
 const b=exampleBand(input.id,name,1,{type,arrivalDate:input.arrivalDate,received,live:received,feedChanges:[],...(remote.length?{pendingBandMembers:{ownerUid:input.remoteOwner,ids:remote}}:{})});
 const next=patchFarm(s,id,fid,old=>({...old,bands:[...old.bands,b]}));
 return patchOrg(next,id,old=>({...old,members:old.members.map(m=>selected.includes(m.id)||o.owner!==s.session&&m.id===s.session?{...m,bands:[...new Set([...m.bands,input.id])]}:m)}));
}
// Le lot est conservé jusqu’à confirmation en ligne, afin qu’une coupure ne crée jamais une seconde bande.
function setPendingBandMembers(s,id,fid,bid,ownerUid,ids){
 const o=orgOf(s,id),f=o?.farms.find(x=>x.id===fid),b=f?.bands.find(x=>x.id===bid);
 check(o?.owner===s.session&&memberOf(o,s.session)&&canBand(o,s.session,f,b)&&!b.archived,'Seul le PDG peut attribuer les accès.');
 check(ownerUid&&ownerUid===o.directoryOnlineUid&&Array.isArray(ids)&&ids.length<=20&&new Set(ids).size===ids.length&&ids.every(key=>typeof key==='string'&&key.startsWith(id+'~')&&/^[a-zA-Z0-9_-]{1,128}$/.test(key.slice(id.length+1))),'Sélection des membres distants invalide.');
 return patchFarm(s,id,fid,old=>({...old,bands:old.bands.map(x=>x.id!==bid?x:{...x,pendingBandMembers:ids.length?{ownerUid,ids}:null})}));
}
function grantLocalBandMembers(s,id,fid,bid,memberIds){
 const o=orgOf(s,id),f=o?.farms.find(x=>x.id===fid),b=f?.bands.find(x=>x.id===bid);
 check(o?.owner===s.session&&memberOf(o,s.session)&&canBand(o,s.session,f,b)&&!b.archived,'Seul le PDG peut attribuer les accès.');
 check(Array.isArray(memberIds)&&new Set(memberIds).size===memberIds.length&&memberIds.every(uid=>uid!==o.owner&&canFarm(o,uid,f)),'Un des membres sélectionnés n’a plus accès à cette ferme.');
 return patchOrg(s,id,old=>({...old,members:old.members.map(m=>memberIds.includes(m.id)?{...m,bands:[...new Set([...m.bands,bid])]}:m)}));
}
function updateBand(s,id,fid,bid,edit,right='band.manage') {
 const o=assertRight(s,id,right), f=o.farms.find(x=>x.id===fid), b=f?.bands.find(x=>x.id===bid);
 check(canBand(o,s.session,f,b)&&!b.archived,'Bande non modifiable.');
 const next=edit(b);
 check(next?.id===b.id&&!next.archived,'Modification de bande non autorisée.');
 // Financial changes to a linked account need the company-wide permission as well.
 if((b.participants??[]).some(p=>(p.partnerLink||p.capitalMovements?.length)&&!(next.participants??[]).some(x=>x.id===p.id)))throw Error('Un participant avec un compte ou des mouvements doit conserver son historique.');
 if(!can(o,s.session,'company.partners.manage')){
  for(const p of next.participants??[]){
   const previous=(b.participants??[]).find(x=>x.id===p.id);
   if(p.partnerLink||previous?.partnerLink)check(JSON.stringify(p.partnerLink)===JSON.stringify(previous?.partnerLink)&&
    (p.withdrawn??0)===(previous?.withdrawn??0)&&JSON.stringify(p.capitalMovements??[])===JSON.stringify(previous?.capitalMovements??[]),
    'Cette modification affecte un compte partenaire. Droit de gestion requis.');
  }
 }
 return patchFarm(s,id,fid,old=>({...old,bands:old.bands.map(x=>x.id===bid?next:x)}));
}
function archiveBand(s,id,fid,bid,at) {
 const o=assertRight(s,id,'band.manage'), f=o.farms.find(x=>x.id===fid),b=f?.bands.find(x=>x.id===bid);
 check(canBand(o,s.session,f,b)&&!b.archived,'Bande non modifiable.');
 return patchFarm(s,id,fid,old=>({...old,bands:old.bands.map(x=>x.id===bid?{...x,archived:true,archivedAt:at}:x)}));
}
// Les bandes en corbeille sont séparées du tableau métier : aucune agrégation
// des rapports, charges, prévisions ou évolution ne doit les inclure.
function canTrashBand(o,uid,f,b){return can(o,uid,'band.delete')&&canBand(o,uid,f,b);}
function trashBand(s,id,fid,bid,confirmation,at){
 const o=assertRight(s,id,'band.delete'),f=o.farms.find(x=>x.id===fid),b=f?.bands.find(x=>x.id===bid);
 check(canTrashBand(o,s.session,f,b),'Bande indisponible ou action non autorisée.');
 check(confirmation===b.name,'Recopiez exactement le nom de la bande pour confirmer.');
 check(typeof at==='string'&&Number.isFinite(Date.parse(at)),'Date de suppression invalide.');
 check(!(f.trashedBands??[]).some(t=>t.band.id===bid),'Cette bande est déjà dans la corbeille.');
 return patchFarm(s,id,fid,old=>({...old,bands:old.bands.filter(x=>x.id!==bid),trashedBands:[...(old.trashedBands??[]),{band:b,deletedAt:at,deletedBy:s.session}]}));
}
function trashEntries(o,uid,f){
 if(!can(o,uid,'band.delete')||!canFarm(o,uid,f))return [];
 return (f.trashedBands??[]).filter(t=>canTrashBand(o,uid,f,t.band));
}
function restoreBand(s,id,fid,bid){
 const o=assertRight(s,id,'band.delete'),f=o.farms.find(x=>x.id===fid);
 const row=trashEntries(o,s.session,f).find(t=>t.band.id===bid);
 check(row,'Bande indisponible ou action non autorisée.');
 check(!f.bands.some(b=>b.id===bid),'Une bande de même identifiant existe déjà.');
 return patchFarm(s,id,fid,old=>({...old,bands:[...old.bands,row.band],trashedBands:old.trashedBands.filter(t=>t.band.id!==bid)}));
}
function revokeFarm(s,id,fid,uid) {
 const o=assertRight(s,id,'farm.access'), f=o.farms.find(x=>x.id===fid);
 check(canFarm(o,s.session,f),'Ferme indisponible.');check(uid!==o.owner,'Le propriétaire ne peut pas être retiré.');
 const removed=new Set([...f.bands,...(f.trashedBands??[]).map(t=>t.band)].map(b=>b.id));
 return patchOrg(s,id,current=>({...current,members:current.members.map(m=>m.id!==uid?m:{...m,farms:m.farms.filter(x=>x!==fid),bands:m.bands.filter(x=>!removed.has(x))})}));
}
function manageMember(s,id,uid,role) {
 const o=assertRight(s,id,'company.members');
 check(uid!==o.owner&&memberOf(o,uid),'Ce membre ne peut pas être modifié.');
 const target=memberOf(o,uid), existing=o.roles.find(r=>r.id===target.role), next=o.roles.find(r=>r.id===role);
 check(role===null||next,'Rôle indisponible.');
 check([...(existing?.rights??[]),...(next?.rights??[])].every(key=>can(o,s.session,key)),'Droits insuffisants pour gérer ce rôle.');
 return patchOrg(s,id,current=>({...current,members:current.members.map(m=>m.id!==uid?m:role===null?{...m,active:false,farms:[],bands:[]}:{...m,role})}));
}
function saveRole(s,id,role) {
 const o=assertRight(s,id,'company.members');
 const name=label(role.label),rights=Array.from(new Set(role.rights??[]));
 const former=o.roles.find(r=>r.id===role.id);
 check(role.id!=='owner'&&[...(former?.rights??[]),...rights].every(item=>all.includes(item)&&can(o,s.session,item)),'Droits non autorisés.');
 check(!o.roles.some(r=>r.id!==role.id&&r.label.toLocaleLowerCase()===name.toLocaleLowerCase()),'Ce rôle existe déjà.');
 return patchOrg(s,id,current=>({...current,roles:[...current.roles.filter(x=>x.id!==role.id),{id:role.id,label:name,rights}]}));
}
function rotateCode(s,id,role,code,farmId=null) {
 const o=assertRight(s,id,'company.invite'), spec=o.roles.find(r=>r.id===role);
 check(spec&&spec.rights.every(r=>can(o,s.session,r)),'Rôle indisponible.');
 const scope=farmId?'farm':'company';
 if(farmId)check(canFarm(o,s.session,o.farms.find(f=>f.id===farmId)),'Ferme indisponible.');
 check(/^\d{6}$/.test(code)&&!s.organisations.some(x=>x.invitations.some(i=>i.code===code)),'Le code doit être unique.');
 return patchOrg(s,id,current=>({...current,invitations:[...current.invitations.map(i=>i.scope===scope&&i.role===role&&(i.farmId??null)===farmId?{...i,active:false}:i),{id:code,role,code,active:true,scope,...(farmId?{farmId}:{})}]}));
}
function lookupInvitation(s,code,context=null) {
 check(/^\d{6}$/.test(code),'Le code contient 6 chiffres.');
 for(const o of s.organisations){
   if(context&&o.id!==context) continue;
   const i=o.invitations.find(x=>x.code===code&&x.active&&(context?x.scope==='farm':x.scope==='company'));
   if(i&&o.roles.some(r=>r.id===i.role)) {
     const f=i.farmId?o.farms.find(x=>x.id===i.farmId):null;
     if(i.scope==='farm'&&!f)break;
     return {orgId:o.id,name:o.name,code,role:i.role,roleLabel:o.roles.find(r=>r.id===i.role).label,scope:i.scope,farmId:f?.id,farmName:f?.name};
   }
 }
 throw new Error('Code invalide ou expiré.');
}
function acceptInvitation(s,code,context=null) {
 check(s.session,'Connectez-vous pour continuer.');
 const i=lookupInvitation(s,code,context),o=orgOf(s,i.orgId),m=memberOf(o,s.session);
 check(!context||m,'Vous devez déjà être membre de cette entreprise.');
 if (m&&i.scope==='company') return s;
 return patchOrg(s,o.id,x=>({...x,members:[...x.members.filter(item=>item.id!==s.session),
  m?{...m,farms:[...new Set([...m.farms,i.farmId])]}:{id:s.session,name:'Propriétaire',active:true,role:i.role,farms:[],bands:[]}]}));
}
function requestAccess(s,id,input) {
 check(s.session,'Connectez-vous pour continuer.');check(publicCard(orgOf(s,id)),'Fiche indisponible.');
 check(!memberOf(orgOf(s,id),s.session),'Vous êtes déjà membre.');
 check(!s.requests.some(r=>r.orgId===id&&r.userId===s.session&&r.status==='pending'),'Une demande est déjà en attente.');
 return {...s,requests:[...s.requests,{id:input.id,orgId:id,userId:s.session,name:label(input.name),status:'pending',messages:[{author:s.session,text:label(input.text,500)}]}]};
}
function decideAccess(s,id,requestId,role) {
 const o=orgOf(s,id);check(o?.owner===s.session&&memberOf(o,s.session),'Seul le propriétaire peut traiter cette demande.');
 const r=s.requests.find(x=>x.id===requestId&&x.orgId===id&&x.status==='pending');check(r,'Demande indisponible.');
 check(!role||o.roles.some(x=>x.id===role),'Rôle indisponible.');
 const next={...s,requests:s.requests.map(x=>x.id===requestId?{...x,status:role?'accepted':'refused'}:x)};
 return !role||memberOf(o,r.userId)?next:patchOrg(next,id,x=>({...x,members:[...x.members.filter(m=>m.id!==r.userId),{id:r.userId,name:r.name,role,active:true,farms:[],bands:[]}]}));
}
function addMessage(s,id,text) {
 const r=s.requests.find(x=>x.id===id),o=r&&orgOf(s,r.orgId);
 check(r&&(r.userId===s.session||o.owner===s.session),'Conversation privée.');
 check(r.status==='pending','Cette demande a déjà été traitée.');
 const message={author:s.session,text:label(text,500)};
 return {...s,requests:s.requests.map(x=>x.id===id?{...x,messages:[...x.messages,message]}:x)};
}
module.exports={all,initialState,orgOf,memberOf,can,canFarm,canBand,companies,directory,publicCard,activeBands,createCompany,renameCompany,updatePublicProfile,updateCompanyPhoto,createFarm,updateFarm,addFarmCatalogItem,createBand,setPendingBandMembers,grantLocalBandMembers,updateBand,archiveBand,canTrashBand,trashBand,trashEntries,restoreBand,revokeFarm,manageMember,saveRole,rotateCode,lookupInvitation,acceptInvitation,requestAccess,decideAccess,addMessage};
