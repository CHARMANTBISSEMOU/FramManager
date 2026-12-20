'use strict';
const access=require('../access/model.cjs');
const inventory=require('../inventory/model.cjs');
const operations=require('./operations.cjs');
const clean=x=>String(x??'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘]/g,"'").trim().replace(/\s+/g,' ');
function context(s,r){
 const org=access.orgOf(s,r.orgId),farm=org?.farms.find(x=>x.id===r.farmId),band=farm?.bands.find(x=>x.id===r.bandId);
 return {s,org,farm,band,r,member:!!access.memberOf(org,s.session),farmOK:access.canFarm(org,s.session,farm),bandOK:access.canBand(org,s.session,farm,band)};
}
const global=(id,title,route,...terms)=>({id,title,terms,resolve:()=>({name:route})});
const band=(id,title,route,right,...terms)=>({id,title,terms,resolve:c=>c.bandOK&&access.can(c.org,c.s.session,right)?{name:route,orgId:c.org.id,farmId:c.farm.id,bandId:c.band.id}:null});
const farm=(id,title,kind,...terms)=>({id,title,terms,resolve:c=>c.farmOK&&inventory.canRead(c.s,c.org.id,c.farm.id,kind)?{name:'inventory-list',orgId:c.org.id,farmId:c.farm.id,kind}:null});
const core={id:'navigation',actions:[
 global('home','Accueil','home','accueil','ouvrir accueil'),
 global('directory','Annuaire public','directory','annuaire','ouvrir annuaire'),
 global('account','Compte','account','compte','ouvrir compte'),
 global('settings','Paramètres','settings','parametres','ouvrir parametres'),
 {id:'company',title:'Entreprise active',terms:['entreprise','ouvrir entreprise'],resolve:c=>c.member?{name:'company',orgId:c.org.id}:null},
 {id:'farm',title:'Ferme active',terms:['ferme','ouvrir ferme'],resolve:c=>c.farmOK?{name:'farm',orgId:c.org.id,farmId:c.farm.id}:null},
 {id:'band',title:'Bande active',terms:['bande','ouvrir bande'],resolve:c=>c.bandOK?{name:'band',orgId:c.org.id,farmId:c.farm.id,bandId:c.band.id}:null},
 band('reports','Rapports','reports','band.reports','rapports','ouvrir les rapports','ouvrir rapports'),
 band('sales','Ventes','sales','band.sales','ventes','ouvrir les ventes','ouvrir ventes'),
 band('expenses','Dépenses','expenses','band.expenses','depenses','ouvrir depenses','ouvrir les depenses'),
 band('result','Résultat','result','band.result','resultat','ouvrir resultat'),
 farm('feed','Stock du Magasin','feed','magasin','ouvrir magasin'),
 farm('vet','Pharmacie','vet','pharmacie','ouvrir pharmacie'),
]};
function createRegistry(extensions){
 const ids=new Set(),actions=new Map(),terms=new Set(),guides=new Map();
 for(const ext of extensions){
  if(!ext?.id||ids.has(ext.id))throw Error('Module en double ou sans identifiant.');
  ids.add(ext.id);
  for(const action of ext.actions??[]){
   if(!action.id||actions.has(action.id)||typeof action.resolve!=='function')throw Error('Action en double ou invalide.');
   for(const term of action.terms??[]){
    const normalized=clean(term);
    if(!normalized||terms.has(normalized))throw Error('Commande de navigation en double.');
    terms.add(normalized);
   }
   actions.set(action.id,action);
  }
  for(const [screen,steps] of Object.entries(ext.guides??{})){
   if(guides.has(screen))throw Error('Guide en double pour cet écran.');
   guides.set(screen,steps);
  }
 }
 const choice=a=>({id:a.id,title:a.title,...(a.form?{form:true}:{})});
 const choices=(s,r)=>[...actions.values()].filter(a=>!!a.resolve(context(s,r))).map(choice);
 const interpret=(phrase,s,r)=>{
  const q=clean(phrase).replace(/[.!?]+$/,'').trim();
  const direct=[...actions.values()].find(a=>a.terms?.some(term=>clean(term)===q));
  const stripped=q.replace(/^(?:je veux |je voudrais |j'aimerais )/,'').replace(/^(?:ouvrir |aller (?:au |aux |a |sur )|voir |afficher )/,'').replace(/^(?:le |la |les |l')/,'');
  const match=direct??[...actions.values()].find(a=>a.terms?.some(term=>clean(term)===stripped));
  if(!match)return {reason:'unknown'};
  return match.resolve(context(s,r))?choice(match):{reason:'denied'};
 };
 return {choices,interpret,destination:(id,s,r)=>actions.get(id)?.resolve(context(s,r))||null,guide:(r)=>guides.get(r.name)??[]};
}
const guide={id:'guide',guides:{
 home:[{target:'Créer une entreprise',text:'Pour démarrer votre propre élevage, créez d’abord une entreprise. Ensuite, ajoutez une ferme et votre première bande.'},{target:'Rejoindre',text:'Si vous avez reçu un code, utilisez Rejoindre. Sans code, regardez dans l’annuaire public.'}],
 company:[{target:'Créer une ferme ou Rejoindre une ferme',anchors:['Créer ma première ferme','Créer une ferme','Rejoindre une ferme'],text:'Créez une ferme pour gérer votre propre site, ou rejoignez une ferme avec un code.'},{target:'Fermes accessibles',text:'Ouvrez une ferme pour retrouver les bandes auxquelles vous avez accès.'}],
 farm:[{target:'Nouvelle bande',text:'Ouvrez ou créez une bande. Renseignez l’effectif reçu et la date d’arrivée.'}],
 band:[{target:'Rapports',right:'band.reports',text:'Notez les mortalités, la consommation et le chauffage. Les rapports ne nécessitent pas de stock renseigné.'},{target:'Ventes et Dépenses',anchors:['Ventes','Dépenses'],right:'band.sales',text:'Les ventes alimentent les recettes. Les charges de la bande se retrouvent dans Dépenses.'},{target:'Résultat',right:'band.result',text:'Comparez les recettes et les charges, puis affichez la part de chaque participant.'}],
 reports:[{target:'Saisir des rapports',text:'Choisissez vos dates. Si vous ouvrez trois jours et n’en remplissez que deux, les deux jours remplis suffisent.'}],
 sales:[{target:'Enregistrer des ventes',text:'Choisissez les dates, puis indiquez le nombre vendu, le prix et, si besoin, la remise.'}],
 expenses:[{target:'Aliment',text:'Consultez les charges d’aliment. Le prix vient du magasin associé ou de votre réglage pour cette bande.'}],
 result:[{target:'Exporter un PDF',right:'band.result.export',text:'Si votre rôle le permet, exportez le bilan de la bande ou celui des participants.'}],
}};
const storage=s=>s.extensionPrefs?.guide??{};
const unseen=(s,route)=>!storage(s).seen?.[route.name];
function pref(s,values){return {...s,extensionPrefs:{...s.extensionPrefs,guide:{...storage(s),...values}}};}
const mark=(s,route)=>pref(s,{seen:{...storage(s).seen,[route.name]:true}});
const registry=createRegistry([core,operations,guide]);
module.exports={createRegistry,registry,storage,unseen,pref,mark};
