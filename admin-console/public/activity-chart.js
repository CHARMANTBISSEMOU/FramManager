'use strict';
(function(global){
 const specs=Object.freeze([
  ['7 jours','Comptes actifs sur 7 jours'],
  ['30 jours','Comptes actifs sur 30 jours'],
  ['365 jours','Comptes actifs sur 365 jours'],
 ]);
 function activityValues(rows){
  const lookup=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
   if(!row||!specs.some(s=>s[1]===row.label))continue;
   const value=Number.isSafeInteger(row.value)&&row.value>=0?row.value:null;
   lookup.set(row.label,lookup.has(row.label)?null:value);
  }
  return specs.map(([label,source])=>({label,value:lookup.get(source)??null}));
 }
 function renderActivityChart(doc,rows){
  const points=activityValues(rows),max=Math.max(1,...points.map(p=>p.value??0));
  const element=(tag,value,klass)=>{const n=doc.createElement(tag);if(value!=null)n.textContent=value;if(klass)n.className=klass;return n;};
  const figure=element('figure',null,'activity-chart');
  figure.append(element('figcaption','Comptes actifs par période glissante','activity-chart__title'));
  figure.append(element('p','Comptes distincts ayant eu une activité vérifiée. Ces chiffres ne mesurent pas la présence en ligne.','activity-chart__note'));
  const list=element('ul',null,'activity-chart__list');
  figure.append(list);
  const format=new Intl.NumberFormat('fr-FR');
  for(const p of points){
   const item=element('li',null,'activity-chart__row');
   item.append(element('span',p.label,'activity-chart__period'));
   const meter=element('progress',null,'activity-chart__meter');
   meter.setAttribute('aria-hidden','true');
   if(p.value!==null){meter.max=max;meter.value=p.value;}else{meter.hidden=true;}
   item.append(meter,element('span',p.value===null?'Période non disponible':format.format(p.value),'activity-chart__count'));
   list.append(item);
  }
  return figure;
 }
 const api={activityValues,renderActivityChart};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else global.FramActivityChart=Object.freeze(api);
})(typeof globalThis==='object'?globalThis:this);
