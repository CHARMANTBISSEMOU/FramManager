import React from 'react';
import {Text} from 'react-native';
import {Intro,Section,Tile,ui} from '../access/chrome';
const m=require('./modules.cjs'),feed=require('../feed/model.cjs'),inventory=require('../inventory/model.cjs');

export default function ModuleHub({state,route,go}){
 const kind=route.kind,label=inventory.kinds[kind];
 const orgs=m.allowedOrgs(state,route,kind);
 if(!label||!orgs.length)return <Intro title="Module indisponible" caption="Le suivi est désactivé ou vous n’avez pas accès à cet espace."/>;
 const farms=m.accessibleFarms(state,route,kind).sort((a,b)=>Number(b.farmId===route.farmId)-Number(a.farmId===route.farmId));
 const recipes=kind==='feed'&&(feed.mine(state).length>0||orgs.some(o=>inventory.isOwner(o,state.session)));
 return <>
  <Intro title={label} caption={kind==='feed'?'Retrouvez vos formules, tarifs et stocks d’aliments.':'Retrouvez les produits vétérinaires et les mouvements de stock.'}/>
  {recipes&&<Tile tint title="Mes magasins et formules alimentaires" detail="Créer une formule, mettre à jour les prix, consulter les tarifs" onPress={()=>go({name:'feed-stores'})}/>}
  <Section>{kind==='feed'?'Stocks d’aliments':'Pharmacies des fermes'}</Section>
  {farms.map(f=><Tile key={JSON.stringify([f.orgId,f.farmId])} title={f.farmName} detail={f.orgName} onPress={()=>go(f.route)}/>)}
  {!farms.length&&<Text style={ui.muted}>Aucune ferme accessible pour ce suivi.</Text>}
 </>;
}
