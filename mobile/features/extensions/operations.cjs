'use strict';
const a=require('../access/model.cjs');
const inventory=require('../inventory/model.cjs');
const feed=require('../feed/model.cjs');
const can=(c,...rights)=>rights.every(right=>a.can(c.org,c.s.session,right));
const orgTarget=(id,title,terms,allowed,extra={})=>({
 id,title,terms,form:!!extra.form,
 resolve:c=>c.member&&allowed(c)?{name:id,orgId:c.org.id}:null,
});
const farmTarget=(id,title,terms,allowed=()=>true,extra={})=>({
 id,title,terms,form:!!extra.form,
 resolve:c=>c.farmOK&&allowed(c)?{name:id,orgId:c.org.id,farmId:c.farm.id}:null,
});
const bandTarget=(id,title,terms,rights,form=false)=>({
 id,title,terms,form,
 resolve:c=>c.bandOK&&(!form||!c.band.archived)&&can(c,...rights)
  ?{name:id,orgId:c.org.id,farmId:c.farm.id,bandId:c.band.id}:null,
});
const sessionTarget=(id,title,terms,form=false)=>({
 id,title,terms,form,
 resolve:c=>c.s.session?{name:id}:{name:'login',resume:{name:id}},
});
module.exports={id:'business-navigation',actions:[
 sessionTarget('create-company','Création d’une entreprise',['créer une entreprise','nouvelle entreprise'],true),
 sessionTarget('join','Rejoindre une entreprise',['rejoindre','rejoindre une entreprise','saisir un code'],true),
 orgTarget('create-farm','Création d’une ferme',['créer une ferme','nouvelle ferme'],c=>can(c,'farm.create'),{form:true}),
 orgTarget('join-farm','Rejoindre une ferme',['rejoindre une ferme'],()=>true,{form:true}),
 orgTarget('company-evolution','Évolution de l’entreprise',['évolution','évolution de l’entreprise'],c=>can(c,'company.evolution')),
 orgTarget('company-invitations','Invitations de l’entreprise',['invitations','codes d’invitation'],c=>can(c,'company.invite')),
 orgTarget('company-modules','Modules de l’entreprise',['modules','modules de l’entreprise'],c=>inventory.isOwner(c.org,c.s.session)),
 {id:'feed-stores',title:'Mes magasins et formules',terms:['mes magasins','formules alimentaires','ouvrir mes magasins'],
  resolve:c=>c.s.session&&(inventory.isOwner(c.org,c.s.session)||feed.mine(c.s).length>0)?{name:'feed-stores'}:null},
 farmTarget('archives','Archives de la ferme',['archives','bandes archivées']),
 farmTarget('farm-access','Accès à la ferme',['accès à la ferme','accès ferme'],c=>can(c,'farm.access')),
 farmTarget('farm-settings','Paramètres de la ferme',['paramètres de la ferme','paramètres ferme'],c=>can(c,'farm.settings'),{form:true}),
 farmTarget('create-band','Création d’une bande',['créer une bande','nouvelle bande'],c=>can(c,'band.create'),{form:true}),
 bandTarget('band-settings','Paramètres de la bande',['paramètres de la bande','paramètres bande'],['band.manage']),
 bandTarget('report-period','Période de saisie des rapports',['saisir des rapports','saisir un rapport','faire un rapport'],['band.reports','band.reports.write'],true),
 bandTarget('sales-period','Période de saisie des ventes',['saisir des ventes','enregistrer une vente','enregistrer des ventes','nouvelle vente'],['band.sales','band.sales.write'],true),
 bandTarget('sales-summary','Bilan des ventes',['bilan des ventes','résumé des ventes'],['band.sales']),
 bandTarget('expense-feed','Coût de l’aliment',['coût de l’aliment','prix de l’aliment','dépenses d’aliment'],['band.expenses']),
 bandTarget('expense-vet','Dépenses vétérinaires',['dépenses vétérinaires','produits vétérinaires utilisés'],['band.expenses']),
 bandTarget('expense-journal','Journal des charges',['journal des charges','détail des charges'],['band.expenses']),
 bandTarget('expense-add','Saisie d’une dépense',['ajouter une dépense','nouvelle dépense'],['band.expenses','band.expenses.write'],true),
 bandTarget('expense-feed-price','Modification du prix de l’aliment par âge',['modifier le prix de l’aliment','prix par âge'],['band.expenses','band.expenses.write'],true),
 bandTarget('result-people','Résultat par participant',['résultat par participant','bilan par participant'],['band.result']),
 bandTarget('result-export','Options d’export PDF',['exporter un pdf','préparer le pdf','export pdf'],['band.result','band.result.export']),
]};
