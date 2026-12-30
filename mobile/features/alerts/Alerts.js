import React from 'react';
import {Text} from '../layout/AppText';
import {remoteLinksEnabled} from '../moduleLinks/remote-services';
import {Intro,Section,Tile,ui} from '../access/chrome';
const model=require('./model.cjs'),links=require('../moduleLinks/model.cjs');
export default function Alerts({state,go}){
 const {access,incoming,count}=model.alertSummary(state);
 if(!state.session)return <><Intro title="Alertes"/><Tile title="Demandes d’intégration en ligne" detail="Suivre les réponses des entreprises" onPress={()=>go({name:'directory-join-hub'})}/></>;
 const sent=links.outbox(state);
 return <><Intro title="Alertes" caption={remoteLinksEnabled?'Consultez les demandes en ligne et les alertes locales.':'Demandes et réponses enregistrées sur cet appareil. Les notifications entre téléphones seront disponibles après le raccordement en ligne.'}/>
  <Tile title="Demandes d’intégration en ligne" detail="Demandes reçues et envoyées" onPress={()=>go({name:'directory-join-hub'})}/>
  {access.length>0&&<><Section>Demandes d’accès à vos entreprises</Section>
   {access.map(o=><Tile key={o.id} title={o.name} detail={o.count+' demande(s) à traiter'} onPress={()=>go({name:'requests',orgId:o.id})}/>)}
  </>}
  {(remoteLinksEnabled||incoming.length>0||sent.length>0)&&<Tile tint={incoming.length>0} title="Liaisons Magasin et Pharmacie"
   detail={remoteLinksEnabled?'Consulter les demandes reçues et envoyées en ligne':incoming.length?incoming.length+' demande(s) à traiter en tant que PDG':'Suivre mes demandes envoyées'} onPress={()=>go({name:'module-links'})}/>}
  {count===0&&!remoteLinksEnabled&&<Text style={ui.muted}>Aucune demande locale en attente de votre réponse.</Text>}
 </>;
}
