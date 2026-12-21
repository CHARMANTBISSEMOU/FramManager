'use strict';
const access=require('../access/model.cjs'), reports=require('../reports/model.cjs'), feed=require('../feed/model.cjs');
const need=(ok,m)=>{if(!ok)throw new Error(m);};
const round=(x)=>Math.round(x*1e6)/1e6;
const positive=(x,max)=>{need(/^\d+$/.test(String(x))&&Number(x)>0&&Number(x)<=max,'Saisissez un entier positif.');return Number(x);};
function histories(state,orgId,farmId){
 return state.organisations.filter(o=>!orgId||o.id===orgId).flatMap(o=>o.farms.filter(f=>!farmId||f.id===farmId).flatMap(f=>f.bands.filter(b=>b.archived&&b.received>0&&access.canBand(o,state.session,f,b)&&access.can(o,state.session,'band.reports')).map(b=>({id:JSON.stringify([o.id,f.id,b.id]),label:o.name+' · '+f.name+' · '+b.name,band:b}))));
}
function profile(bands,head){
 head=positive(head,1e7);
 need(bands.length===3||bands.length===4,'Sélectionnez trois ou quatre bandes terminées comparables.');
 need(new Set(bands.map(b=>b.id)).size===bands.length,'Sélectionnez des bandes distinctes.');
 const raw=bands.map(b=>{
  need(b.band.archived&&Number.isSafeInteger(b.band.received)&&b.band.received>0,'Une bande historique est invalide.');
  const series=new Map();
  for(const [date,row] of Object.entries(b.band.reports??{})){
   const age=reports.bandDay(b.band,date);
   if(age>=1&&row.sacks!=null&&Number.isFinite(row.sacks)&&row.sacks>=0)series.set(age,row.sacks/b.band.received);
  }
  let end=0;while(series.has(end+1))end++;
  return {series,end};
 });
 const days=Math.min(...raw.map(x=>x.end));
 need(days>0,'Il faut des consommations renseignées depuis le jour 1 dans chaque bande.');
 return {head,days,discarded:raw.map(x=>x.end-days),rows:Array.from({length:days},(_,i)=>{
  const age=i+1,perSubject=raw.reduce((n,x)=>n+x.series.get(age),0)/raw.length;
  return {age,perSubject,bags:perSubject*head};
 })};
}
function estimate(store,formula,rows,when,stockAt=()=>null){
 const {lastValuation,recipeStockItem}=require('../storeOps/model.cjs');
 need(formula?.recipe?.ingredients?.length,'Choisissez une formule avec ingrédients.');
 reports.stamp(when);
 const recipe=formula.recipe;
 const latest=feed.at((store.tariffs??[]).filter(t=>t.formulaId===formula.id),when);
 const priceBy=new Map((latest?.inputs??[]).map(i=>[i.id,i]));
 const qty=new Map(),ret=[];
 for(const {age,bags} of rows){
  need(Number.isFinite(bags)&&bags>=0,'Consommation invalide.');
  const stage=recipe.stages.find(s=>s.from<=age&&(s.to==null||s.to>=age));
  if(bags===0){
   ret.push({age,bags,stage:stage?.name??'Aucune consommation'});
   continue;
  }
  need(stage,'Aucun stade ne couvre le jour '+age+'.');
  const mass=recipe.ingredients.reduce((n,i)=>n+(stage.quantities[i.id]??0),0);
  need(mass>0,'Recette sans quantité au jour '+age+'.');
  ret.push({age,bags,stage:stage.name});
  for(const i of recipe.ingredients){
   const each=(stage.quantities[i.id]??0)*50/mass;if(!each)continue;
   const x=qty.get(i.id)??{kg:0,each:0};
   x.kg+=each*bags;x.each=each;qty.set(i.id,x);
  }
 }
 const ingredients=recipe.ingredients.filter(i=>qty.has(i.id)).map(i=>{
  const {kg,each}=qty.get(i.id);
  const normalize=x=>String(x??'').trim().replace(/\s+/g,' ').normalize('NFC').toLocaleLowerCase('fr');
  const canonical=recipeStockItem(store,i);
  const canonicalStock=canonical?stockAt(store,canonical.id,when):null;
  const legacy=(store.ingredients??[]).filter(x=>normalize(x.name)===normalize(i.name)&&
   (x.unit==='kg'||x.unit==='sac'&&x.packKg===i.packKg));
  const item=canonicalStock!=null?canonical:legacy.length===1?legacy[0]:canonical;
  const stock=item?.id===canonical?.id?canonicalStock:item?stockAt(store,item.id,when):null;
  const factor=item?.unit==='kg'?1:item?.unit==='sac'?item.packKg:null;
  const available=Number.isFinite(stock)&&stock>=0&&Number.isFinite(factor)&&factor>0?round(stock*factor):null;
  const valuation=item?lastValuation(store,item.id,when):null;
  const tariff=priceBy.get(i.id);
  const fallback=tariff&&tariff.packKg===i.packKg&&Number.isSafeInteger(tariff.amount)&&tariff.amount>=0?tariff.amount/i.packKg:null;
  const perKg=valuation&&valuation.unit===item.unit&&factor>0&&Number.isFinite(valuation.unitPrice)?valuation.unitPrice/factor:fallback;
  const cost=perKg===null?null:kg*perKg;
  return {id:i.id,name:i.name,needKg:round(kg),stockKg:available,shortKg:available===null?null:round(Math.max(0,kg-available)),cost,complete:available===null?null:Math.floor(available/each+1e-9)};
 });
 return {rows:ret,ingredients,totalBags:rows.reduce((n,x)=>n+x.bags,0),
  complete:rows.length===1&&ingredients.length>0&&ingredients.every(x=>x.complete!==null)?Math.min(...ingredients.map(x=>x.complete)):null,
  cost:ingredients.every(x=>x.cost!==null)?Math.round(ingredients.reduce((n,x)=>n+x.cost,0)):null,
  partialCost:Math.round(ingredients.reduce((n,x)=>n+(x.cost??0),0))};
}
const batch=(store,formula,age,bags,when,stockAt)=>estimate(store,formula,[{age:positive(age,3660),bags:positive(bags,1e7)}],when,stockAt);
const esc=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n)=>n==null?'Non renseigné':new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(n);
function pdf(data,{store,formula,when,selected=[],mode,head}){
 const tr=(row)=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>';
 return '<!doctype html><html lang="fr"><meta charset="utf-8"><style>body{font:13px Arial;color:#111}table{border-collapse:collapse;width:100%}td{border:1px solid #555;padding:6px}tr{break-inside:avoid}thead{display:table-header-group}</style><h1>Prévision alimentaire</h1><p>'+[store,formula,when,mode,head?'Effectif : '+head:null].filter(Boolean).map(esc).join(' · ')+'</p><p>Sacs de 50 kg : '+esc(fmt(data.totalBags))+' · Coût estimé : '+esc(fmt(data.cost))+' FCFA'+(data.complete===null?'':' · Sacs complets réalisables : '+esc(fmt(data.complete)))+'</p><p>Estimation uniquement. Aucun mouvement de stock ni enregistrement de charges.</p>'+
 (selected.length?'<h2>Bandes de référence</h2><ul>'+selected.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':'')+
 '<h2>Besoin par ingrédient</h2><table><thead>'+tr(['Ingrédient','Besoin (kg)','Stock (kg)','Manque (kg)','Coût (FCFA)'])+'</thead><tbody>'+data.ingredients.map(x=>tr([x.name,fmt(x.needKg),fmt(x.stockKg),fmt(x.shortKg),fmt(x.cost)])).join('')+'</tbody></table><h2>Détail par âge</h2><table><thead>'+tr(['Jour','Stade','Sacs de 50 kg'])+'</thead><tbody>'+data.rows.map(x=>tr([x.age,x.stage,fmt(x.bags)])).join('')+'</tbody></table></html>';
}
module.exports={histories,profile,estimate,batch,pdf,fmt};
