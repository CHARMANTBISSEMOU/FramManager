import React from 'react';
import {Text} from '../layout/AppText';
import {remoteLinksEnabled} from '../moduleLinks/remote-services';
import {Intro,Section,Tile,ui} from '../access/chrome';
const model=require('./model.cjs'),links=require('../moduleLinks/model.cjs');
export default function Alerts({state,go,directoryAlerts={pending:[],unread:[],count:0},ownerSync={conflicts:[]}}){
 const {access,incoming,changes,count}=model.alertSummary(state);
 if(!state.session)return <><Intro title="Alertes"/><Tile title="Demandes d’intégration en ligne" detail={directoryAlerts.count?directoryAlerts.count+' nouvelle(s) alerte(s)':'Suivre les réponses des entreprises'} onPress={()=>go({name:'directory-join-hub'})}/></>;
 const sent=links.outbox(state);
 return <><Intro title="Alertes" caption={remoteLinksEnabled?'Consultez les demandes en ligne et les alertes locales.':'Demandes et réponses enregistrées sur cet appareil. Les notifications entre téléphones seront disponibles après le raccordement en ligne.'}/>
  <Tile title="Demandes d’intégration en ligne" detail={directoryAlerts.count?directoryAlerts.count+' nouvelle(s) alerte(s)':'Demandes reçues et envoyées'} onPress={()=>go({name:'directory-join-hub'})}/>
  {changes.length>0&&<Tile tint={changes.some(g=>g.unreadDays.length)} title="Modifications des collaborateurs" detail={changes.filter(g=>g.unreadDays.length).length+' nouvelle(s) alerte(s)'+(changes.some(g=>g.pendingCount)?' · '+changes.reduce((n,g)=>n+g.pendingCount,0)+' modification(s) à valider':'')} onPress={()=>go({name:'owner-audit'})}/>}
  {access.length>0&&<><Section>Demandes d’accès à vos entreprises</Section>
   {access.map(o=><Tile key={o.id} title={o.name} detail={o.count+' demande(s) à traiter'} onPress={()=>go({name:'requests',orgId:o.id})}/>)}
  </>}
  {(remoteLinksEnabled||incoming.length>0||sent.length>0)&&<Tile tint={incoming.length>0} title="Liaisons Magasin et Pharmacie"
   detail={remoteLinksEnabled?'Consulter les demandes reçues et envoyées en ligne':incoming.length?incoming.length+' demande(s) à traiter en tant que PDG':'Suivre mes demandes envoyées'} onPress={()=>go({name:'module-links'})}/>}
  {ownerSync.conflicts.length>0?<><Section>Écarts de synchronisation à vérifier</Section>{ownerSync.conflicts.map(c=><Tile key={c.scope.orgId+'/'+c.scope.bandId+'/'+c.kind+'/'+c.date} title={c.date+' · '+(c.kind==='report'?'Rapport':c.kind==='sale'?'Vente':'Dépense')} detail={c.error} onPress={c.invalidProposal?undefined:()=>go({name:'shared-conflict',...c.scope,kind:c.kind,date:c.date})}/>)}</>:null}
  {ownerSync.error?<Text accessibilityRole="alert" style={ui.muted}>Transmission des déclarations : {ownerSync.error}</Text>:null}
  {directoryAlerts.error?<Text accessibilityRole="alert" style={ui.muted}>Actualisation des demandes en ligne momentanément indisponible.</Text>:null}
  {count===0&&directoryAlerts.count===0&&!directoryAlerts.error&&!remoteLinksEnabled&&<Text style={ui.muted}>Aucune demande locale en attente de votre réponse.</Text>}
 </>;
}
