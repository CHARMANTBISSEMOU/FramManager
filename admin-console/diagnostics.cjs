'use strict';

// Les producteurs doivent mapper vers ces codes avant exposition au rapport.
const events=Object.freeze({
 'startup-failed':'Demarrage indisponible',
 'storage-read-failed':'Lecture du stockage indisponible',
 'storage-write-failed':'Ecriture du stockage indisponible',
 'sync-deferred':'Synchronisation reportee',
 'sync-conflict':'Conflit de synchronisation',
 'sync-verification-failed':'Preuve distante de synchronisation non confirmee',
 'auth-denied':'Acces refuse',
 'pdf-failed':'Export PDF indisponible',
 'update-failed':'Mise a jour indisponible',
 'push-delivery-unconfirmed':'Remise de notification non confirmee'
});
const surfaces=Object.freeze({mobile:'Mobile',admin:'Console',server:'Serveur'});
const releases=Object.freeze({stable:'Stable',preview:'Test',unknown:'Non renseigne'});
const required=['event','surface','release'];
function validate(rows){
 if(!Array.isArray(rows)||rows.length>10000)throw new TypeError('Lot de diagnostic invalide.');
 return Array.from(rows,row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw new TypeError('Evenement de diagnostic invalide.');
  const own=Object.getOwnPropertyDescriptors(row);
  if(Reflect.ownKeys(own).length!==required.length||!required.every(key=>Object.hasOwn(own,key)&&Object.hasOwn(own[key],'value')))
   throw new TypeError('Champs de diagnostic invalides.');
  const {event,surface,release}=Object.fromEntries(required.map(key=>[key,own[key].value]));
  if(typeof event!=='string'||typeof surface!=='string'||typeof release!=='string'||
      !Object.hasOwn(events,event)||!Object.hasOwn(surfaces,surface)||!Object.hasOwn(releases,release))
   throw new TypeError('Classification de diagnostic invalide.');
  return {event,surface,release};
 });
}
function summarize(rows){
 const groups=new Map();let total=0;
 for(const row of validate(rows)){
  total++;
  const key=[row.event,row.surface,row.release].join('/');
  const previous=groups.get(key);
  if(previous)previous.count++;
  else groups.set(key,{...row,count:1});
 }
 return {version:1,total,groups:[...groups.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,row])=>row)};
}
const exportJson=rows=>JSON.stringify(summarize(rows));
function pdfEscape(s){return s.replace(/[()\\]/g,'\\$&');}
function exportPdf(rows,checkedHypotheses=[],context=[]){
 const summary=summarize(rows);
 const lines=summary.groups.map(g=>events[g.event]+' | '+surfaces[g.surface]+' | '+releases[g.release]+' | '+g.count);
 if(checkedHypotheses.length){
  lines.push('', 'Hypotheses non verifiees :', ...checkedHypotheses.slice(0,8).map(x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^ -~]/g,"'")));
 }
 const pages=[];
 for(let i=0;i<lines.length||i===0;i+=34)pages.push(lines.slice(i,i+34));
 const ids=pages.map((_,i)=>4+i*2);
 const objects=['<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count '+pages.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(const [i,rows] of pages.entries()){
  const id=ids[i];
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(id+1)+' 0 R >>');
  const body=['Diagnostic FramManager - Synthese d incident','Total des signaux : '+summary.total,
   'Page '+(i+1)+' / '+pages.length,...context,'',
   ...(rows.length?rows:['Aucun signal.']),
   '', 'Signaux groupes uniquement. Ce document ne conclut pas a une cause.'];
  const content='BT /F1 11 Tf 15 TL 48 793 Td\n'+body.map(line=>'('+pdfEscape(line)+') Tj T*').join('\n')+'\nET\n';
  objects.push('<< /Length '+Buffer.byteLength(content)+' >>\nstream\n'+content+'endstream');
 }
 let out='%PDF-1.4\n';const offsets=[];
 for(const [i,o] of objects.entries()){
  offsets.push(Buffer.byteLength(out));
  out+=(i+1)+' 0 obj\n'+o+'\nendobj\n';
 }
 const xref=Buffer.byteLength(out);
 out+='xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n'+offsets.map(b=>String(b).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return Buffer.from(out,'ascii');
}
module.exports={summarize,exportJson,exportPdf};
