'use strict';
const {getResult,pdfSource}=require('./result.cjs');
const {journal}=require('../reports/model.cjs');
const number=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const f=n=>number.format(n), cash=n=>f(n)+' FCFA';
const percent=n=>f(n)+' %';
const signed=n=>(n>0?'+':'')+cash(n);
const toDate=s=>{
 if(!s)return '—';
 const d=new Date(s.slice(0,10)+'T00:00:00Z');
 return Number.isNaN(+d)?'—':new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(d);
};
const row=(label,value,em=false)=>({label,value,em});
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
function buildDocument(band,kind,personId,{orgName,farmName,issuedDate}){
 const source=pdfSource(band,kind,personId), r=getResult(band);
 const dates=[...Object.keys(band.reports??{}),...Object.keys(band.salesRecords??{}),...(band.manualExpenses??[]).map(x=>x.date)].sort();
 const asOf=band.archivedAt?.slice(0,10)??(dates.at(-1)&&dates.at(-1)>band.arrivalDate?dates.at(-1):band.arrivalDate);
 const areas=[];const notice=[];
 if(r.chargesSansPrix)notice.push(r.chargesSansPrix+' charge'+(r.chargesSansPrix===1?' reste':'s restent')+' à valoriser.');
 const title=kind==='band'?'Bilan de la '+band.name:kind==='part'?'Bilan du participant':'Récapitulatif des participants';
 if(kind==='band'){
   const charges=journal(band);
   const subtotal=cat=>charges.filter(x=>x.category===cat).reduce((sum,x)=>sum+(x.amount??0),0);
   const legacy=band.openingChargeCategories??{};
   const breakdown=[['Aliment',subtotal('feed')+(legacy.feed??0)],['Produits vétérinaires valorisés',subtotal('vet')+(legacy.vet??0)],['Chauffage',subtotal('heating')+(legacy.heating??0)],['Autres charges',subtotal('misc')+(legacy.misc??0)]];
   const residue=r.chargesConfirmees-breakdown.reduce((v,[,n])=>v+n,0);
   if(residue)breakdown.push(['Autres écritures et ajustements',residue]);
   areas.push({title:'Effectif et mouvements',rows:[row('Sujets reçus',f(r.sujetsRecus)),row('Vendus / consommés / morts',[r.vendus,r.consommes,r.morts].map(f).join(' / ')),row('Effectif restant',f(r.stock),true)]});
   areas.push({title:'Recettes et charges',rows:[row('Ventes nettes après remises',cash(r.recettes),true),...breakdown.map(([key,value])=>row(key,cash(value))),row('Total des charges confirmées',cash(r.chargesConfirmees),true)]});
   areas.push({title:(r.resultat<0?'Perte':'Bénéfice')+(r.provisoire?' provisoire':' final'),summary:cash(r.resultat),detail:'Recettes nettes moins charges confirmées.'});
 }else if(kind==='part'){
   const p=source.participants[0];
   areas.push({title:p.name,detail:f(p.sujets)+' sujets sur '+f(r.sujetsRecus)+' · Quote-part de '+percent(p.pourcentage),rows:[row('Part des ventes nettes',cash(p.recettes)),row('Part des charges confirmées',cash(p.charges)),row((p.resultat<0?'Perte':'Bénéfice')+(r.provisoire?' provisoire':''),cash(p.resultat),true)]});
   areas.push({title:'Capital et retraits',rows:[row('Capital initial',cash(p.capitalInitial)),row('Montant retiré',cash(p.retrait)),row('Solde restant',cash(p.soldeRestant),true)]});
   notice.unshift('Capital + résultat − retrait. Aucun report automatique.');
 }else{
   areas.push({title:'Parts calculées selon les sujets attribués',detail:'FCFA · Capital, retrait et solde séparés du résultat.'});
   for(const p of source.participants)areas.push({title:p.name,detail:f(p.sujets)+' sujets · '+percent(p.pourcentage),rows:[row('Capital initial',cash(p.capitalInitial)),row('Résultat individuel',signed(p.resultat)),row('Retrait',cash(p.retrait)),row('Solde restant',cash(p.soldeRestant),true)]});
   areas.push({title:r.resultat<0?'Perte répartie':'Bénéfice réparti',summary:cash(r.resultat),detail:'Solde restant total : '+cash(source.participants.reduce((sum,p)=>sum+p.soldeRestant,0))});
 }
 return {title,kicker:orgName+' / '+farmName,period:'Du '+toDate(band.arrivalDate)+' au '+toDate(asOf),label:kind==='band'?'Toute la bande':kind==='part'?'Un participant':'Tous les participants',
  status:source.mode,areas,notice,footer:'Établi le '+toDate(issuedDate),fileName:fileNameFor(band,kind,source.participants?.[0])};
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function documentHtml(d){
 const t=escape;
 const sections=d.areas.map(a=>'<section'+(a.summary?' class="summary"':'')+'><h2>'+t(a.title)+(a.summary?'<span>'+t(a.summary)+'</span>':'')+'</h2>'+
 (a.detail?'<p>'+t(a.detail)+'</p>':'')+(a.rows?'<table><tbody>'+a.rows.map(x=>'<tr'+(x.em?' class="em"':'')+'><th scope="row">'+t(x.label)+'</th><td>'+t(x.value)+'</td></tr>').join('')+'</tbody></table>':'')+'</section>').join('');
 return '<!doctype html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+t(d.title)+'</title><style>'+
 '@page{size:A4;margin:14mm}body{font:12pt/1.42 Arial,sans-serif;color:#111;background:#fff;margin:0}header{border-bottom:1px solid #c4c4c4;padding-bottom:4mm}h1{font-size:23pt;margin:1mm 0}h2{font-size:13pt;margin:0 0 1mm}p{margin:1mm 0 2mm}.kicker{font-size:9pt;text-transform:uppercase}.status{text-align:right;font-size:9pt;text-transform:uppercase}section{border-bottom:1px solid #d4d4d4;padding:3mm 0;break-inside:avoid}.summary{background:#efefef;padding:4mm;margin-top:4mm}.summary span{float:right;margin-left:3mm}table{border-collapse:collapse;width:100%}th{text-align:left;font-weight:normal}th,td{padding:1mm 0}td{text-align:right;white-space:nowrap}.em th,.em td{font-weight:bold}aside{margin-top:4mm}footer{margin-top:6mm;border-top:1px solid #ccc;padding-top:2mm;font-size:9pt}'+
 '</style></head><body><header><div class="kicker">'+t(d.kicker)+'</div><h1>'+t(d.title)+'</h1><p>'+t(d.period)+'</p><div class="status">'+t(d.status)+'</div></header>'+sections+
 (d.notice.length?'<aside>'+d.notice.map(x=>'<p>'+t(x)+'</p>').join('')+'</aside>':'')+'<footer>'+t(d.footer)+' · Les montants sont exprimés en francs CFA.</footer></body></html>';
}
module.exports={buildDocument,documentHtml,exportDocument};
