'use strict';
const GUIDE_ROUTE='guide-demo';
const STEPS=Object.freeze([
 {id:'bande',title:'Bande',text:'Ouvrez une ferme et choisissez une bande. Sa fiche rassemble les sujets reçus, les ventes, les dépenses et les rapports.',screen:'Bande de démonstration',rows:[['Sujets reçus','100 sujets'],['Âge','Jour 12'],['Activités','Rapports · Ventes · Dépenses']]},
 {id:'rapports',title:'Rapports',text:'Pour saisir une journée, ouvrez Rapports, choisissez la date et renseignez les quantités. Vérifiez le récapitulatif avant d’enregistrer.',screen:'Rapport du jour 12',rows:[['Aliment consommé','2 sacs'],['Mortalités','1 sujet'],['État','Exemple non enregistré']]},
 {id:'magasin',title:'Magasin',text:'Dans Magasin, créez les ingrédients et renseignez les achats. Une formule utilise les quantités de chaque ingrédient pour estimer son coût.',screen:'Magasin de démonstration',rows:[['Maïs','40 kg'],['Tourteau','10 kg'],['Opération','Achats · Recettes']]},
 {id:'pharmacie',title:'Pharmacie',text:'Séparez le nombre de contenants de leur contenance. Vérifiez l’unité du produit et le prix du contenant avant de saisir un achat.',screen:'Pharmacie de démonstration',rows:[['Produit','Exemple fictif'],['Quantité','5 flacons'],['Contenance','100 ml par flacon']]},
 {id:'stock',title:'Stock',text:'Un inventaire enregistre la quantité constatée à une date. Comparez le comptage au solde attendu, puis vérifiez l’écart avant de valider.',screen:'Inventaire de démonstration',rows:[['Stock attendu','12 sacs'],['Comptage','10 sacs'],['Écart','−2 sacs']]},
 {id:'pdf',title:'PDF',text:'Dans le résultat de la bande, choisissez le document souhaité et vérifiez son aperçu. Téléchargez ou partagez le fichier seulement après la vérification.',screen:'Exemple d’aperçu PDF',rows:[['Document','Bilan de la bande'],['Bande','Bande de démonstration'],['État','Aucun fichier créé ou partagé']]},
].map(s=>Object.freeze({...s,rows:Object.freeze(s.rows.map(row=>Object.freeze(row)))})));
const welcomeSeen=s=>s.guideWelcomeSeen===true;
const canOffer=(s,route)=>route?.name==='home'&&!welcomeSeen(s)&&!s.localProfile&&!s.session&&!s.organisations?.length;
const markWelcome=s=>welcomeSeen(s)?s:{...s,guideWelcomeSeen:true};
const move=(step,delta)=>Math.max(0,Math.min(STEPS.length-1,step+delta));
module.exports={GUIDE_ROUTE,STEPS,welcomeSeen,canOffer,markWelcome,move};
