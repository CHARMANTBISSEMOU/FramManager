'use strict';
const {pack,unpack,pristine}=require('./model.cjs');
// Compare only the representation actually included in Firebase, not local receipts or files.
function comparable(state){
 const packed=pack(state);
 return unpack({format:packed.format,count:packed.parts.length},packed.parts);
}
function equal(a,b){
 if(a===b)return true;
 if(a==null||b==null||typeof a!==typeof b||typeof a!=='object')return false;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>equal(x,b[i]));
 const ka=Object.keys(a),kb=Object.keys(b);
 return ka.length===kb.length&&ka.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&equal(a[k],b[k]));
}
function compare(local,remote){
 const a=comparable(local),b=comparable(remote),rows=[];
 function entry(label,left,right,kind){
  if(equal(left,right))return;
  const fields={deaths:'morts',sacks:'sacs',consumed:'ration',quantity:'quantité',net:'recettes nettes',gross:'montant brut',amount:'montant',opening:'capital de départ',capital:'capital initial',withdrawn:'retraits',name:'nom',direction:'sens'};
  const details=left&&right&&typeof left==='object'&&typeof right==='object'&&!Array.isArray(left)&&!Array.isArray(right)?
   Object.entries(fields).filter(([key])=>!equal(left[key],right[key])&&[left[key],right[key]].every(v=>v==null||typeof v==='number'||typeof v==='string'))
    .map(([key,name])=>name+' : '+(left[key]??'—')+' ici / '+(right[key]??'—')+' en ligne').join(' · '):'';
  rows.push({label,kind:kind??(left===undefined?'online':right===undefined?'local':'changed'),...(details?{details}:{})});
 }
 function list(label,left=[],right=[],walk){
  const l=new Map((Array.isArray(left)?left:[]).map(v=>[v.id,v])),r=new Map((Array.isArray(right)?right:[]).map(v=>[v.id,v]));
  for(const id of new Set([...l.keys(),...r.keys()])){
   const x=l.get(id),y=r.get(id),title=label+' : '+(x?.name??y?.name??x?.label??y?.label??id);
   if(x&&y&&walk)walk(title,x,y);else entry(title,x,y);
  }
 }
 const omit=(x,keys)=>Object.fromEntries(Object.entries(x).filter(([k])=>!keys.includes(k)));
 function dates(label,x={},y={}){
  for(const date of new Set([...Object.keys(x??{}),...Object.keys(y??{})]))entry(label+' du '+date,x?.[date],y?.[date]);
 }
 entry('Profil local',a.localProfile,b.localProfile);
 list('Entreprise',a.organisations,b.organisations,(label,x,y)=>{
  entry(label+' — paramètres',omit(x,['farms','partnerAccounts']),omit(y,['farms','partnerAccounts']));
  list(label+' / compte partenaire',x.partnerAccounts,y.partnerAccounts,(account,l,r)=>{
   entry(account+' — capital de départ et identité',omit(l,['movements']),omit(r,['movements']));
   list(account+' — mouvement',l.movements,r.movements,(movement,u,v)=>entry(movement+' : '+(u.label??v.label),u,v));
  });
  list(label+' / ferme',x.farms,y.farms,(name,f,g)=>{
   entry(name+' — paramètres, stock, pharmacie ou archives',omit(f,['bands']),omit(g,['bands']));
   list(name+' / bande',f.bands,g.bands,(band,p,q)=>{
    const details=['reports','salesRecords','saleDrafts','reportDrafts','manualExpenses','participants'];
    entry(band+' — bilan et paramètres',omit(p,details),omit(q,details));
    dates(band+' — rapport',p.reports,q.reports);
    dates(band+' — vente',p.salesRecords,q.salesRecords);
    dates(band+' — brouillon de rapport',p.reportDrafts,q.reportDrafts);
    dates(band+' — brouillon de vente',p.saleDrafts,q.saleDrafts);
    list(band+' — dépense',p.manualExpenses,q.manualExpenses);
    list(band+' — participant',p.participants,q.participants,(person,l,r)=>{
     entry(person+' — capital et association',omit(l,['capitalMovements']),omit(r,['capitalMovements']));
     list(person+' — mouvement',l.capitalMovements,r.capitalMovements,(movement,u,v)=>entry(movement+' : '+(u.label??v.label),u,v));
    });
   });
  });
 });
 list('Magasin',a.feedStores,b.feedStores);
 entry('Demandes et invitations',a.requests,b.requests);
 entry('Liaisons',a.moduleLinkRequests,b.moduleLinkRequests);
 entry('Préférences de l’appareil',a.devicePreferences,b.devicePreferences);
 entry('Autres préférences',a.extensionPrefs,b.extensionPrefs);
 const same=equal(a,b);
 if(!same&&!rows.length)rows.push({label:'Ordre ou structure des données sauvegardées',kind:'changed'});
 return {same,rows,summary:{local:rows.filter(x=>x.kind==='local').length,online:rows.filter(x=>x.kind==='online').length,changed:rows.filter(x=>x.kind==='changed').length}};
}
function archive(copy){
 if(!copy?.state||!copy?.meta?.uid||!Number.isSafeInteger(copy.meta.revision))throw Error('Copie Firebase indisponible.');
 const snapshot=comparable(copy.state);
 return {fileName:'FramManager-copie-Firebase-'+copy.meta.revision+'-'+Date.now()+'.json',
  content:JSON.stringify({format:'frammanager-firebase-conflict-v1',revision:copy.meta.revision,savedAt:copy.meta.savedAt,uid:copy.meta.uid,checksum:require('../portableBackup/model.cjs').checksum(JSON.stringify(snapshot)),data:snapshot})};
}
function readArchive(raw,uid){
 const portable=require('../portableBackup/model.cjs');
 if(typeof raw!=='string'||portable.byteLength(raw)>portable.LIMIT_BYTES)throw Error('Archive trop volumineuse ou inaccessible.');
 let e;try{e=JSON.parse(raw);}catch{throw Error('Archive Firebase illisible.');}
 if(e?.format!=='frammanager-firebase-conflict-v1'||e.uid!==uid||!Number.isSafeInteger(e.revision)||e.revision<1||
    !Number.isFinite(Date.parse(e.savedAt))||!e.data||typeof e.data!=='object'||typeof e.checksum!=='string'||portable.checksum(JSON.stringify(e.data))!==e.checksum)
  throw Error('Archive Firebase invalide ou associée à un autre compte.');
 const data=comparable(e.data);
 if(!equal(data,e.data))throw Error('Archive Firebase incompatible.');
 return {state:data,revision:e.revision,savedAt:e.savedAt};
}
function recoverArchive(current,raw,uid){
 if(!pristine(current))throw Error('Cet appareil contient déjà des données. Aucun remplacement.');
 // A historical file is NOT proof of a current online backup and must
 // never enable automatic synchronization or create a green receipt.
 return readArchive(raw,uid).state;
}
module.exports={compare,equal,comparable,archive,readArchive,recoverArchive};
