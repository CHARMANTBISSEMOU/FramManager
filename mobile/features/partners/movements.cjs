'use strict';
const labels=Object.freeze({
 in:['Apport en capital','Remboursement de prêt','Autre entrée'],
 out:['Retrait personnel','Prêt accordé','Construction de bâtiment','Autre sortie']
});
const check=(v,m)=>{if(!v)throw Error(m);};
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const value=(v,max,field,min=1)=>{const t=String(v??'').trim();check(t.length>=min&&t.length<=max,'Vérifiez '+field+'.');return t;};
function positive(raw,allowZero=false){const s=String(raw??'').replace(/[\s\u00a0\u202f]/g,'');const n=Number(s);check(/^\d+$/.test(s)&&Number.isSafeInteger(n)&&n>=(allowZero?0:1),'Indiquez un montant entier en FCFA'+(allowZero?' (positif ou nul).':', supérieur à zéro.'));return n;}
function add(a,b){const n=a+b;check(Number.isSafeInteger(n),'Le total du compte dépasse la limite autorisée.');return n;}
function movement(rows,input,actor){
 check(validId(input.id)&&!rows.some(x=>x.id===input.id),'Ce mouvement a déjà été enregistré ou son identifiant est invalide.');
 check(['in','out'].includes(input.direction),'Choisissez entrée ou sortie.');
 check(validDate(input.date),'Indiquez une date valide (AAAA-MM-JJ).');
 const label=value(input.label,90,'le libellé'),note=value(input.note,300,'le commentaire',0);
 check(typeof actor==='string'&&actor.length>0,'Identité de saisie indisponible.');
 const amount=positive(input.amount);
 return {id:input.id,direction:input.direction,amount,label,date:input.date,note,by:actor};
}
function reverse(rows,originalId,input,actor){
 const original=rows.find(x=>x.id===originalId);
 check(original&&!original.reverses&&!rows.some(x=>x.reverses===originalId),'Ce mouvement est déjà annulé ou ne peut pas être annulé.');
 const m=movement(rows,{...input,direction:original.direction==='in'?'out':'in',label:('Annulation : '+original.label).slice(0,90),amount:original.amount},actor);
 check(m.date>=original.date,'La contre-écriture ne peut pas précéder le mouvement original.');
 check(m.note.length,'Indiquez le motif de l’annulation.');
 return {...m,reverses:originalId};
}
const signed=m=>m.direction==='in'?m.amount:-m.amount;
const effective=(rows=[],asOf=today())=>rows.filter(x=>x.date<=asOf);
function totals(rows=[],asOf=today()){rows=effective(rows,asOf);const reversed=new Set(rows.filter(m=>m.reverses).map(m=>m.reverses));return rows.filter(m=>!m.reverses&&!reversed.has(m.id)).reduce((r,m)=>m.direction==='in'?{in:add(r.in,m.amount),out:r.out}:{in:r.in,out:add(r.out,m.amount)},{in:0,out:0});}
const validMovement=x=>x&&validId(x.id)&&['in','out'].includes(x.direction)&&Number.isSafeInteger(x.amount)&&x.amount>0&&validDate(x.date)&&typeof x.label==='string'&&x.label.trim().length>0&&x.label.length<=90&&typeof x.note==='string'&&x.note.length<=300&&typeof x.by==='string'&&(!('reverses' in x)||validId(x.reverses));
const validMovements=rows=>Array.isArray(rows)&&rows.every(validMovement)&&new Set(rows.map(x=>x.id)).size===rows.length&&rows.filter(x=>x.reverses).every(x=>{const orig=rows.find(m=>m.id===x.reverses);return orig&&!orig.reverses&&orig.amount===x.amount&&orig.direction!==x.direction&&rows.filter(m=>m.reverses===orig.id).length===1;});
module.exports={labels,validId,validDate,today,effective,value,positive,add,movement,reverse,signed,totals,validMovements};
