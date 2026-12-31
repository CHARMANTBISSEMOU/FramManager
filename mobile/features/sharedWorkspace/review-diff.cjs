'use strict';
const present=v=>v!==undefined&&v!==null&&v!=='';
const value=v=>!present(v)?'Non renseigné':v===true?'Oui':v===false?'Non':String(v);
const fmt=v=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(Number(v));
const money=v=>fmt(v)+' FCFA';
const productText=p=>[p.name||'Produit à identifier',present(p.quantity)?fmt(p.quantity)+' '+(p.unit||''):null,p.photoId?'Photo jointe':null].filter(Boolean).join(' · ');
function saleText(p){
 const net=Number(p.net??(Number(p.quantity)*Number(p.unitPrice)-Number(p.discount||0)));
 return [p.label||null,fmt(p.quantity)+' × '+money(p.unitPrice),Number(p.discount)>0?'Remise '+money(p.discount):null,'Total '+money(net)].filter(Boolean).join(' · ');
}
function entrySummary(kind,p){
 if(!p||p.deleted)return 'Aucune saisie active';
 if(kind==='sale'){
  const lines=p.lines??[],quantity=lines.reduce((n,x)=>n+Number(x.quantity||0),0),net=lines.reduce((n,x)=>n+Number(x.net??(Number(x.quantity)*Number(x.unitPrice)-Number(x.discount||0))),0);
  const prices=[...new Set(lines.map(x=>Number(x.unitPrice)))],discount=lines.reduce((n,x)=>n+Number(x.discount||0),0);
  return fmt(quantity)+' poulet'+(quantity!==1?'s':'')+(prices.length===1?' × '+money(prices[0]):' · '+lines.length+' ligne(s)')+(discount>0?' · Remise '+money(discount):'')+' · Total '+money(net);
 }
 if(kind==='report'){
  const pieces=[present(p.deaths)?fmt(p.deaths)+' mortalité(s)':null,present(p.sacks)?fmt(p.sacks)+' sac(s)':null,present(p.consumed)?fmt(p.consumed)+' poulet(s) consommé(s)':null,p.products?.length?p.products.length+' produit(s) vétérinaire(s)'+(p.products.some(x=>x.photoId)?' · photo jointe':''):null].filter(Boolean);
  return pieces.join(' · ')||'Rapport enregistré';
 }
 return [p.label||p.category||'Dépense',present(p.amount)?money(p.amount):null].filter(Boolean).join(' · ');
}
function differences(kind,before,after){
 const rows=[],add=(label,a,b,render=value)=>{
  const prev=render(a),next=render(b);
  if(prev!==next)rows.push({label,before:prev,after:next});
 };
 const previous=before&&!before.deleted?before:null,next=after&&!after.deleted?after:null;
 if(!previous||!next){
  if(previous||next)rows.push({label:next?'Nouvelle saisie':'Saisie supprimée',before:entrySummary(kind,previous),after:entrySummary(kind,next)});
  return rows;
 }
 function fields(a,z,labels,prefix=''){for(const [field,label] of Object.entries(labels))add(prefix+label,a?.[field],z?.[field]);}
 function items(a,z,labels,labelPrefix,summary){
  const old=new Map((a??[]).map((x,i)=>[x.id,{row:x,index:i}])),now=new Map((z??[]).map((x,i)=>[x.id,{row:x,index:i}]));
  for(const key of new Set([...old.keys(),...now.keys()])){
   const o=old.get(key),n=now.get(key),x=o?.row,y=n?.row;
   const label=labelPrefix+' '+(y?.name||y?.label||x?.name||x?.label||('n° '+((n?.index??o?.index??0)+1)));
   if(!x||!y){rows.push({label:label+(y?' ajoutée':' retirée'),before:x?summary(x):'Absente',after:y?summary(y):'Absente'});continue;}
   fields(x,y,labels,label+' · ');
   if((x.catalogId??null)!==(y.catalogId??null))rows.push({label:label+' · Fiche pharmacie',before:x.catalogId?'Fiche précédente':'Non associée',after:y.catalogId?'Fiche associée':'Non associée'});
   if((x.photoId??null)!==(y.photoId??null))rows.push({label:label+' · Photo du produit',before:x.photoId?'Photo précédente':'Aucune photo',after:y.photoId?(x.photoId?'Nouvelle photo':'Photo jointe'):'Aucune photo'});
  }
 }
 if(kind==='report'){
  fields(previous,next,{deaths:'Mortalités',consumed:'Poulets consommés',sacks:'Aliment (sacs)',ration:'Ration',observations:'Observations',heating:'Chauffage (FCFA)'});
  fields(previous.fuel,next.fuel,{type:'Mode de chauffage',quantity:'Quantité de combustible',price:'Prix du combustible'});
  items(previous.products,next.products,{name:'Nom du produit',quantity:'Quantité',unit:'Unité',price:'Prix',priceBasis:'Base du prix'},'Produit',productText);
 }else if(kind==='sale')items(previous.lines,next.lines,{label:'Libellé',quantity:'Quantité vendue',unitPrice:'Prix unitaire',discount:'Remise',net:'Total net'},'Vente',saleText);
 else fields(previous,next,{date:'Date',category:'Catégorie',label:'Libellé',amount:'Montant (FCFA)'});
 return rows;
}
module.exports={differences,entrySummary,saleText,productText};
