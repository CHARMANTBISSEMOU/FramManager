'use strict';
const brand=require('../sales/pdf-brand.cjs');
const fmt=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const n=x=>fmt.format(x);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const units=(v,u)=>n(v)+' '+u;
const estimate=x=>x===null?'Prix à compléter':n(x)+' FCFA';
const exhaustion=x=>x===null?'Non prévu':'Jour '+n(x);
function html(d){
 const e=esc;
 const rows=d.rows.map(r=>[r.name,units(r.available,r.unit),units(r.expected,r.unit),units(r.missing,r.unit),r.packs??'—',estimate(r.cost),exhaustion(r.depletion)].map(x=>'<td>'+e(x)+'</td>').join('')).map(x=>'<tr>'+x+'</tr>').join('');
 const partial=d.rows.some(x=>x.cost===null);
 const cost=d.rows.reduce((n,x)=>n+(x.cost??0),0);
 return '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Prévision de stock</title><style>@page{size:A4;margin:15mm}body{font:10pt Arial;color:#172432}header{border-bottom:2px solid #203852}header img{width:12mm;vertical-align:middle;margin-right:3mm}h1{font:24pt Georgia;margin:3mm 0}table{border-collapse:collapse;width:100%}thead{display:table-header-group}th,td{text-align:left;padding:2mm 1mm;border-bottom:1px solid #d9e1e8}tr,footer{break-inside:avoid}footer{margin-top:8mm;border-top:1px solid #c7d1da}</style><header><strong><img alt="" src="'+brand.logo+'">FramManager</strong><h1>Prévision de stock · Pharmacie</h1><p>'+e(d.org)+' · '+e(d.farm)+' · '+e(d.today)+'</p></header><p>'+e(d.type)+' · '+n(d.subjects)+' sujets · '+n(d.horizon)+' jours observés</p><p>Bandes de référence : '+d.bands.map(b=>e(b.name)+' ('+n(b.subjects)+' sujets)').join(', ')+'</p><table><thead><tr><th>Article</th><th>Disponible</th><th>Prévu</th><th>Manque</th><th>Colis</th><th>Coût estimé</th><th>Épuisement</th></tr></thead><tbody>'+rows+'</tbody></table><p><strong>'+(partial?'Sous-total des prix connus : ':'Total estimé : ')+estimate(cost)+'</strong></p><p>Quantités estimées à partir de la consommation enregistrée, pondérée par l’effectif. Épuisement selon le cumul à chaque âge ; pas de recommandation de traitement.</p><p>Lignes historiques exclues (article ou unité non comparable) : '+n(d.omitted)+'.</p><footer><p><strong>Généré par :</strong> '+e(d.author)+'</p><p><strong>Responsable de la vérification / signature :</strong> __________________</p><p>Prévision de stock uniquement · '+e(d.today)+'</p></footer></html>';
}
module.exports={n,units,estimate,exhaustion,html};
