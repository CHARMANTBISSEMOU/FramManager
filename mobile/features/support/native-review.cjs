'use strict';
const eventNames={
 'startup-failed':'Démarrage indisponible','storage-read-failed':'Lecture du stockage indisponible',
 'storage-write-failed':'Écriture du stockage indisponible','sync-deferred':'Synchronisation reportée',
 'sync-conflict':'Conflit de synchronisation','sync-verification-failed':'Preuve de synchronisation non confirmée',
 'auth-denied':'Accès refusé','pdf-failed':'Export PDF indisponible','update-failed':'Mise à jour indisponible',
 'push-delivery-unconfirmed':'Remise de notification non confirmée'
};
const surfaces={mobile:'Mobile',admin:'Console',server:'Serveur'},releases={stable:'Stable',preview:'Test',unknown:'Non renseigné'};
const bounded=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
function decode(v){
 if(v?.integerValue!=null)return Number(v.integerValue);
 if(v?.booleanValue!=null)return v.booleanValue;
 if(v?.stringValue!=null)return v.stringValue;
 if(v?.mapValue)return decodeDoc(v.mapValue.fields);
 if(v?.arrayValue)return (v.arrayValue.values??[]).map(decode);
 return null;
}
function decodeDoc(fields){return Object.fromEntries(Object.entries(fields??{}).map(([k,v])=>[k,decode(v)]));}
function interval(value){if(!bounded(value,1,168))throw Error('Choisissez de 1 à 168 heures.');return value;}
function projection(doc){
 if(!doc)return null;
 const d=decodeDoc(doc.fields);
 if(d.version!==1||!bounded(d.start,0,8640000000000000)||!bounded(d.end,d.start+1,8640000000000000)||
  !bounded(d.expectedHours,1,168)||d.end-d.start!==d.expectedHours*3600000||!bounded(d.coveredHours,0,d.expectedHours)||
  typeof d.complete!=='boolean'||!bounded(d.total,0,10000)||!Array.isArray(d.groups)||d.groups.length>100)throw Error('Rapport indisponible.');
 const groups=d.groups.map(g=>{
  if(!Object.hasOwn(eventNames,g.event)||!Object.hasOwn(surfaces,g.surface)||!Object.hasOwn(releases,g.release)||!bounded(g.count,1,10000))throw Error('Rapport indisponible.');
  return {event:eventNames[g.event],surface:surfaces[g.surface],release:releases[g.release],count:g.count};
 });
 if(groups.reduce((n,g)=>n+g.count,0)!==d.total||d.complete&&d.coveredHours!==d.expectedHours)throw Error('Rapport incohérent.');
 const status=!d.complete?'Couverture incomplète — impossible de conclure':d.total?'Signaux à vérifier':'Aucun signal reçu dans la période (pannes non transmises inconnues)';
 return {start:d.start,end:d.end,expectedHours:d.expectedHours,coveredHours:d.coveredHours,complete:d.complete,total:d.total,status,groups};
}
const escape=s=>String(s).replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[x]));
function html(d){
 const line=x=>new Date(x).toISOString();
 return '<!doctype html><html lang="fr"><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;padding:36px}table{border-collapse:collapse;width:100%}td,th{padding:8px;text-align:left;border-bottom:1px solid #ccc}</style><h1>FramManager — Revue des incidents</h1><p>Période UTC : '+line(d.start)+' au '+line(d.end)+'</p><p>'+escape(d.status)+' · '+d.coveredHours+'/'+d.expectedHours+' heures certifiées</p><p>Signaux relevés : '+d.total+'</p><table><thead><tr><th>Signal</th><th>Source</th><th>Version</th><th>Nombre</th></tr></thead><tbody>'+d.groups.map(g=>'<tr><td>'+escape(g.event)+'</td><td>'+escape(g.surface)+'</td><td>'+escape(g.release)+'</td><td>'+g.count+'</td></tr>').join('')+'</tbody></table><p>Analyse IA non exécutée. Les signaux ne prouvent pas la cause. Les pannes non transmises ne sont pas observées.</p></html>';
}
module.exports={decodeDoc,interval,projection,html};
