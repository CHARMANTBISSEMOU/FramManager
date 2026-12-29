'use strict';
const {getResult,pdfSource}=require('./result.cjs');
const {journal}=require('../reports/model.cjs'),brand=require('./pdf-brand.cjs');
const number=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const f=n=>number.format(n), cash=n=>f(n)+' FCFA';
const percent=n=>f(n)+' %';
const signed=n=>(n>0?'+':'')+cash(n);
const toDate=s=>{
 if(!s)return '—';
 const d=new Date(s.slice(0,10)+'T00:00:00Z');
 return Number.isNaN(+d)?'—':new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(d);
};
const tone=n=>n>0?'gain':n<0?'loss':'neutral';
const row=(label,value,em=false,valueTone)=>({label,value,em,tone:valueTone});
const exportName=raw=>String(raw??'').trim().replace(/\s+/g,' ').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,90);
const sourceText='D’après les rapports, ventes et dépenses enregistrés pour cette bande dans FramManager.';

function safeFilePart(raw,fallback,maxBytes){
 const clean=String(raw??'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g,' ')
  .replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'');
 let part='',bytes=0;
 for(const c of clean){
  const n=c.codePointAt(0),size=n<=0x7f?1:n<=0x7ff?2:n<=0xffff?3:4;
  if(bytes+size>maxBytes)break;
  part+=c;bytes+=size;
 }
 return part.replace(/[. ]+$/g,'')||fallback;
}
function fileNameFor(band,kind,person){
 const name=safeFilePart(band.name,'Bande',95);
 const motif=kind==='band'?'Bilan de la bande':kind==='part'?'Bilan participant - '+safeFilePart(person?.name,'Participant',75):'Bilan des participants';
 const date=/^(\d{4})-(0[1-9]|1[0-2])-\d{2}$/.exec(band.arrivalDate??'');
 const month=date?' - '+date[2]+'.'+date[1].slice(2):'';
 return name+' - '+motif+month+'.pdf';
}
async function exportDocument(doc,action,{print,shareNamed,canShare,pickFolder,createFile,writeBase64}){
 if(!doc.exportedBy)throw new Error('Indiquez le nom de la personne qui exporte le bilan.');
 const options={html:documentHtml(doc),width:595,height:842};
 if(action==='save'&&pickFolder){
  const folder=await pickFolder();
  if(!folder.granted)return 'cancelled';
  const file=await print({...options,base64:true});
  const target=await createFile(folder.directoryUri,doc.fileName.slice(0,-4),'application/pdf');
  await writeBase64(target,file.base64);
  return 'saved';
 }
 if(!await canShare())throw new Error('Partage indisponible sur cet appareil.');
 const file=await print(options);
 await shareNamed(file.uri,doc.fileName);
 return 'shared';
}
function buildDocument(band,kind,personId,{orgName,farmName,issuedDate,exportedBy}){
 const source=pdfSource(band,kind,personId), r=getResult(band);
 const dates=[...Object.keys(band.reports??{}),...Object.keys(band.salesRecords??{}),...(band.manualExpenses??[]).map(x=>x.date)].sort();
 const asOf=band.archivedAt?.slice(0,10)??(dates.at(-1)&&dates.at(-1)>band.arrivalDate?dates.at(-1):band.arrivalDate);
 const areas=[];const notice=[];let ledger=[];
 if(r.stock<0)notice.push('Écart de stock : '+f(-r.stock)+' sujet(s) à vérifier. Les déclarations sont conservées ; bilan provisoire.');
 if(r.chargesSansPrix)notice.push(r.chargesSansPrix+' charge'+(r.chargesSansPrix===1?' reste':'s restent')+' à valoriser.');
 const title=kind==='band'?'Bilan de la bande':kind==='part'?'Bilan du participant':'Récapitulatif des participants';
 if(kind==='band'){
   const charges=journal(band);
   ledger=charges.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(x=>({
    date:toDate(x.date),label:x.label,amount:x.amount==null?'À valoriser':cash(x.amount),
   }));
   const subtotal=cat=>charges.filter(x=>x.category===cat).reduce((sum,x)=>sum+(x.amount??0),0);
   const legacy=band.openingChargeCategories??{};
   const breakdown=[['Aliment',subtotal('feed')+(legacy.feed??0)],['Produits vétérinaires valorisés',subtotal('vet')+(legacy.vet??0)],['Chauffage',subtotal('heating')+(legacy.heating??0)],['Autres charges',subtotal('misc')+(legacy.misc??0)]];
   const residue=r.chargesConfirmees-breakdown.reduce((v,[,n])=>v+n,0);
   if(residue)breakdown.push(['Autres écritures et ajustements',residue]);
   areas.push({title:'Effectif et mouvements',rows:[row('Sujets reçus',f(r.sujetsRecus)),row('Vendus / consommés / morts',[r.vendus,r.consommes,r.morts].map(f).join(' / ')),row('Effectif restant',f(r.stock),true)]});
   areas.push({title:'Recettes et charges',rows:[row('Ventes nettes après remises',cash(r.recettes),true),...breakdown.map(([key,value])=>row(key,cash(value))),row('Total des charges confirmées',cash(r.chargesConfirmees),true)]});
   areas.push({title:(r.resultat<0?'Perte':'Bénéfice')+(r.provisoire?' provisoire':' final'),summary:cash(r.resultat),tone:tone(r.resultat),detail:'Recettes nettes moins charges confirmées.'});
 }else if(kind==='part'){
   const p=source.participants[0];
   areas.push({title:p.name,detail:f(p.sujets)+' sujets sur '+f(r.sujetsRecus)+' · Quote-part de '+percent(p.pourcentage),rows:[row('Part des ventes nettes',cash(p.recettes)),row('Part des charges confirmées',cash(p.charges)),row((p.resultat<0?'Perte':'Bénéfice')+(r.provisoire?' provisoire':''),cash(p.resultat),true,tone(p.resultat))]});
   areas.push({title:'Capital et retraits',rows:[row('Capital initial',cash(p.capitalInitial)),...(p.apports!==undefined?[row('Apports complémentaires',cash(p.apports))]:[]),row('Montant retiré',cash(p.retrait)),row('Solde restant',cash(p.soldeRestant),true),...(p.capitalMovements??[]).map(m=>row(m.date+' · '+m.label,signed(m.direction==='in'?m.amount:-m.amount)))]});
   notice.unshift('Capital + résultat − retrait. Aucun report automatique.');
 }else{
   areas.push({title:'Parts calculées selon les sujets attribués',detail:'FCFA · Capital, retrait et solde séparés du résultat.'});
   for(const p of source.participants)areas.push({title:p.name,detail:f(p.sujets)+' sujets · '+percent(p.pourcentage),rows:[row('Capital initial',cash(p.capitalInitial)),...(p.apports!==undefined?[row('Apports complémentaires',cash(p.apports))]:[]),row('Résultat individuel',signed(p.resultat),true,tone(p.resultat)),row('Retrait',cash(p.retrait)),row('Solde restant',cash(p.soldeRestant),true),...(p.capitalMovements??[]).map(m=>row(m.date+' · '+m.label,signed(m.direction==='in'?m.amount:-m.amount)))]});
   areas.push({title:r.resultat<0?'Perte répartie':'Bénéfice réparti',summary:cash(r.resultat),tone:tone(r.resultat),detail:'Solde restant total : '+cash(source.participants.reduce((sum,p)=>sum+p.soldeRestant,0))});
 }
 return {title,brand,bandName:band.name,exportedBy:exportName(exportedBy),sourceText,ledger,kicker:orgName+' / '+farmName,period:'Du '+toDate(band.arrivalDate)+' au '+toDate(asOf),label:kind==='band'?'Toute la bande':kind==='part'?'Un participant':'Tous les participants',
  status:source.mode,areas,notice,footer:'Établi le '+toDate(issuedDate),fileName:fileNameFor(band,kind,source.participants?.[0])};
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function documentHtml(d){
 const t=escape;
 const sections=d.areas.map(a=>'<section'+(a.summary?' class="summary"':'')+'><h2>'+t(a.title)+
 (a.summary?'<span class="'+t(a.tone)+'">'+t(a.summary)+'</span>':'')+'</h2>'+
 (a.detail?'<p>'+t(a.detail)+'</p>':'')+(a.rows?'<table><tbody>'+a.rows.map(x=>'<tr'+(x.em?' class="em"':'')+'><th scope="row">'+t(x.label)+'</th><td class="'+t(x.tone)+'">'+t(x.value)+'</td></tr>').join('')+'</tbody></table>':'')+'</section>').join('');
 const ledger=d.ledger.length?'<section class="ledger"><h2>Détail des dépenses enregistrées</h2><p>Les montants de départ et ajustements figurent dans le récapitulatif.</p><table><thead><tr><th>Date</th><th>Dépense</th><th class="amount">Coût</th></tr></thead><tbody>'+d.ledger.map(x=>'<tr><td>'+t(x.date)+'</td><td>'+t(x.label)+'</td><td class="amount">'+t(x.amount)+'</td></tr>').join('')+'</tbody></table></section>':'';
 return '<!doctype html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+t(d.bandName)+' | '+t(d.title)+'</title><style>'+
 '@page{size:A4;margin:15mm}*{box-sizing:border-box}body{font:10.5pt/1.35 Arial,sans-serif;color:#172432;background:#fff;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}header{border-bottom:2px solid #203852;padding-bottom:4mm}'+
 '.brand{display:flex;align-items:center;gap:3mm;font-size:12pt;font-weight:800;color:#203852;margin-bottom:4mm}.brand img{width:12mm;height:12mm;border-radius:2mm}h1{font-size:25pt;line-height:1.1;margin:0 0 2mm;font-family:Georgia,serif;overflow-wrap:anywhere}.type,.kicker{font-size:9pt;font-weight:bold;letter-spacing:.4px;color:#3e5269}.type{margin:0 0 1mm;text-transform:uppercase}.status{margin-top:2mm;font-size:9pt;font-weight:bold;color:#3e5269}'+
 'h2{font-size:12pt;margin:0 0 1mm;break-after:avoid}p{margin:0 0 1mm}section{border-bottom:1px solid #d9e1e8;padding:2.7mm 0;break-inside:avoid}.summary{background:#edf2f6;padding:3mm 4mm;margin-top:3mm;border-radius:2mm}.summary h2{display:flex;align-items:baseline;justify-content:space-between;gap:6mm}.summary span{font-size:15pt;font-weight:bold;white-space:nowrap}.gain{color:#146339}.loss{color:#a12029}.neutral{color:#233445}'+
 'table{border-collapse:collapse;width:100%}th{text-align:left;font-weight:normal}th,td{padding:.65mm 0}td{text-align:right;white-space:nowrap}.em th,.em td{font-weight:bold}.ledger{break-inside:auto}.ledger thead{display:table-header-group}.ledger th,.ledger td{padding:1mm 0;border-bottom:1px solid #e7ebef;text-align:left}.ledger th{font-weight:bold}.ledger td:nth-child(2){white-space:normal;overflow-wrap:anywhere;padding-left:3mm}.ledger tr{break-inside:avoid}.ledger .amount{text-align:right;white-space:nowrap}aside{margin-top:3mm}footer{margin-top:4mm;border-top:1px solid #c7d1da;padding-top:2.5mm;font-size:9pt;break-inside:avoid;overflow-wrap:anywhere}'+
 '</style></head><body><header><div class="brand"><img alt="" src="'+t(d.brand.logo)+'">'+t(d.brand.name)+'</div><p class="type">'+t(d.title)+'</p><h1>'+t(d.bandName)+'</h1><p class="kicker">'+t(d.kicker)+'</p><p>'+t(d.period)+'</p><p class="status">'+t(d.status)+'</p></header>'+sections+ledger+
 (d.notice.length?'<aside>'+d.notice.map(x=>'<p>'+t(x)+'</p>').join('')+'</aside>':'')+
 '<footer><p><strong>Généré par :</strong> '+t(d.exportedBy||'Non renseigné')+'</p><p><strong>Responsable de la vérification :</strong> '+t(d.exportedBy||'Non renseigné')+'</p><p>'+t(d.sourceText)+'</p><p>'+t(d.footer)+' · Montants en francs CFA.</p></footer></body></html>';
}
module.exports={buildDocument,documentHtml,exportDocument};
