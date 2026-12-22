'use strict';
const standard=['Vitamines','Électrolytes','Vaccins','Vermifuges','Anticoccidiens','Antibiotiques','Désinfectants','Autres'];
const key=s=>String(s??'').trim().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
function category(raw){
 const s=String(raw??'').trim().replace(/\s+/g,' ');
 if(!s||key(s)==='sans categorie'||key(s)==='non classe')return '';
 if(s.length<2||s.length>90)throw Error('Indiquez une catégorie de 2 à 90 caractères.');
 return s;
}
function choices(items=[]){
 const result=new Map();
 for(const x of [...standard,...items.map(i=>i.category)])if(x&&!result.has(key(x)))result.set(key(x),x);
 return [...result.values()];
}
function canonical(raw,items){const s=category(raw);return choices(items).find(x=>key(x)===key(s))??s;}
module.exports={standard,category,choices,canonical};
