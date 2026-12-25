import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import RemoteLinks from './RemoteLinks';
import {remoteLinksEnabled} from './remote-services';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,ui} from '../access/chrome';
const model=require('./model.cjs'),a=require('../access/model.cjs'),inv=require('../inventory/model.cjs'),feed=require('../feed/model.cjs');
const shared=require('./linked-data.cjs'),fmt=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const id=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const at=()=>new Date().toISOString();
const status={pending:'En attente',accepted:'Approuvée',refused:'Refusée',cancelled:'Annulée'};

export default function LinkScreens(props){
 if(remoteLinksEnabled&&['module-links','module-link-create'].includes(props.route.name))return <RemoteLinks {...props}/>;
 return <LocalLinkScreens {...props}/>;
}
function LocalLinkScreens({state,route,go,back,commit}){
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),pending=useRef(false);
 const [selectedTariff,chooseTariff]=useState(null),[effectiveDate,setEffectiveDate]=useState('');
 if(!state.session)return <Intro title="Espace local requis"/>;
 const save=async(fn,done)=>{
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');
  try{await commit(fn);if(done)done();}catch(e){setError(e.message);}
  finally{pending.current=false;setBusy(false);}
 };
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 const note=notice?<Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>:null;
 const destination=row=>{
  const o=a.orgOf(state,row.target.orgId),f=o?.farms.find(f=>f.id===row.target.farmId);
  return [o?.name??'Entreprise',f?.name].filter(Boolean).join(' / ');
 };
 const sourceName=row=>{
  if(row.kind==='feed')return state.feedStores?.find(x=>x.id===row.source.storeId)?.name??'Magasin';
  const o=a.orgOf(state,row.source.orgId);
  return 'Pharmacie · '+(o?.farms.find(f=>f.id===row.source.farmId)?.name??o?.name??'Ferme');
 };
 if(route.name==='module-links-available'){
  const sources=shared.available(state,route).filter(x=>!route.kind||route.kind===x.kind);
  return <><Intro title="Modules liés à cette ferme" caption="Consultez uniquement les liaisons approuvées par le PDG."/>
   {sources.map(s=><Tile key={s.id} title={s.title} detail={s.kind==='feed'?'Tarifs par âge':'Stock source, en lecture seule'} onPress={()=>go({...route,name:'module-link-view',subject:s.id})}/>)}
   {!sources.length&&<Text style={ui.muted}>Aucune liaison approuvée et disponible sur cet appareil.</Text>}
  </>;
 }
 if(route.name==='module-link-view'){
  const linked=shared.source(state,route,route.subject);
  if(!linked)return <Intro title="Module lié indisponible"/>;
  if(linked.kind==='vet')return <><Intro title={linked.title} caption="Stock source en lecture seule. Une liaison ne fusionne pas les stocks des fermes."/>
   {linked.products.map(x=><Tile key={x.id} title={x.name} detail={fmt.format(x.stock)+' '+x.unit}/>)}
   {!linked.products.length&&<Text style={ui.muted}>Aucun produit actif dans la pharmacie source.</Text>}
  </>;
  const target=a.orgOf(state,route.orgId),band=target?.farms.find(f=>f.id===route.farmId)?.bands.find(b=>b.id===route.bandId);
  const allowed=band&&!band.archived&&a.can(target,state.session,'band.manage')&&a.canBand(target,state.session,target.farms.find(f=>f.id===route.farmId),band);
  return <><Intro title={linked.title} caption={allowed?'Choisissez le tarif à utiliser dans cette bande. Les consommations à partir de la date d’effet sont recalculées, sauf vos corrections manuelles.':'Tarifs partagés par le magasin, en lecture seule.'}/>
   {linked.tariffs.slice().reverse().map(t=><Tile key={t.id} title={'Tarif '+t.code+' · '+t.formulaName}
    detail={t.effectiveDate+' · '+t.totals.map(x=>x.name+' : '+(x.amount==null?'À compléter':fmt.format(x.amount)+' FCFA / sac')).join(' ; ')}
    onPress={allowed?()=>{chooseTariff(t.id);setEffectiveDate(require('../feed/recipes.cjs').applicationDate(band,linked.storeId,t,route.date,t.effectiveDate));setError('');}:undefined}/>)}
   {!linked.tariffs.length&&<Text style={ui.muted}>Aucun tarif publié dans ce magasin.</Text>}
   {allowed&&selectedTariff&&<>
    <Field label="Date d’effet (AAAA-MM-JJ)" value={effectiveDate} onChangeText={setEffectiveDate} maxLength={10}/>
    <Text style={ui.muted}>Vous pouvez choisir une date antérieure à celle du tarif : elle ne concerne que cette bande.</Text>
    <Action label="Appliquer à cette bande" disabled={busy} onPress={()=>save(s=>shared.attachTariff(s,route,linked.id,selectedTariff,effectiveDate),()=>setNotice('Tarif appliqué à partir de la date choisie, y compris aux rapports concernés.'))}/>
   </>}{err}{note}
  </>;
 }
 if(route.name==='module-links'){
  const incoming=model.inbox(state),outgoing=model.outbox(state);
  const approvals=a.companies(state).flatMap(o=>[
   ...model.approved(state,{orgId:o.id}),
   ...o.farms.flatMap(f=>model.approved(state,{orgId:o.id,farmId:f.id})),
  ]).filter(x=>x.senderId!==state.session);
  return <><Intro title="Demandes de liaison" caption="Les demandes sont enregistrées sur cet appareil. L’envoi vers d’autres téléphones n’est pas encore activé."/>
   <Section>À traiter en tant que PDG</Section>
   {incoming.length?incoming.map(row=><Tile key={row.id} title={sourceName(row)} detail={'Pour '+destination(row)}>
    <View style={ui.row}><Action label="Accepter" compact disabled={busy} onPress={()=>save(s=>model.decide(s,row.id,'accepted',at()),()=>setNotice('Liaison approuvée.'))}/>
    <Action label="Refuser" compact mode="outline" disabled={busy} onPress={()=>save(s=>model.decide(s,row.id,'refused',at()),()=>setNotice('Demande refusée.'))}/></View>
   </Tile>):<Text style={ui.muted}>Aucune demande à traiter.</Text>}
   <Section>Mes demandes</Section>
   {outgoing.length?outgoing.map(row=><Tile key={row.id} title={sourceName(row)} detail={destination(row)+' · '+status[row.status]}>
    {row.status==='pending'&&<Action compact mode="outline" label="Annuler la demande" disabled={busy} onPress={()=>save(s=>model.cancel(s,row.id,at()),()=>setNotice('Demande annulée.'))}/>}
   </Tile>):<Text style={ui.muted}>Aucune demande enregistrée.</Text>}
   {!!approvals.length&&<><Section>Liaisons reçues</Section>{approvals.map(row=><Tile key={row.id} title={sourceName(row)} detail={destination(row)+' · Approuvée'}/>)}</>}
   {err}{note}
  </>;
 }
 const kind=route.kind;
 const source=kind==='feed'?{storeId:route.storeId}:{orgId:route.orgId,farmId:route.farmId};
 const allowed=kind==='feed'?feed.mine(state).some(x=>x.id===source.storeId):inv.canEdit(state,source.orgId,source.farmId,'vet');
 if(!allowed)return <Intro title="Source de liaison indisponible"/>;
 const candidates=state.organisations.filter(o=>(a.memberOf(o,state.session)||o.published)&&(kind==='feed'||inv.enabled(o,'vet')));
 const own=model.outbox(state).filter(row=>row.kind===kind&&(kind==='feed'?row.source.storeId===source.storeId:row.source.orgId===source.orgId&&row.source.farmId===source.farmId));
 const existing=(orgId,farmId)=>own.find(row=>row.target.orgId===orgId&&(row.target.farmId??null)===(farmId??null)&&['pending','accepted'].includes(row.status));
 const action=(orgId,farmId)=>{
  const prior=existing(orgId,farmId);
  if(prior?.status==='accepted')return <Text style={ui.badge}>Liaison approuvée</Text>;
  if(prior)return <Action compact mode="outline" label="Annuler la demande" disabled={busy} onPress={()=>save(s=>model.cancel(s,prior.id,at()),()=>setNotice('Demande annulée.'))}/>;
  return <Action compact mode="outline" label="Demander la liaison" disabled={busy} onPress={()=>save(s=>model.request(s,{id:id(),kind,source,target:{orgId,farmId},at:at()}),()=>setNotice('Demande enregistrée pour le PDG destinataire.'))}/>;
 };
 return <><Intro title={kind==='feed'?'Lier le magasin':'Lier la pharmacie'} caption="Choisissez une entreprise ou une ferme accessible. Le PDG décide d’accepter ou de refuser la demande."/>
  {candidates.map(o=><View key={o.id} style={ui.box}>
   <Text style={ui.tileTitle}>{o.name}</Text>{action(o.id,null)}
   {o.farms.filter(f=>a.canFarm(o,state.session,f)&&(kind!=='vet'||o.id!==source.orgId||f.id!==source.farmId)).map(f=><Tile key={f.id} title={f.name}>{action(o.id,f.id)}</Tile>)}
  </View>)}
  {!candidates.length&&<Text style={ui.muted}>Aucune destination disponible sur cet appareil.</Text>}
  {err}{note}<Action mode="quiet" label="Voir les demandes" onPress={()=>go({name:'module-links'})}/>
 </>;
}
