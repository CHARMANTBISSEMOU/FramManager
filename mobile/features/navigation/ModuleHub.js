import React from 'react';
import { View } from 'react-native';
import { Text } from '../layout/AppText';
import {Action,Intro,Section,Tile,ui,colors} from '../access/chrome';
import ModuleIcon from './ModuleIcon';
const m=require('./modules.cjs'),feed=require('../feed/model.cjs'),inventory=require('../inventory/model.cjs');

export default function ModuleHub({state,route,go}){
 const kind=route.kind,label=inventory.kinds[kind];
 const orgs=m.allowedOrgs(state,route,kind);
 if(!label||(kind==='feed'?!state.session:!orgs.length))return <Intro title="Module indisponible" caption="Le suivi est désactivé ou vous n’avez pas accès à cet espace."/>;
 const farms=m.accessibleFarms(state,route,kind).sort((a,b)=>Number(b.farmId===route.farmId)-Number(a.farmId===route.farmId));
 const stores=kind==='feed'?feed.mine(state):[];
 return <>
  <View style={{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:colors.soft}}><ModuleIcon kind={kind} size={25} color={colors.navy}/></View>
  <Intro title={label} caption={kind==='feed'?'Retrouvez vos formules, tarifs et stocks d’aliments.':'Retrouvez les produits vétérinaires et les mouvements de stock.'}/>
  {kind==='feed'&&<><Section>Mes magasins</Section>
   {stores.map(s=><Tile key={s.id} tint title={s.name} detail="Formules, achats, inventaire, tarifs et prévisions" onPress={()=>go({name:'feed-store',subject:s.id})}/>)}
   <Action label="Créer un magasin" mode={stores.length?'outline':'primary'} onPress={()=>go({name:'feed-store-add'})}/>
  </>}
  {kind==='vet'&&<Section>Pharmacies des fermes</Section>}
  {kind==='feed'&&!!farms.length&&<Section>Aliments prêts suivis par ferme</Section>}
  {farms.map(f=><Tile key={JSON.stringify([f.orgId,f.farmId])} title={f.farmName} detail={f.orgName} onPress={()=>go(f.route)}/>)}
  {kind==='vet'&&!farms.length&&<Text style={ui.muted}>Aucune pharmacie de ferme accessible.</Text>}
  <Tile title="Demandes de liaison" detail="Consulter ou annuler mes demandes" onPress={()=>go({name:'module-links'})}/>
 </>;
}
