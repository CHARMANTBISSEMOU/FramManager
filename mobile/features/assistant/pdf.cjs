'use strict';
// Offline document: calculations are from the deterministic engine, not generated prose.
const brand=require('../sales/pdf-brand.cjs');
const fmt=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const massFmt=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const bagFmt=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:5});
const kg=x=>Number.isFinite(x)?massFmt.format(x)+' kg':'Inconnu';
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const n=x=>typeof x==='number'&&Number.isFinite(x)?fmt.format(x):'Non renseigné';
const money=x=>typeof x==='number'&&Number.isFinite(x)?n(x)+' FCFA':'Non renseigné';
const measure=(x,unit)=>typeof x==='number'&&Number.isFinite(x)?n(x)+' '+unit:'Non renseigné';
const status=q=>q?.error?'À corriger':q?.missing?.length?'Incomplet':'Calcul financier complet ; hypothèses techniques à confirmer';
const title=(x)=>'<h2>'+esc(x)+'</h2>';
const marginCell=x=>({text:money(x),tone:x==null?'':x<0?'negative':x>0?'positive':''});
function cell(x){
 const value=typeof x==='object'&&x!==null?x.text:x;
 const tone=x?.tone==='positive'?' positive':x?.tone==='negative'?' negative':'';
 return '<td class="'+(String(value).includes('FCFA')?'amount':'')+tone+'">'+esc(value)+'</td>';
}
function table(headers,rows){
 return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell).join('')+'</tr>').join('')+'</tbody></table>';
}
const details=lines=>(lines??[]).filter(x=>String(x??'').trim()).map(x=>'<p>'+esc(x)+'</p>').join('');
function metadata(state,file){
 const dossiers=require('./dossiers.cjs');
 if(!dossiers.canExport(state,file))throw Error('Export non autorisé.');
 const addr=dossiers.address(file);
 const o=require('../access/model.cjs').orgOf(state,addr.org),f=o?.farms.find(x=>x.id===addr.farm),b=f?.bands.find(x=>x.id===addr.band);
 const now=new Date();
 return {date:now.toLocaleDateString('fr-FR'),monthYear:String(now.getMonth()+1).padStart(2,'0')+'.'+String(now.getFullYear()).slice(-2),enterprise:o?.name,farm:f?.name,band:b?.name,author:state.localProfile?.id===state.session?state.localProfile.name:o?.members.find(x=>x.id===state.session)?.name};
}
function pairs(rows){
 const values=[];
 for(let i=0;i<rows.length;i+=2)values.push([...rows[i],...(rows[i+1]??["",""])]);
 return table(["Indicateur","Estimation","Indicateur","Estimation"],values);
}
function expenseTable(q,f){
 const costs=q.plan?.costs?.map(x=>[x.name,massFmt.format(x.quantity),money(x.price),money(x.total)])??[];
 if(!q.plan&&f.other!=null&&String(f.other).trim())costs.push(["Autres charges saisies","1",money(Number(f.other)),money(Number(f.other))]);
 if(f.project?.include){
 if(q.extra.heat!=null)costs.push(["Chauffage "+(f.project.unit||""),f.project.quantity,money(Number(f.project.price)),money(q.extra.heat)]);
 if(q.extra.health!=null)costs.push(["Budget sanitaire","1",money(q.extra.health),money(q.extra.health)]);
 }
 return costs.length?title("Charges hors aliment")+table(["Poste","Quantité","Prix unitaire","Montant imputé"],costs):"";
}
function scenario(s){
 const q=s.result??{},f=s.form??{},parts=[];
 parts.push('<div class="opening"><h2 class="scenario">Scénario '+esc(s.slot)+' · '+esc(s.label||'Sans titre')+'</h2><p class="badge">'+esc(status(q))+'</p>');
 if(q.error){parts.push('<p class="warning">'+esc(q.error)+'</p>');return parts.join('')+'</div>'+details(s.lines);}
 parts.push(title('1. Production et résultat prévisionnel'));
 parts.push(pairs([
 ['Période', [f.start,f.end].filter(Boolean).join(' → ')||'Non renseignée'],
 ['Poussins reçus',n(q.initial)],['Vendus prévus',n(q.sold)],
 ['Écart entrées / ventes (pas uniquement mortalité)',q.initial!=null&&q.sold!=null?n(q.initial-q.sold):'Non renseigné'],
 ['Durée',measure(q.days,'jours')],['Aliment consommé',measure(q.sacks==null?null:q.sacks*50,'kg')],['Équivalent sacs de 50 kg',n(q.sacks)],
 ['Poids vif vendu',measure(q.kg,'kg')],['Aliment / kg vif vendu',measure(q.ic,'kg/kg')],['Coût aliment / kg vif',money(q.perKg)],
 ['Aliment consommé',money(q.food)],['Autres charges (hors aliment)',money(q.cost==null||q.food==null?null:q.cost-q.food)],
 ['Total des charges',money(q.cost)],['Ventes attendues',money(q.revenue)],['Marge estimée',marginCell(q.margin)],['Rentabilité sur coût',measure(q.roi,'%')],['Marge sur ventes',measure(q.salesMargin,'%')],['Seuil de rentabilité',measure(q.floor,q.byKg?'FCFA/kg':'FCFA/tête')]
 ]));
 parts.push('</div>',expenseTable(q,f));
 if(q.plan?.detail||q.blend?.detail){
  const r=q.plan??q.blend;
  parts.push(title('2. Alimentation par âge'));
  const phases=(f.plan??f.blend)?.phases??[];
  parts.push(table(['Phase','Consommation','Équiv. 50 kg','Tarif par sac','Coût consommé'],r.detail.map((x,i)=>{
   const phase=phases[i];
   return [x.name,kg(x.kg),bagFmt.format(x.kg/50),money(phase?.amount?Number(phase.amount):null)+' / '+(phase?.pack??'—')+' kg',money(x.expense)];
  })));
  if(!r.purchases)parts.push(table(['Aliment fini','Stock initial','Sacs à acheter','Achat','Reste estimé'],r.detail.map(x=>[x.name,kg(x.openingKg),...(x.openingKg==null?['Non estimé','Non estimé','Inconnu']:[n(x.bags),money(x.paid),kg(x.left)])])));
  if(r.purchases){
   parts.push(title('Achats d’ingrédients'),table(['Ingrédient','Stock initial','Besoin','Manque estimé','Achat','Reste estimé'],r.purchases.map(x=>[x.name,kg(x.openingKg),kg(x.kg),kg(x.missingKg),kg(x.boughtKg),kg(x.leftKg)])),
    table(['Ingrédient','Unités à acheter','Prix par unité','Montant'],r.purchases.map(x=>[x.name,massFmt.format(x.units),money(x.amount)+' / '+kg(x.packKg),money(x.cost)])),
    table(['Phase','Ingrédient','Début après achats','Utilisé','Fin de phase'],r.purchases.flatMap(x=>x.movements.map(m=>[m.phase,x.name,kg(m.startKg),kg(m.usedKg),kg(m.endKg)]))),
    '<p class="subtle">Achat groupé supposé avant la première phase. Besoins cumulés des phases avant arrondi. Les stocks inconnus ne sont pas déduits. Aucun stock réservé.</p>');
  }
  const unknown=r.purchases?r.purchases.some(x=>x.kg>0&&x.openingKg==null):r.detail.some(x=>x.openingKg==null);
  const purchases=(r.purchases??r.detail).reduce((total,x)=>total+(r.purchases?x.cost:x.paid),0);
  if(unknown)parts.push('<p class="warning">Stock incomplet. Achat net non estimé. '+(q.plan?'Pour dimensionner le budget, les besoins sans stock renseigné sont financés en totalité.':'Renseignez le stock de chaque phase ou ingrédient, y compris les stocks nuls.')+'</p>');
  if(!unknown||q.plan)parts.push('<p><b>'+(unknown?'Budget alimentaire prudent':'Achats alimentaires estimés')+' • '+money(purchases)+'</b> · Coût consommé • '+money(q.food)+'</p>',
   '<p class="subtle">'+(q.plan?'Achats déjà inclus dans les décaissements.':'Vérifiez que les décaissements manuels couvrent ces achats une seule fois.')+'</p>');
 }
 else parts.push(title('2. Alimentation par âge'),'<p class="subtle">Consommation globale seulement : détail par âge non renseigné.</p>');
 if(q.lots?.rows?.length)parts.push(title('3. Prévision des ventes'),table(['Date / circuit','Sujets / poids','Prix','Recette','Échéance / reliquat'],q.lots.rows.map(x=>[x.date+' / '+(x.channel||'Vente'),n(x.heads)+' / '+n(x.weight)+' kg',money(x.price)+(x.byKg?'/kg':'/tête'),money(x.revenue),x.due+' / '+money(x.balance)])));
 else parts.push(title('3. Prévision des ventes'),table(['Mode de vente','Prix prévu','Recette totale'],[[q.byKg?'Au kg vif':'Par tête',f.price==null||f.price===''?'Non renseigné':money(Number(f.price)),money(q.revenue)]]));
 parts.push(title('4. Financement et trésorerie'));
 if(q.timeline){
  const t=q.timeline;
  parts.push(pairs([
   ['Capital disponible',money(Number(f.plan?.capital??f.capital))],['Décaissements prévus',money(q.plan?.out??(f.out==null||f.out===''?null:Number(f.out)+(f.project?.include?q.extra.total:0)))],
   ['Financement supplémentaire',money(t.need)],['Solde minimal le '+t.minimum.day,money(t.minimum.balance)],['Réserve cible',money(t.reserve)],['Financement pour préserver la réserve',money(t.withReserve)],['Reliquat à encaisser',money(t.remainder)]
  ]),table(['Date','Encaissements','Décaissements','Solde de fin de journée'],t.schedule.map(x=>[x.day,money(x.incoming),money(x.outgoing),money(x.balance)])),'<p class="subtle">Le calendrier de trésorerie suppose les échéances indiquées et ne prédit pas les retards réels.</p>');
 }else parts.push('<p class="warning">Trésorerie non calculable : renseignez les dates, les décaissements, les ventes et le capital.</p>');
 if(q.missing?.length)parts.push('<p class="warning">Données manquantes : '+esc(q.missing.join(' ; '))+'</p>');
 parts.push(title('5. Hypothèses, prix et éléments de calcul'),'<div class="assumptions">'+details(s.lines)+'</div>');
 return '<section class="scenario-page">'+parts.join('')+'</section>';
}
function document(titleText,lines,{meta={},scenarios}={}){
 const head='<header><div class="logo"></div><div><div class="brand">FramManager</div><div class="subtle">ASSISTANT AVICOLE · DOCUMENT DE TRAVAIL</div></div></header>';
 const scope=[meta.enterprise&&'Entreprise : '+meta.enterprise,meta.farm&&'Ferme : '+meta.farm,meta.band&&'Bande : '+meta.band,meta.author&&'Rapport généré sous la supervision de : '+meta.author,meta.date&&'Date de création : '+meta.date].filter(Boolean);
 const comparison=scenarios?.length?title('Synthèse comparative')+table(['Scénario','Ventes','Charges','Marge','Besoin hors réserve','Avec réserve'],scenarios.map(s=>[s.slot+' · '+(s.label||'Sans titre'),money(s.result?.revenue),money(s.result?.cost),marginCell(s.result?.margin),money(s.result?.timeline?.need),money(s.result?.timeline?.withReserve)]))+details(lines):details(lines);
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+
 '@page{size:A4;margin:13mm 13mm 15mm;@bottom-right{content:counter(page) " / " counter(pages);font-size:9px;color:#54697c}}*{box-sizing:border-box}body{font:12px/1.40 Arial,sans-serif;color:#17314a;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}header{display:flex;gap:13px;align-items:center;border-bottom:3px solid #24618a;padding-bottom:10px;margin-bottom:18px}.logo{width:48px;height:48px;flex:0 0 48px;background:url('+brand.logo+') center/contain no-repeat;border-radius:8px}.brand{font-size:23px;font-weight:700}.subtle{color:#54697c;font-size:10px}h1{font-size:25px;margin:8px 0 10px}h2{font-size:15px;color:#1d5075;margin:12px 0 5px;break-after:avoid;page-break-after:avoid}h2.scenario{background:#e5f1f9;padding:10px;border-left:4px solid #24618a;font-size:19px}.badge{font-weight:700;color:#365b70}p{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere;orphans:2;widows:2}table{width:100%;border-collapse:collapse;margin:5px 0 8px;table-layout:auto}thead{display:table-header-group}th{text-align:left;background:#204e70;color:#fff}th,td{padding:3px 6px;border:1px solid #d7e2eb;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f0f5f9}tr{break-inside:avoid;page-break-inside:avoid}.warning{color:#8c4815;border-left:3px solid #bb7334;padding:6px;background:#fff3e3}.scenario-page{margin-top:16px}.assumptions{column-count:2;column-gap:18px;font-size:11px}.assumptions p{break-inside:avoid;margin:0 0 3px}.opening{break-inside:avoid;page-break-inside:avoid}.amount{text-align:right;font-variant-numeric:tabular-nums}.positive{font-weight:700;color:#16653e}.negative{font-weight:700;color:#a5272c}.scope{background:#f1f6fb;padding:9px;margin:0 0 12px}.footer{margin-top:18px;border-top:1px solid #d7e2eb;padding-top:8px;color:#54697c;font-size:10px}</style></head><body>'+head+'<h1>'+esc(titleText)+'</h1>'+(scope.length?'<div class="scope">'+details(scope)+'</div>':'')+
 '<p class="warning">'+(scenarios?.length?'Simulation prévisionnelle en FCFA. Les résultats ne sont pas garantis. Vérifiez prix, quantités, débouchés et conditions sanitaires avant de décider.':'Document à vérifier par son responsable. Les observations et estimations ne constituent pas une prescription.')+'</p>'+
 comparison+(scenarios??[]).map(scenario).join('')+'<div class="footer">FramManager · Document local, à vérifier avant utilisation ou partage.</div></body></html>';
}
function safePart(value, fallback, maxBytes){
 const clean=String(value??'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'');
 let result='',bytes=0;
 for(const c of clean){const n=c.codePointAt(0),size=n<=127?1:n<=2047?2:n<=65535?3:4;if(bytes+size>maxBytes)break;result+=c;bytes+=size;}
 return result.replace(/[. ]+$/g,'')||fallback;
}
function fileName(title,meta={}){
 const scope=safePart(meta.band||meta.farm,'FramManager',90),type=safePart(title,'Document',90);
 const month=/^(0[1-9]|1[0-2])\.\d{2}$/.test(meta.monthYear??'')?' - '+meta.monthYear:'';
 return scope+' - '+type+month+'.pdf';
}
async function shareDocument({title,lines,scenarios,meta,allowed,canShare,print,copyNamed,share}){
 const guard=()=>{if(!allowed())throw Error('Export non autorisé.');};
 guard();if(!await canShare())throw Error('Partage indisponible.');guard();
 const result=await print({html:document(title,lines,{meta,scenarios}),width:595,height:842});
 guard();const uri=await copyNamed(result.uri,fileName(title,meta));guard();
 await share(uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:title});
}
module.exports={document,metadata,scenario,fileName,shareDocument};
