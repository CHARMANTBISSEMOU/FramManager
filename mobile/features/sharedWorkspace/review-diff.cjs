'use strict';
// Only business values that changed are shown. Images are referenced, never
// displayed as base64 or dumped as arbitrary JSON in the change list.
const present=v=>v!==undefined&&v!==null&&v!=='';
const value=v=>!present(v)?'Non renseigné':v===true?'Oui':v===false?'Non':String(v);
function differences(kind,before,after){
 const rows=[],add=(label,a,b,render=value)=>{if(JSON.stringify(a??null)!==JSON.stringify(b??null))rows.push({label,before:render(a),after:render(b)});};
 const previous=before&&!before.deleted?before:{},next=after&&!after.deleted?after:{};
 add('État de la saisie',before?.deleted?'Supprimée':before?'Enregistrée':'Absente',after?.deleted?'Supprimée':after?'Enregistrée':'Absente');
 function fields(a,z,labels,prefix=''){for(const [field,label] of Object.entries(labels))add(prefix+label,a?.[field],z?.[field]);}
 function items(a,z,labels,labelPrefix){
  const old=new Map((a??[]).map(x=>[x.id,x])),now=new Map((z??[]).map(x=>[x.id,x]));
  for(const key of new Set([...old.keys(),...now.keys()])){
   const x=old.get(key),y=now.get(key),label=labelPrefix+' '+(x?.name||x?.label||y?.name||y?.label||key);
   if(!x||!y)add(label,x?'Présent':'Absent',y?'Présent':'Absent');
   fields(x,y,labels,label+' · ');
   if((x?.photoId??null)!==(y?.photoId??null))add(label+' · Photo du produit',x?.photoId,y?.photoId,v=>present(v)?'Photo jointe ('+String(v).slice(0,10)+')':'Aucune photo');
  }
 }
 if(kind==='report'){
  fields(previous,next,{deaths:'Mortalités',consumed:'Poulets consommés',sacks:'Aliment (sacs)',ration:'Ration',observations:'Observations',heating:'Chauffage (FCFA)'});
  fields(previous.fuel,next.fuel,{type:'Mode de chauffage',quantity:'Quantité de combustible',price:'Prix du combustible'});
  items(previous.products,next.products,{name:'Nom du produit',quantity:'Quantité',unit:'Unité',price:'Prix',priceBasis:'Base du prix',catalogId:'Fiche pharmacie'},'Produit');
 }else if(kind==='sale')items(previous.lines,next.lines,{label:'Libellé',quantity:'Quantité vendue',unitPrice:'Prix unitaire',discount:'Remise',net:'Total net'},'Vente');
 else fields(previous,next,{date:'Date',category:'Catégorie',label:'Libellé',amount:'Montant (FCFA)'});
 return rows;
}
module.exports={differences};
