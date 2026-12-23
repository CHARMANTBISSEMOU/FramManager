'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {quote}=require('./engine.cjs'),{document}=require('./pdf.cjs');
const A={start:'2026-01-01',end:'2026-02-10',initial:'1000',sold:'950',weight:'2.1',feed:'3300',rate:'350',other:'1250000',capital:'2100000',out:'2405000',delay:'0',price:'3300',label:'Belgo',project:{strain:'Ross',fuel:'Gaz'}};
const B={...A,sold:'930',feed:'3500',rate:'315',out:'2352500',installments:[{date:'2025-12-20',amount:'300000',incoming:true,advance:true}],label:'Formule B'};
function fixture(){
 const scenarios=[A,B].map((form,i)=>({slot:i?'B':'A',label:form.label,form,result:quote(form),lines:['Souche : Ross','Chauffage : gaz','FAO · source technique (exemple fictif)']}));
 return {scenarios,meta:{enterprise:'Entreprise de test',farm:'Ferme Nord',author:'Responsable de test',date:'23/12/2026'}};
}
test('devis comparatif : valeurs du moteur, détail et contexte, sans contenu HTML injecté',()=>{
 const options=fixture();const [a,b]=options.scenarios.map(s=>s.result);
 assert.deepEqual([a.cost,a.revenue,a.margin,a.timeline.need],[2405000,3135000,730000,305000]);
 assert.deepEqual([b.cost,b.revenue,b.margin,b.timeline.need,b.timeline.minimum.balance],[2352500,3069000,716500,0,47500]);
 const html=document('Devis prévisionnel',['<script>malveillant</script>'],options);
 const t=html.replaceAll(/[\u00a0\u202f ]/g,'');
 for(const value of ['3135000','2405000','730000','305000','3069000','2352500','716500','47500'])assert(t.includes(value+'FCFA'),value);
 for(const title of ['Synthèse comparative','Production et résultat prévisionnel','Alimentation par âge','Prévision des ventes','Financement et trésorerie','Hypothèses, prix','Entreprise de test','Ferme Nord','Responsable de test'])assert(html.includes(title));
 assert.match(html,/&lt;script&gt;malveillant/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/class="amount positive"/);
});
test('un devis incomplet ou déficitaire ne présente pas une valeur manquante comme zéro',()=>{
 const result=quote({...A,price:'1000'}),html=document('Devis',[],{scenarios:[{slot:'A',form:A,result},{slot:'B',form:{},result:{missing:['Prix de vente']}}]});
 assert.match(html,/class="amount negative"/);
 assert.match(html,/Données manquantes : Prix de vente/);
 assert.match(html,/Non renseigné/);
});
test('nom explicite et sûr, y compris accents, séparateurs et nom long',()=>{
 const {fileName}=require('./pdf.cjs');
 assert.equal(fileName('Suivi vétérinaire',{band:'Février',farm:'Nord',monthYear:'12.26'}),'Février - Suivi vétérinaire - 12.26.pdf');
 assert.equal(fileName('Devis prévisionnel',{farm:'Ferme Nord',monthYear:'12.26'}),'Ferme Nord - Devis prévisionnel - 12.26.pdf');
 const name=fileName('Devis / A',{band:'../A\\B\u202e'+ '🐔'.repeat(120),monthYear:'99.26'});
 assert(!/[\\/\u202e]/.test(name));assert(Buffer.byteLength(name)<220);
});
test('export nommé, aucun partage si les droits disparaissent pendant impression ou copie',async()=>{
 const {shareDocument}=require('./pdf.cjs');let allowed=true,shared=[],copies=[];
 const args={title:'Devis',lines:[],meta:{farm:'Nord',monthYear:'12.26'},allowed:()=>allowed,canShare:async()=>true,print:async()=>({uri:'temp'}),copyNamed:async(uri,name)=>{copies.push([uri,name]);return name;},share:async(uri)=>shared.push(uri)};
 await shareDocument(args);
 assert.deepEqual(shared,['Nord - Devis - 12.26.pdf']);assert.deepEqual(copies,[['temp','Nord - Devis - 12.26.pdf']]);
 await assert.rejects(shareDocument({...args,print:async()=>{allowed=false;return {uri:'temp'};}}));
 assert.equal(copies.length,1);
 allowed=true;await assert.rejects(shareDocument({...args,copyNamed:async()=>{allowed=false;return 'named';}}));
 assert.equal(shared.length,1);
});
