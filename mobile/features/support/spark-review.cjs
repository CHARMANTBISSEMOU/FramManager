'use strict';
const codes={
 'sync-verification-failed':'Sauvegarde distante non confirmée',
 'sync-conflict':'Conflit de synchronisation',
 'storage-write-failed':'Échec d’écriture locale'
};
const uidOk=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
const sf=stringValue=>({stringValue});
function settings(d){
 const v=Number(d?.fields?.intervalHours?.integerValue??168);
 if(!Number.isInteger(v)||v<1||v>168)throw Error('Fréquence non valide.');
 return v;
}
async function collect(call,hours,now=Date.now()){
 if(!Number.isInteger(hours)||hours<1||hours>168)throw Error('Fréquence non valide.');
 const start=now-hours*3600000,end=now,counts={},owners=[];
 let complete=true, scanned=0, events=0, enabled=0;
 const parse=rows=>rows.map(r=>r.document).filter(Boolean);
 const docs=parse(await call(':runQuery',{structuredQuery:{from:[{collectionId:'frammanagerSyncDiagnosticConsent'}],limit:100}}));
 if(docs.length===100)complete=false;
 const consenting=docs.filter(d=>d.fields?.enabled?.booleanValue===true);
 enabled=consenting.length;
 for(const d of consenting){
  const uid=d.name.split('/').at(-1);if(!uidOk(uid)){complete=false;continue;}
  if(scanned>=50||events>=3000){complete=false;break;}
  scanned++;
  const rows=parse(await call('/frammanagerSyncDiagnosticOwners/'+uid+':runQuery',{structuredQuery:{
   from:[{collectionId:'syncDiagnosticEvents'}],
   where:{compositeFilter:{op:'AND',filters:[
    {fieldFilter:{field:{fieldPath:'createdAt'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:new Date(start).toISOString()}}},
    {fieldFilter:{field:{fieldPath:'createdAt'},op:'LESS_THAN_OR_EQUAL',value:{timestampValue:new Date(end).toISOString()}}}
   ]}},orderBy:[{field:{fieldPath:'createdAt'},direction:'DESCENDING'}],limit:100
  }}));
  if(rows.length===100)complete=false;
  let n=0;
  for(const r of rows){
   const code=r.fields?.event?.stringValue,when=Date.parse(r.fields?.createdAt?.timestampValue);
   if(!Object.hasOwn(codes,code)||!Number.isFinite(when)||when<start||when>end){complete=false;continue;}
   if(events>=3000){complete=false;break;}
   counts[code]=(counts[code]??0)+1;n++;events++;
  }
  owners.push({label:'Compte '+uid.slice(-6),count:n});
 }
 return {start,end,enabled,scanned,events,complete,owners,groups:Object.entries(counts).map(([code,count])=>({code,label:codes[code],count})),status:events?'Signaux à examiner': 'Aucun signal reçu (couverture réelle non garantie)'};
}
const esc=x=>String(x).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
function html(r,analysis){
 return '<!doctype html><html lang="fr"><meta charset="utf-8"><style>body{font:15px Arial;padding:36px;color:#172b45}h1{color:#245f9d}table{width:100%;border-collapse:collapse}td,th{padding:12px;border-bottom:1px solid #ddd;text-align:left}</style><h1>FramManager | Revue technique</h1><p>Période : '+new Date(r.start).toISOString()+' – '+new Date(r.end).toISOString()+'</p><h2>'+esc(r.status)+'</h2><p>'+r.scanned+' comptes ayant accepté les diagnostics examinés ; '+r.events+' événements reçus.</p><p>'+ (r.complete?'Lecture des flux sélectionnés terminée.':'Lecture limitée : données supplémentaires possibles.')+'</p><table><tr><th>Événement</th><th>Nombre</th></tr>'+r.groups.map(g=>'<tr><td>'+esc(g.label)+'</td><td>'+g.count+'</td></tr>').join('')+'</table><h2>Analyse</h2><p>'+esc(analysis||'Analyse IA non exécutée.').replace(/\n/g,'<br>')+'</p><p>Ces observations ne prouvent pas l’absence d’incidents chez les utilisateurs hors ligne ou n’ayant pas consenti. Les causes sont des hypothèses à vérifier.</p></html>';
}
module.exports={codes,settings,collect,html};
