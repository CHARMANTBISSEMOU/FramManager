'use strict';
const {pristine}=require('../cloudBackup/model.cjs');
const {memberOf}=require('../access/model.cjs');
const {validateOrganisation}=require('../partners/model.cjs');
const vetPhotos=require('../reports/vet-photo.cjs');
const FORMAT='frammanager-portable-backup', VERSION=1, LIMIT_BYTES=12*1024*1024;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const safeId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const secret=/^(password|passwd|pin|secret|idToken|refreshToken|accessToken|authorization|apiKey|privateKey|pushToken|expoPushToken|mfaPendingCredential|verificationCode|inviteCode|cloudBackupMeta|cloudBackupPreference|__proto__|constructor|prototype)$/i;
const blocked=/^(?:file|content|blob|data):/i;
const requireThat=(x,m='Format de sauvegarde incompatible ou endommagé.')=>{if(!x)throw Error(m);};
const exactKeys=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.includes(k));
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const named=x=>plain(x)&&safeId(x.id)&&typeof x.name==='string'&&x.name.trim().length>=2&&x.name.length<=240;
const unique=rows=>Array.isArray(rows)&&rows.every(x=>safeId(x?.id))&&new Set(rows.map(x=>x.id)).size===rows.length;
// CRC of the UTF-16 code units in JSON. An integrity check, not an authentication signature.
function checksum(s){let c=~0;for(let i=0;i<s.length;i++){let v=s.charCodeAt(i);for(let n=0;n<2;n++){c^=v&255;v>>=8;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}}return ((~c)>>>0).toString(16).padStart(8,'0');}
function byteLength(s){let count=0;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);count+=c<0x80?1:c<0x800?2:(c>=0xd800&&c<=0xdbff&&i+1<s.length&&s.charCodeAt(i+1)>=0xdc00&&s.charCodeAt(i+1)<=0xdfff)?(i++,4):3;}return count;}
function safeTree(value){let nodes=0;function walk(v,depth){requireThat(++nodes<=350000&&depth<65);if(v===null||typeof v==='boolean')return;
 if(typeof v==='number'){requireThat(Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER);return;}
 if(typeof v==='string'){requireThat(!blocked.test(v)&&v.length<=1e6);return;}
 if(Array.isArray(v)){for(const x of v)walk(x,depth+1);return;}
 requireThat(plain(v));for(const [key,item] of Object.entries(v)){requireThat(key.length<=200&&!secret.test(key));walk(item,depth+1);}}
 walk(value,0);
}
const optionalLists=(v,keys)=>keys.every(k=>v[k]===undefined||Array.isArray(v[k]));
const optionalMaps=(v,keys)=>keys.every(k=>v[k]===undefined||plain(v[k]));
const validReportPhoto=x=>{try{vetPhotos.photoFields(x);return true;}catch{return false;}};
const number=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER;
const numOrNull=x=>x==null||number(x);
const dateMap=(m,fn)=>m===undefined||(plain(m)&&Object.entries(m).every(([d,v])=>validDate(d)&&fn(v,d)));
const shapedList=(a,fn)=>a===undefined||(Array.isArray(a)&&a.every(fn));
const bandValid=b=>named(b)&&validDate(b.arrivalDate)&&typeof b.type==='string'&&Number.isSafeInteger(b.received)&&b.received>0&&typeof b.archived==='boolean'&&
 ['day','deaths','sacks','consumed','costs','sales'].every(k=>number(b[k])&&b[k]>=0)&&Number.isSafeInteger(b.live)&&b.live<=b.received&&
 optionalLists(b,['participants','feedChanges','sharedFeed','manualExpenses','financialAdjustments','feedOverrides','localOutbox'])&&
 shapedList(b.participants,x=>plain(x)&&safeId(x.id)&&typeof x.name==='string'&&number(x.subjects)&&x.subjects>=0&&numOrNull(x.capital)&&numOrNull(x.withdrawn))&&
 shapedList(b.feedChanges,x=>plain(x)&&number(x.day)&&shapedList(x.stages,y=>plain(y)&&number(y.from)))&&
 shapedList(b.sharedFeed,x=>plain(x)&&safeId(x.storeId)&&safeId(x.formulaId))&&
 shapedList(b.manualExpenses,x=>plain(x)&&safeId(x.id)&&validDate(x.date)&&number(x.amount))&&
 shapedList(b.financialAdjustments,x=>plain(x)&&safeId(x.id)&&number(x.amount))&&
 dateMap(b.reports,(r,d)=>plain(r)&&r.date===d&&Array.isArray(r.products)&&r.products.every(x=>plain(x)&&safeId(x.id)&&typeof x.name==='string'&&validReportPhoto(x)&&(number(x.quantity)||x.photoId&&x.quantity===null)&&numOrNull(x.price))&&['deaths','consumed','sacks','heating'].every(k=>numOrNull(r[k])))&&
 dateMap(b.reportDrafts,r=>plain(r)&&shapedList(r.products,plain))&&
 dateMap(b.salesRecords,(r,d)=>plain(r)&&r.date===d&&Array.isArray(r.lines)&&r.lines.every(plain)&&['quantity','gross','discount','net'].every(k=>number(r[k])))&&
 dateMap(b.saleDrafts,rows=>Array.isArray(rows)&&rows.every(plain));
const inventoryValid=inventory=>inventory===undefined||(plain(inventory)&&Object.values(inventory).every(x=>plain(x)&&unique(x.items)&&x.items.every(i=>named(i)&&Array.isArray(i.prices)&&i.prices.every(plain))&&Array.isArray(x.movements)&&x.movements.every(plain)));
function validate(s){
 requireThat(exactKeys(s,['schema','session','localProfile','organisations','requests','feedStores','moduleLinkRequests'])&&s.schema===1&&
  exactKeys(s.localProfile,['id','name'])&&/^local-[a-z0-9-]{8,64}$/.test(s.localProfile.id??'')&&typeof s.localProfile.name==='string'&&s.localProfile.name.trim().length>=2&&s.localProfile.name.length<=70&&s.session===s.localProfile.id);
 requireThat(unique(s.organisations)&&unique(s.feedStores)&&Array.isArray(s.requests)&&!s.requests.length&&unique(s.moduleLinkRequests));
 for(const o of s.organisations){
  requireThat(named(o)&&o.owner===s.session&&unique(o.farms)&&unique(o.roles)&&Array.isArray(o.invitations)&&!o.invitations.length&&Array.isArray(o.members)&&o.members.length===1&&o.members[0].id===s.session&&o.members[0].active===true&&o.members[0].role==='owner'&&Array.isArray(o.members[0].farms)&&Array.isArray(o.members[0].bands)&&o.published===false&&!o.companyChat);
  requireThat(o.roles.every(r=>typeof r.label==='string'&&Array.isArray(r.rights)&&r.rights.every(x=>typeof x==='string')));
  requireThat(validateOrganisation(o),'Comptes partenaires invalides ou liens incohérents.');
  for(const f of o.farms){
   requireThat(named(f)&&plain(f.preferences)&&inventoryValid(f.inventory)&&unique(f.bands)&&f.bands.every(bandValid));
   if(f.trashedBands!==undefined)requireThat(Array.isArray(f.trashedBands)&&f.trashedBands.every(x=>plain(x)&&bandValid(x.band)&&Number.isFinite(Date.parse(x.deletedAt))&&safeId(x.deletedBy))&&
     new Set([...f.bands,...f.trashedBands.map(x=>x.band)].map(b=>b.id)).size===f.bands.length+f.trashedBands.length);
  }
 }
 for(const store of s.feedStores)requireThat(named(store)&&store.owner===s.session&&unique(store.ingredients)&&unique(store.formulas)&&optionalLists(store,['operations','tariffs']));
 const hasOrg=x=>s.organisations.some(o=>o.id===x?.orgId&&(!x.farmId||o.farms.some(f=>f.id===x.farmId)));
 for(const link of s.moduleLinkRequests)requireThat(link.senderId===s.session&&link.recipientId===s.session&&hasOrg(link.target)&&(['pending','accepted','cancelled','refused'].includes(link.status))&&
   (link.kind==='feed'?s.feedStores.some(x=>x.id===link.source?.storeId):link.kind==='vet'&&hasOrg(link.source)));
 safeTree(s);return s;
}
function exportFile(state,at=new Date().toISOString()){
 requireThat(!vetPhotos.hasPendingLocalPhotos(state),'Une photo vétérinaire locale attend sa préparation. Réessayez après préparation ; aucun fichier incomplet n’a été créé.');
 requireThat(state?.schema===1&&state.session===state.localProfile?.id&&!!state.session,'Ouvrez votre espace local pour exporter.');
 requireThat(!state.cloudWorkspace&&!state.cloudOrganisations&&!state.remoteOrganisations,'Les espaces partagés en ligne nécessitent un export distinct.');
 requireThat(Array.isArray(state.organisations)&&Array.isArray(state.requests),'Espace local incompatible.');
 requireThat(state.organisations.every(o=>o.owner===state.session&&memberOf(o,state.session))&&(state.feedStores??[]).every(x=>x.owner===state.session),
  'Cet espace contient des entreprises ou magasins appartenant à un autre compte. Aucun fichier n’a été créé.');
 const omission={membres:0,invitations:0,messages:0,demandes:state.requests.length,liaisons:0,fichiers:0};
 const organisations=state.organisations.map(o=>{
  omission.membres+=o.members.length-1;omission.invitations+=(o.invitations??[]).length;omission.messages+=(o.companyChat??[]).length;
  const {companyChat,directoryOnlineUid,...business}=o;
  return {...business,published:false,invitations:[],members:[{id:state.session,name:state.localProfile.name,role:'owner',active:true,farms:[],bands:[]}]};
 });
 const candidate={schema:1,session:state.session,localProfile:{id:state.session,name:state.localProfile.name},organisations,requests:[],feedStores:state.feedStores??[],
  moduleLinkRequests:(state.moduleLinkRequests??[]).filter(x=>{const keep=x.senderId===state.session&&x.recipientId===state.session;if(!keep)omission.liaisons++;return keep;})};
 const data=JSON.parse(JSON.stringify(candidate,(k,v)=>{
  if(secret.test(k))return undefined;
  if(k==='localOutbox')return [];
  if(k==='serverRevision')return null;
  if(typeof v==='string'&&blocked.test(v)){omission.fichiers++;return null;}
  return v;
 }));
 validate(data);requireThat(Number.isFinite(Date.parse(at)));
 const serialized=JSON.stringify(data), content=JSON.stringify({format:FORMAT,version:VERSION,createdAt:at,checksum:checksum(serialized),omission,data});
 requireThat(byteLength(content)<=LIMIT_BYTES,'Sauvegarde trop volumineuse ; aucun fichier n’a été créé.');
 return {content,omission,fileName:'FramManager-'+at.replace(/[^0-9]/g,'').slice(0,17)+'-'+Math.random().toString(36).slice(2,9)+'.frammanager.json'};
}
const summaries=s=>({organisations:s.organisations.length,fermes:s.organisations.reduce((n,o)=>n+o.farms.length,0),bandes:s.organisations.reduce((n,o)=>n+o.farms.reduce((m,f)=>m+f.bands.length,0),0),magasins:s.feedStores.length});
function readFile(raw){
 requireThat(typeof raw==='string'&&byteLength(raw)<=LIMIT_BYTES,'Fichier trop volumineux ou illisible.');
 let e;try{e=JSON.parse(raw);}catch{throw Error('Fichier JSON tronqué ou illisible.');}
 requireThat(exactKeys(e,['format','version','createdAt','checksum','omission','data'])&&e.format===FORMAT&&e.version===VERSION&&Number.isFinite(Date.parse(e.createdAt))&&/^([a-f0-9]{8})$/.test(e.checksum)&&
  exactKeys(e.omission,['membres','invitations','messages','demandes','liaisons','fichiers'])&&Object.values(e.omission).every(v=>Number.isSafeInteger(v)&&v>=0));
 requireThat(checksum(JSON.stringify(e.data))===e.checksum,'Le fichier est incomplet ou a été modifié.');
 const state=validate(e.data);return {state,createdAt:e.createdAt,omission:e.omission,summary:summaries(state)};
}
function restore(current,raw){
 requireThat(pristine(current)&&!current.cloudBackupMeta&&!current.cloudBackupPreference&&!current.cloudWorkspace&&!current.cloudOrganisations&&!current.remoteOrganisations,
  'Cet appareil contient déjà des données. Import annulé, aucun remplacement.');
 return readFile(raw).state;
}
module.exports={FORMAT,VERSION,LIMIT_BYTES,exportFile,readFile,restore,checksum,byteLength};
