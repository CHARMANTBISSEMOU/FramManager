import React from 'react';
import {Text} from '../layout/AppText';
import {Intro,Section,Tile,ui} from '../access/chrome';
const model=require('./model.cjs'),links=require('../moduleLinks/model.cjs');
export default function Alerts({state,go}){
 const {access,incoming,count}=model.alertSummary(state);
 if(!state.session)return <Intro title="Alertes" caption="Ouvrez votre espace pour consulter vos alertes." />;
 const sent=links.outbox(state);
 return <><Intro title="Alertes" caption="Demandes et réponses enregistrées sur cet appareil. Les notifications entre téléphones seront disponibles après le raccordement en ligne."/>
  {access.length>0&&<><Section>Demandes d’accès à vos entreprises</Section>
   {access.map(o=><Tile key={o.id} title={o.name} detail={o.count+' demande(s) à traiter'} onPress={()=>go({name:'requests',orgId:o.id})}/>)}
  </>}
  {(incoming.length>0||sent.length>0)&&<Tile tint={incoming.length>0} title="Liaisons Magasin et Pharmacie"
   detail={incoming.length?incoming.length+' demande(s) à traiter en tant que PDG':'Suivre mes demandes envoyées'} onPress={()=>go({name:'module-links'})}/>}
  {count===0&&<Text style={ui.muted}>Aucune demande en attente de votre réponse.</Text>}
 </>;
}
