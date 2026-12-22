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
 const selectedAction=kind==='vet'?m.pharmacyActions.find(a=>a.id===route.subject):null;
 const farmsFor=a=>farms.filter(f=>a.id==='forecast'||inventory.canEdit(state,f.orgId,f.farmId,'vet'));
 if(selectedAction)return <>
  <Intro title={selectedAction.label} caption="Choisissez la ferme concernée."/>
  {farmsFor(selectedAction).map(f=><Tile key={JSON.stringify([f.orgId,f.farmId])} title={f.farmName} detail={f.orgName} onPress={()=>go(m.pharmacyRoute(f,selectedAction),{replace:true})}/>)}
  {!farmsFor(selectedAction).length&&<Text style={ui.muted}>Aucune ferme accessible pour cette action.</Text>}
 </>;
 const openPharmacy=a=>{
  const available=farmsFor(a);
  if(available.length===1)go(m.pharmacyRoute(available[0],a));
  else if(available.length>1)go({...route,subject:a.id});
 };
 const stores=kind==='feed'?feed.mine(state):[];
 return <>
  <View style={{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:colors.soft}}><ModuleIcon kind={kind} size={25} color={colors.navy}/></View>
  <Intro title={label} caption={kind==='feed'?'Retrouvez vos formules, tarifs et stocks d’aliments.':'Retrouvez les produits vétérinaires et les mouvements de stock.'}/>
  {kind==='feed'&&<><Section>Mes magasins</Section>
   {stores.map(s=><Tile key={s.id} tint title={s.name} detail="Formules, achats, inventaire, tarifs et prévisions" onPress={()=>go({name:'feed-store',subject:s.id,orgId:route.orgId,farmId:route.farmId,bandId:route.bandId})}/>)}
   <Action label="Créer un magasin" mode={stores.length?'outline':'primary'} onPress={()=>go({name:'feed-store-add'})}/>
  </>}
  {kind==='vet'&&<>
   <Section>Actions de la pharmacie</Section>
   {m.pharmacyActions.filter(a=>farmsFor(a).length).map(a=><Action key={a.id} label={a.label} mode={a.id==='purchase'?'primary':'outline'} onPress={()=>openPharmacy(a)}/>)}
   <Section>Pharmacies des fermes</Section>
  </>}
  {kind==='feed'&&!!farms.length&&<Section>Aliments prêts suivis par ferme</Section>}
  {farms.map(f=><Tile key={JSON.stringify([f.orgId,f.farmId])} title={f.farmName} detail={f.orgName} onPress={()=>go(f.route)}/>)}
  {kind==='vet'&&!farms.length&&<Text style={ui.muted}>Aucune pharmacie de ferme accessible.</Text>}
  <Tile title="Demandes de liaison" detail="Consulter ou annuler mes demandes" onPress={()=>go({name:'module-links'})}/>
 </>;
}
