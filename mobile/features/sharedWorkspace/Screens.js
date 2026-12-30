import React,{useEffect,useState,useRef} from 'react';
import {AppState,Alert,View} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {Text} from '../layout/AppText';
import {PeriodFields} from '../PeriodFields';
import {Intro,Field,Action,Tile,Section,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const {hasRight}=require('./grant.cjs');
const {validDate,rightFor}=require('./records.cjs');
const {collectPages}=require('../publicDirectory/alerts.cjs');
const {dailyTotals}=require('./totals.cjs');
const {normalizeMovement}=require('./stock-command.cjs');
const {heatingTotal}=require('../reports/model.cjs');
const periods=require('./period.cjs');
const id=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const kindTitle={report:'Rapports',sale:'Ventes',expense:'Dépenses manuelles',result:'Résultat'};
const right=kind=>kind==='result'?'band.result':rightFor(kind);
const blank=kind=>kind==='expense'?{date:today(),category:'misc',label:'',amount:''}:kind==='report'?{deaths:'',consumed:'',sacks:'',ration:'',heating:'',observations:'',products:[]}:{lines:[{id:id(),label:'',quantity:'',unitPrice:'',discount:'0'}]};
const text=v=>v==null?'':String(v);
export function RemoteMemberships({rows,go,localIds=[]}){
 return rows.filter(r=>r.status==='accepted'&&r.grant&&!localIds.includes(r.orgId)).map(r=><Tile key={r.id} title={r.companyName} detail={'Membre · '+r.grant.role} onPress={()=>go({name:'shared-company',orgId:r.orgId})}/>);
}
function useMembership(orgId){
 const services=cloudServices,[member,M]=useState(null),[err,E]=useState(''),[seq,S]=useState(0),uid=services?.auth.getCurrentUser()?.uid;
 useEffect(()=>services?.auth.subscribe(()=>S(n=>n+1)),[]);
 useEffect(()=>{
  let active=true,busy=false;M(null);E('');
  const load=async()=>{
   if(!active||busy||!uid)return;
   busy=true;try{const row=await services.joinRequests.mine(orgId);if(active&&services.auth.getCurrentUser()?.uid===uid){M(row);E('');}}
   catch(e){if(active){M(null);E(e.message);}}finally{busy=false;}
  };
  void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},6000);const sub=AppState.addEventListener('change',v=>{if(v==='active')void load();});
  return()=>{active=false;clearInterval(timer);sub.remove();};
 },[orgId,uid,services]);
 return {member:member?.requesterUid===uid?member:null,error:err,uid};
}
function useBandStatus(route,uid){
 const [status,S]=useState(null),[error,E]=useState('');
 useEffect(()=>{
  let active=true,busy=false;S(null);E('');
  if(!uid||!route.orgId||!route.farmId||!route.bandId)return;
  async function load(){
   if(!active||busy)return;busy=true;
   try{const value=await cloudServices.sharedRecords.getBandStatus({orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},uid);if(active){S(value);E('');}}
   catch(e){if(active){S(null);E(e.message);}}finally{busy=false;}
  }
  void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},6000);
  return()=>{active=false;clearInterval(timer);};
 },[uid,route.orgId,route.farmId,route.bandId]);
 return {status,error};
}
export default function SharedScreens({route,go,back}){
 const {member,error,uid}=useMembership(route.orgId);
 const bandStatus=useBandStatus(route,uid);
 const grant=member?.status==='accepted'?member.grant:null;
 const farm=grant?.farms?.[route.farmId],band=farm?.bands?.[route.bandId];
 if(!grant)return <Intro title={!uid?'Connexion enregistrée indisponible':member?'Accès indisponible':'Vérification de l’accès…'} caption={error||'Cet espace partagé exige uniquement une session associée et des droits actifs.'}/>;
 if(route.name==='shared-company')return <><Intro kicker="Entreprise partagée" title={member.companyName} caption={'Rôle : '+grant.role}/><Section>Fermes accessibles</Section>
  {Object.entries(grant.farms).map(([fid,f])=><Tile key={fid} title={f.name} onPress={()=>go({name:'shared-farm',orgId:route.orgId,farmId:fid})}/>)}
  {!Object.keys(grant.farms).length?<Text style={ui.muted}>Vous êtes membre. Aucune ferme n’a encore été attribuée.</Text>:null}</>;
 if(!farm)return <Intro title="Ferme non autorisée"/>;
 if(route.name==='shared-farm')return <><Intro title={farm.name} kicker={member.companyName}/><Section>Bandes accessibles</Section>
  {Object.entries(farm.bands).map(([bid,b])=><Tile key={bid} title={b.name} onPress={()=>go({...route,name:'shared-band',bandId:bid})}/>)}
  {!Object.keys(farm.bands).length?<Text style={ui.muted}>Aucune bande attribuée.</Text>:null}
  {grant.rights.includes('farm.inventory.view')?<><Section>Stocks de la ferme</Section><Tile title="Magasin" onPress={()=>go({...route,name:'shared-inventory',stockKind:'feed'})}/><Tile title="Pharmacie" onPress={()=>go({...route,name:'shared-inventory',stockKind:'vet'})}/></>:null}</>;
 if(route.name==='shared-inventory')return grant.rights.includes('farm.inventory.view')?<SharedInventory uid={uid} route={route} title={farm.name} writable={grant.rights.includes('farm.inventory.manage')} go={go}/>:<Intro title="Accès au stock non autorisé"/>;
 if(route.name==='shared-stock-movement')return grant.rights.includes('farm.inventory.manage')?<StockMovement uid={uid} route={route} title={farm.name}/>:<Intro title="Saisie de stock non autorisée"/>;
 if(route.name==='shared-stock-history')return grant.rights.includes('farm.inventory.manage')?<StockHistory uid={uid} route={route} title={farm.name}/>:<Intro title="Historique de stock non autorisé"/>;

 if(!band)return <Intro title="Bande non autorisée"/>;
 if(bandStatus.status==='removed')return <Intro title="Bande retirée" caption="La bande a été placée dans la corbeille par le PDG."/>;
 if(!bandStatus.status)return <Intro title="Vérification de la bande…" caption={bandStatus.error||'Le statut doit être confirmé par le PDG.'}/>;
 if(route.name==='shared-band')return <><Intro title={band.name} kicker={farm.name} caption={bandStatus.status==='archived'?'Archivée · Consultation uniquement':undefined}/>{Object.entries(kindTitle).filter(([k])=>hasRight(grant,route.farmId,route.bandId,right(k))).map(([k,t])=><Tile key={k} title={k==='expense'?'Dépenses':t} onPress={()=>go({...route,name:k==='result'?'shared-result':k==='expense'?'shared-expense-hub':'shared-period',kind:k})}/>)}</>;
 if(!hasRight(grant,route.farmId,route.bandId,right(route.kind)))return <Intro title="Droit de consultation absent"/>;
 if(route.name==='shared-result')return <Result uid={uid} route={route} title={band.name}/>;
 if(route.name==='shared-period')return <SharedPeriod uid={uid} route={route} band={band} go={go}/>;
 const writable=bandStatus.status==='active'&&hasRight(grant,route.farmId,route.bandId,right(route.kind)+'.write');
 if(route.name==='shared-expense-hub'||route.name==='shared-expense-costs')return <CostOverview uid={uid} route={route} title={band.name} go={go}/>;
 if(route.name==='shared-expenses')return <ExpenseList uid={uid} route={route} title={band.name} writable={writable} go={go}/>;
 return <Entry key={[uid,route.orgId,route.farmId,route.bandId,route.kind,route.date,writable,route.period?.start,route.period?.end].join('/')} uid={uid} route={route} writable={writable} title={band.name} band={band} back={back} go={go}/>;
}


// Same calendar component as the PDG's reports and sales screens.
// Mark only dates actually confirmed in the scoped online journal.
function SharedPeriod({uid,route,band,go}){
 const first=today()<band.arrivalDate?band.arrivalDate:today(),[start,S]=useState(first),[end,F]=useState(first);
 const [open,O]=useState(false),[existing,X]=useState({}),[loading,L]=useState(false),[error,E]=useState(''),[partial,P]=useState(false);
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId};
 useEffect(()=>{
  if(!open)return;
  let alive=true,busy=false;
  async function load(){if(busy||!alive)return;busy=true;L(true);E('');
   try{let invalid=false;const rows=await collectPages(async cursor=>{const page=await cloudServices.sharedRecords.list(scope,route.kind,cursor,uid);if(page.invalid?.length)invalid=true;return page;});if(alive){X(periods.recordedDates(rows));P(invalid);}}
   catch(e){if(alive){P(true);E(e.message||'Historique indisponible.');}}
   finally{busy=false;if(alive)L(false);}
  }
  void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},15000);
  return()=>{alive=false;clearInterval(timer);};
 },[open,uid,route.orgId,route.farmId,route.bandId,route.kind]);
 const openDays=(a,z)=>{try{const period=periods.selectedPeriod(band,a,z);go({...route,name:'shared-entry',date:period.start,period});}catch(e){E(e.message);}};
 let selected;try{selected=periods.selectedPeriod(band,start,end);}catch{}
 return <><Intro title={kindTitle[route.kind]} kicker={band.name}/>
 <Action label="Aujourd’hui" disabled={today()<band.arrivalDate} onPress={()=>openDays(today(),today())}/>
 <Action mode="outline" label={open?'Fermer le calendrier':'Choisir une période'} onPress={()=>O(v=>!v)}/>
 {open?<><Text style={ui.muted}>{loading?'Chargement des jours renseignés…':'● Date déjà enregistrée en ligne.'}</Text>
 {(partial||error)?<Text style={ui.note}>Historique incomplet. Ouvrez une date pour vérifier son contenu avant modification.</Text>:null}
 <PeriodFields b={band} start={start} end={end} setStart={S} setEnd={F} existing={existing}/>
 <Action label={selected?'Ouvrir '+selected.count+' jour'+(selected.count===1?'':'s'):'Ouvrir la période'} disabled={!selected} onPress={()=>openDays(start,end)}/></>:null}
 {error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null}</>;
}

function SharedInventory({uid,route,title,writable,go}){
 const [stock,S]=useState(null),[err,E]=useState(''),[query,Q]=useState(''),[loading,L]=useState(true);
 useEffect(()=>{
  let active=true,busy=false;
  async function load(){
   if(!active||busy)return;busy=true;L(true);
   try{const result=await cloudServices.sharedRecords.getFarmStock({orgId:route.orgId,farmId:route.farmId},uid);if(active){S(result);E('');}}
   catch(e){if(active){S(null);E(e.message);}}finally{busy=false;if(active)L(false);}
  }
  void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},15000);
  return()=>{active=false;clearInterval(timer);};
 },[uid,route.orgId,route.farmId]);
 const data=stock?.[route.stockKind],fmt=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(n);
 return <><Intro title={route.stockKind==='feed'?'Magasin':'Pharmacie'} kicker={title} caption={writable?'Choisissez un article pour déclarer un mouvement.':'Consultation du stock déclaré par la ferme.'}/>
 {writable?<Action mode="outline" label="Déclarations de stock" onPress={()=>go({...route,name:'shared-stock-history'})}/>:null}
 {data?.enabled?<><Field label="Rechercher un article" value={query} onChangeText={Q}/>
 {data.items.filter(r=>r.name.toLowerCase().includes(query.toLowerCase())).map(r=><Tile key={r.id} title={r.name} detail={fmt(r.stockMilli/1000)+' '+r.unit+(['sac','flacon','boîte','sachet','dose','unité'].includes(r.unit)&&Math.abs(r.stockMilli)>1000?'s':'')+(r.stockMilli<0?' · Écart déclaré':'')+(r.price!==null?' · '+fmt(r.price)+' FCFA / '+r.unit:r.priceRate?' · '+r.priceRate+' FCFA / '+r.unit:'')} onPress={writable?()=>go({...route,name:'shared-stock-movement',itemId:r.id,itemName:r.name,unit:r.unit}):undefined}/>)}
 {!data.items.length?<Text style={ui.muted}>Aucun article enregistré.</Text>:null}</>:<Text style={ui.muted}>{err|| (loading?'Chargement…':data?'Module désactivé pour cette ferme.':'Le PDG doit synchroniser le stock.')}</Text>}
 {stock?.updatedAt?<Text style={ui.muted}>Dernière publication : {new Date(stock.updatedAt).toLocaleString('fr-FR')}.</Text>:null}</>;
}
const commandStatus={pending:'En attente d’intégration',applied:'Intégré au stock',needs_review:'À vérifier par le PDG'};
function StockMovement({uid,route,title}){
 const scope={orgId:route.orgId,farmId:route.farmId},key='frammanager.stock.draft.'+[uid,route.orgId,route.farmId,route.stockKind,route.itemId].join('.');
 const blankForm=()=>({id:id(),payload:{kind:route.stockKind,itemId:route.itemId,unit:route.unit,direction:'out',date:today(),quantity:'',reason:''}});
 const [draft,D]=useState(null),[row,R]=useState(null),[err,E]=useState(''),[busy,B]=useState(false);
 const working=useRef(null),tail=useRef(Promise.resolve()),alive=useRef(true),lock=useRef(false);
 function persist(next){
  working.current=next;D(next);
  const task=tail.current.catch(()=>{}).then(()=>Storage.setItem(key,JSON.stringify(next)));tail.current=task;
  task.catch(()=>{if(alive.current)E('Brouillon non confirmé. Réessayez.');});return task;
 }
 useEffect(()=>{alive.current=true;(async()=>{try{const raw=await Storage.getItem(key);if(!alive.current)return;const next=raw?JSON.parse(raw):blankForm();working.current=next;D(next);}catch(e){if(alive.current)E('Impossible de récupérer le brouillon.');}})();return()=>{alive.current=false;};},[key]);
 useEffect(()=>{if(!row||row.status!=='pending')return;let active=true;const timer=setInterval(async()=>{if(!active||AppState.currentState!=='active')return;try{const result=await cloudServices.sharedRecords.getStockCommand(scope,row.id,uid);if(active&&result)R(result);}catch{}},6000);return()=>{active=false;clearInterval(timer);};},[row?.id,row?.status]);
 function set(k,v){if(!lock.current&&working.current&&!working.current.attempted)void persist({...working.current,payload:{...working.current.payload,[k]:v}}).catch(()=>{});}
 async function submit(){
  if(lock.current||!working.current)return;lock.current=true;B(true);E('');
  try{
   normalizeMovement(working.current.payload);
   const next={...working.current,attempted:true};await persist(next);
   const confirmed=await cloudServices.sharedRecords.submitStockCommand(scope,next.id,next.payload,uid);
   await tail.current;await Storage.removeItem(key);
   if(alive.current)R(confirmed);
  }catch(e){
   if(working.current?.attempted){
    try{
     const confirmed=await cloudServices.sharedRecords.getStockCommand(scope,working.current.id,uid);
     if(confirmed&&confirmed.writerUid===uid&&JSON.stringify(confirmed.payload)===JSON.stringify(normalizeMovement(working.current.payload))){await Storage.removeItem(key);if(alive.current){R(confirmed);E('');}return;}
     if(!confirmed)await persist({...working.current,attempted:false});
    }catch{}
   }
   if(alive.current)E(e.message);
  }finally{lock.current=false;if(alive.current)B(false);}
 }
 if(!draft)return <Intro title="Déclarer un mouvement" caption={err||'Chargement du brouillon…'}/>;
 return <><Intro title={route.itemName} kicker={title} caption="Déclarez la quantité réelle, même si le stock calculé semble insuffisant."/>
 {row?<><Tile tint title={commandStatus[row.status]} detail={row.message||'Déclaration enregistrée en ligne. Le PDG doit encore la recevoir.'}/>
 <Tile title={row.payload.direction==='in'?'Entrée':'Sortie'} detail={String(row.payload.quantityMilli/1000)+' '+row.payload.unit+' · '+row.payload.date}/>
 <Action mode="outline" label="Déclarer un autre mouvement" onPress={()=>{R(null);E('');void persist(blankForm()).catch(()=>{});}}/></>:<>
 {draft.attempted?<Text style={ui.note}>Transmission à vérifier. La déclaration reste intacte pour éviter un doublon.</Text>:null}<Section>Type de mouvement</Section><View style={ui.pair}><Action mode={draft.payload.direction==='in'?'primary':'outline'} label="Entrée" onPress={()=>set('direction','in')}/><Action mode={draft.payload.direction==='out'?'primary':'outline'} label="Sortie" onPress={()=>set('direction','out')}/></View>
 <Field label="Date du mouvement" value={draft.payload.date} onChangeText={v=>set('date',v)} />
 <Field label={'Quantité ('+route.unit+')'} value={draft.payload.quantity} onChangeText={v=>set('quantity',v)} keyboardType="decimal-pad"/>
 <Field label="Motif du mouvement" value={draft.payload.reason} onChangeText={v=>set('reason',v)} maxLength={140}/>
 {err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}
 <Action label={busy?'Transmission…':draft.attempted?'Vérifier et réessayer':'Enregistrer la déclaration'} disabled={busy} onPress={submit}/></>}
 </>;
}
export function StockHistory({uid,route,title}){
 const scope={orgId:route.orgId,farmId:route.farmId},[rows,R]=useState([]),[stock,S]=useState(null),[err,E]=useState(''),[busy,B]=useState(false),[next,N]=useState(null),running=useRef(false),active=useRef(true),cursor=useRef(null);
 async function load(more=false){
  if(running.current)return;running.current=true;B(true);
  try{const page=await cloudServices.sharedRecords.listStockCommands(scope,uid,{after:more?cursor.current:null});const inventory=await cloudServices.sharedRecords.getFarmStock(scope,uid).catch(()=>null);if(active.current){S(inventory);R(old=>more?[...new Map([...old,...page.items].map(x=>[x.id,x])).values()]:page.items);cursor.current=page.next;N(page.next);E(page.invalid.length?'Certaines déclarations nécessitent une vérification.':'');}}
  catch(e){if(active.current)E(e.message);}finally{running.current=false;if(active.current)B(false);}
 }
 useEffect(()=>{active.current=true;void load();const timer=setInterval(()=>{if(!cursor.current&&AppState.currentState==='active')void load();},12000);return()=>{active.current=false;clearInterval(timer);};},[]);
 return <><Intro title="Déclarations de stock" kicker={title} caption="Les mouvements transmis restent traçables."/>
 {rows.filter(r=>!route.stockKind||r.payload.kind===route.stockKind).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(r=><Tile key={r.id} title={(stock?.[r.payload.kind]?.items.find(i=>i.id===r.payload.itemId)?.name??r.payload.itemId)+' · '+(r.payload.direction==='in'?'Entrée':'Sortie')+' '+r.payload.quantityMilli/1000+' '+r.payload.unit} detail={r.payload.date+' · '+r.payload.reason+' · '+commandStatus[r.status]+(r.message?' · '+r.message:'')}/>)}
 {err?<Text style={ui.error}>{err}</Text>:null}
 {!rows.length&&!busy?<Text style={ui.muted}>Aucune déclaration.</Text>:null}
 {next?<Action mode="outline" label="Afficher la suite" disabled={busy} onPress={()=>load(true)}/>:null}
 <Action mode="quiet" label="Actualiser" disabled={busy} onPress={()=>load()}/></>;
}
function CostOverview({uid,route,title,go}){
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},[summary,S]=useState(null),[error,E]=useState('');
 useEffect(()=>{
  let active=true,busy=false;
  async function load(){if(!active||busy)return;busy=true;try{const value=await cloudServices.sharedRecords.getBandCosts(scope,uid);if(active){S(value);E('');}}catch(e){if(active){S(null);E(e.message);}}finally{busy=false;}}
  void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},15000);
  return()=>{active=false;clearInterval(timer);};
 },[uid,route.orgId,route.farmId,route.bandId]);
 const fmt=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(n),cash=n=>fmt(n)+' FCFA';
 const groups={feed:'Coût de l’aliment',vet:'Produits vétérinaires',heating:'Chauffage'};
 if(route.name==='shared-expense-hub')return <><Intro title="Dépenses" kicker={title} caption="Charges valorisées d’après les écritures de la bande."/>
 {summary?<><Tile tint title="Total des charges" detail={cash(summary.total)}/>{summary.missing>0?<Text style={ui.note}>{summary.missing} charge(s) à valoriser, non comprises dans le total.</Text>:null}
 <Tile title="Charges initiales et corrections" detail={cash(summary.initial)}/></>:<Text style={ui.muted}>{error||'Résumé en cours de synchronisation.'}</Text>}
 {Object.entries(groups).map(([k,label])=><Tile key={k} title={label} detail={summary?cash(summary[k].reduce((n,x)=>n+x.amount,0)):undefined} onPress={()=>go({...route,name:'shared-expense-costs',costKind:k})}/>)}
 <Tile title="Dépenses manuelles" detail={summary?cash(summary.manual):undefined} onPress={()=>go({...route,name:'shared-expenses'})}/></>;
 const kind=route.costKind,rows=summary?.[kind]??[];
 return <><Intro title={groups[kind]} kicker={title} caption="Détails regroupés, sans répétition quotidienne."/>
 {summary?<><Tile tint title="Total valorisé" detail={cash(rows.reduce((n,x)=>n+x.amount,0))}/>
 {kind==='feed'?rows.map((r,i)=><View key={i} style={ui.box}><Text style={ui.tileTitle}>{r.age} · {r.formula}</Text><Text style={ui.muted}>{r.from} au {r.to} · {r.days} jour(s)</Text><Text>{fmt(r.quantity)} sacs · {r.price===null?'Prix à compléter':cash(r.price)+' / sac'}{r.code!==null?' · Tarif '+r.code:''}</Text><Text style={ui.metricVal}>{cash(r.amount)}</Text>{r.missingQuantity>0?<Text style={ui.note}>{fmt(r.missingQuantity)} sacs à valoriser</Text>:null}</View>):kind==='vet'?rows.map((r,i)=><Tile key={i} title={r.label} detail={cash(r.amount)+(r.missingCount?' · '+r.missingCount+' saisie(s) sans prix':'')}/>):rows.map((r,i)=><Tile key={i} title={r.label} detail={cash(r.amount)+' · '+r.days+' jour(s)'}/>)}
 {!rows.length?<Text style={ui.muted}>Aucune charge enregistrée dans cette rubrique.</Text>:null}</>:<Text style={ui.muted}>{error||'Résumé en cours de synchronisation.'}</Text>}</>;
}
function Result({uid,route,title}){
 const [value,V]=useState(null),[error,E]=useState(''),[loading,L]=useState(true),busy=useRef(false),alive=useRef(true);
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId};
 async function load(){
  if(busy.current)return;busy.current=true;L(true);
  try{const result=await cloudServices.sharedRecords.getResult(scope,uid);if(alive.current){V(result);E('');}}
  catch(e){if(alive.current){V(null);E(e.message);}}
  finally{busy.current=false;if(alive.current)L(false);}
 }
 useEffect(()=>{alive.current=true;void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},12000);return()=>{alive.current=false;clearInterval(timer);};},[uid,route.orgId,route.farmId,route.bandId]);
 const fmt=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(n);
 const cash=n=>fmt(n)+' FCFA';
 return <><Intro title="Résultat de la bande" kicker={title} caption="Bilan calculé depuis les écritures du PDG. Consultation uniquement."/>
 {value?<><Tile tint title={value.balance<0?'Perte':'Bénéfice'} detail={cash(value.balance)+(value.provisional?' · Provisoire':' · Final')}/>
 <View style={ui.pair}><View style={ui.fill}><Tile title="Ventes" detail={cash(value.sales)}/></View><View style={ui.fill}><Tile title="Charges" detail={cash(value.charges)}/></View></View>
 <Section>Indicateurs</Section>
 {[[['Sujets reçus',value.received],['Quantité actuelle',value.live]],[['Mortalités',value.deaths],['Aliment (sacs)',value.sacks]],[['Poulets consommés',value.consumed],['Charges non valorisées',value.unpriced]]].map((row,i)=><View key={i} style={ui.pair}>{row.map(([label,n])=><View key={label} style={ui.fill}><Tile title={label} detail={fmt(n)}/></View>)}</View>)}
 <Text style={ui.muted}>Dernière publication : {value.updatedAt?new Date(value.updatedAt).toLocaleString('fr-FR'):'non datée'}.</Text></>:<Text style={ui.muted}>{error|| (loading?'Chargement…':'Le PDG doit encore synchroniser le bilan.')}</Text>}
 <Action mode="outline" label="Actualiser" disabled={loading} onPress={load}/></>;
}
const expenseCategories={misc:'Autre dépense',heating:'Chauffage',feedManual:'Achat d’aliment'};
const draftPrefix=(uid,scope,kind='expense')=>'frammanager.shared.draft.'+[uid,scope.orgId,scope.farmId,scope.bandId,kind].join('.');
function ExpenseList({uid,route,title,writable,go}){
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId};
 const [rows,R]=useState([]),[next,N]=useState(null),[err,E]=useState(''),[busy,B]=useState(false),[pending,P]=useState(null);
 const busyRef=useRef(false),alive=useRef(true),cursor=useRef(null);
 const pointer=draftPrefix(uid,scope)+'.last-new';
 const open=key=>go({...route,name:'shared-entry',date:key});
 async function load(more=false){
  if(busyRef.current)return;busyRef.current=true;B(true);E('');
  try{
   const page=await cloudServices.sharedRecords.list(scope,'expense',more?cursor.current:null,uid);
   const draftId=await Storage.getItem(pointer),draft=draftId?await Storage.getItem(draftPrefix(uid,scope)+'.'+draftId):null;
   if(alive.current){R(old=>more?[...new Map([...old,...page.items].map(r=>[r.date,r])).values()]:page.items);cursor.current=page.next;N(page.next);P(draft?draftId:null);if(page.invalid?.length)E('Certaines déclarations non conformes sont isolées.');}
  }catch(e){if(alive.current)E(e.message);}finally{busyRef.current=false;if(alive.current)B(false);}
 }
 useEffect(()=>{alive.current=true;void load();const timer=setInterval(()=>{if(!cursor.current&&AppState.currentState==='active')void load();},6000);return()=>{alive.current=false;clearInterval(timer);};},[]);
 async function create(){try{const key=pending??id();await Storage.setItem(pointer,key);open(key);}catch(e){E('Impossible de préparer le brouillon.');}}
 return <><Intro title="Dépenses manuelles" kicker={title} caption="Dépenses partagées autorisées. Les charges issues des rapports restent dans leurs rubriques."/>
 {writable?<Action label={pending?'Reprendre la dépense en brouillon':'＋ Nouvelle dépense'} onPress={create}/>:null}
 {rows.filter(r=>!r.payload.deleted).sort((a,b)=>b.payload.date.localeCompare(a.payload.date)).map(r=><Tile key={r.date} title={r.payload.label} detail={r.payload.date+' · '+r.payload.amount+' FCFA'} onPress={()=>open(r.date)}/>)}
 {err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}
 {next?<Action mode="outline" label="Afficher la suite" disabled={busy} onPress={()=>load(true)}/>:null}
 <Action mode="quiet" label="Actualiser" disabled={busy} onPress={()=>load()}/></>;
}
function Entry({uid,route,writable,title,band,back,go}){
 const {kind,date}=route,scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId};
 const [draft,D]=useState(null),[record,R]=useState(null),[busy,B]=useState(false),[msg,M]=useState(''),[err,E]=useState(''),[catalog,C]=useState([]),[catalogIndex,CI]=useState(null),[search,Q]=useState(''),[history,H]=useState(null),[historyPartial,HP]=useState(false);
 const prefix=periods.draftPrefix(uid,scope,kind),key=periods.dateKey(prefix,date);
 const moves=kind==='expense'?null:periods.dayMoves(band,route.period,date);
 const working=useRef(null),tail=useRef(Promise.resolve()),alive=useRef(true),lock=useRef(false),dirty=useRef(false),historyBusy=useRef(false),loadBusy=useRef(false);
 function persist(next){working.current=next;D(next);const task=tail.current.catch(()=>{}).then(()=>Storage.setItem(key,JSON.stringify(next)));tail.current=task;task.catch(()=>{if(alive.current)E('Le brouillon local n’a pas été confirmé. Réessayez avant de quitter.');});return task;}
 async function refreshHistory(){
  if(kind==='expense'||historyBusy.current)return;historyBusy.current=true;
  try{let partial=false;const rows=await collectPages(async cursor=>{const page=await cloudServices.sharedRecords.list(scope,kind,cursor,uid);if(page.invalid?.length)partial=true;return page;});if(alive.current){let combined=rows;if(writable){try{const local=await periods.scopedDrafts(Storage,prefix,band.arrivalDate,date);const byDate=new Map(rows.map(r=>[r.date,r]));for(const r of local.valid)if(periods.shouldSend(kind,r.draft))byDate.set(r.date,{kind,date:r.date,payload:r.draft.payload});combined=[...byDate.values()];partial=partial||local.invalid.length>0;}catch{partial=true;}}if(alive.current){H(combined);HP(partial);}}}catch{if(alive.current)HP(true);}
  if(kind==='report')try{const choices=await cloudServices.sharedRecords.getCatalog(scope,uid);if(alive.current)C(choices);}catch{}
  historyBusy.current=false;
 }
 async function load(){
  if(loadBusy.current)return;loadBusy.current=true;
  try{
   const stored=await Storage.getItem(key),pending=stored?JSON.parse(stored):null;
   const row=await cloudServices.sharedRecords.get(scope,kind,date,uid);
   if(!alive.current||lock.current)return;
   R(row);
   if(dirty.current&&working.current)return;
   if(pending&&writable){dirty.current=true;working.current=pending;D(pending);M('Brouillon conservé sur cet appareil.');}
   else{const next=periods.refreshedDraft(working.current,row,()=>blank(kind),id);if(next!==working.current){working.current=next;D(next);}}
  }catch(e){if(alive.current)E(e.message);}finally{loadBusy.current=false;}
 }
 useEffect(()=>{alive.current=true;void load();void refreshHistory();const timer=setInterval(()=>{if(!lock.current&&!dirty.current&&AppState.currentState==='active')void load();},6000);const historyTimer=setInterval(()=>{if(AppState.currentState==='active')void refreshHistory();},30000);return()=>{alive.current=false;clearInterval(timer);clearInterval(historyTimer);};},[]);
 function change(payload){if(writable&&!lock.current&&working.current){dirty.current=true;void persist({...working.current,payload}).catch(()=>{});}}
 async function save(deleted=false){
  if(lock.current||!writable||!working.current)return;lock.current=true;B(true);E('');M('');
  const pending=deleted?{...working.current,payload:{...working.current.payload,deleted:true}}:working.current;
  try{
   await persist(pending);
   const row=await cloudServices.sharedRecords.save(scope,kind,date,pending.payload,pending.mutationId,pending.baseRevision,uid);
   await tail.current;
   await Storage.removeItem(key);
   if(kind==='expense'&&deleted){if(alive.current)back();return;}
   if(alive.current){dirty.current=false;R(row);const next={payload:row.payload,baseRevision:row.revision,mutationId:id()};working.current=next;D(next);M('Enregistré en ligne et relu depuis Firebase.');void refreshHistory();}
  }catch(e){if(alive.current){E(e.message);if(e.code==='conflict'&&e.record)R(e.record);}}
  finally{lock.current=false;if(alive.current)B(false);}
 }

 async function moveDay(next){
  if(!next||lock.current)return;
  lock.current=true;B(true);E('');
  try{await tail.current;if(alive.current)go({...route,date:next,period:moves.period},{replace:true});}
  catch{if(alive.current)E('Le brouillon n’a pas été enregistré. Réessayez avant de changer de jour.');}
  finally{lock.current=false;if(alive.current)B(false);}
 }
 async function saveAll(){
  if(lock.current||!writable||!moves||!working.current)return;
  lock.current=true;B(true);E('');M('');
  try{
   if(dirty.current)await persist(working.current);await tail.current;
   const result=await periods.savePeriodDrafts({storage:Storage,api:cloudServices.sharedRecords,scope,uid,kind,band,period:moves.period,alive:()=>alive.current});
   if(!alive.current)return;
   const current=result.saved.find(r=>r.date===date);
   if(current){dirty.current=false;R(current);const next={payload:current.payload,baseRevision:current.revision,mutationId:id()};working.current=next;D(next);}
   const conflict=result.failed.find(x=>x.date===date&&x.record);if(conflict)R(conflict.record);
   M(result.saved.length+' jour(s) enregistré(s) et relu(s) en ligne.'+(result.empty.length?' '+result.empty.length+' brouillon(s) vide(s) conservé(s).':''));
   if(result.failed.length)E(result.failed.map(r=>r.date+' : '+r.message).join('\n'));
   void refreshHistory();
  }catch(e){if(alive.current)E(e.message);}
  finally{lock.current=false;if(alive.current)B(false);}
 }
 if(!draft)return <Intro title={kindTitle[kind]} caption={err||'Chargement de la journée…'}/>;
 const payload=draft.payload;
 const totals=history&&kind!=='expense'?dailyTotals(history,kind,date,payload):null;
 const set=(k,v)=>change({...payload,[k]:v});
 const field=(label,k,keyboardType)=>writable?<Field key={k} label={label} value={text(payload[k])} onChangeText={v=>set(k,v)} keyboardType={keyboardType}/>:<Tile key={k} title={label} detail={text(payload[k])||'Non renseigné'}/>;
 return <><Intro title={kindTitle[kind]} kicker={title} caption={(kind==='expense'?(payload.date??''):date)+(writable?' · Saisie partagée':' · Consultation')}/>
 {moves?.period.count>1?<><View style={ui.pair}><Action compact mode="quiet" label="‹ Jour précédent" disabled={busy||!moves.previous} onPress={()=>moveDay(moves.previous)}/><Action compact mode="quiet" label="Jour suivant ›" disabled={busy||!moves.next} onPress={()=>moveDay(moves.next)}/></View><Text style={ui.note}>Jour {moves.number} · {moves.index} sur {moves.period.count}</Text></>:null}
 {record?<Text style={ui.muted}>Version en ligne : {record.revision}</Text>:null}
 {kind==='expense'?<>
  {field('Date de la dépense','date')}{field('Libellé de la dépense','label')}{field('Montant (FCFA)','amount','number-pad')}
  {writable&&!record?<><Section>Catégorie</Section>{Object.entries(expenseCategories).filter(([k])=>k!=='feedManual'||band?.feedCostMode==='manual').map(([k,t])=><Tile key={k} title={(payload.category===k?'✓ ':'')+t} onPress={()=>set('category',k)}/>)}</>:<Tile title='Catégorie' detail={expenseCategories[payload.category]??payload.category}/>}
 </>:kind==='report'?<>
  <View style={ui.pair}><View style={ui.fill}>{field('Mortalités','deaths','number-pad')}</View><View style={ui.fill}><Tile title="Cumul mortalités" detail={totals?String(totals.deaths):'En attente'}/></View></View>
  {field('Poulets consommés','consumed','number-pad')}
  <View style={ui.pair}><View style={ui.fill}>{field('Aliment consommé (sacs)','sacks','decimal-pad')}</View><View style={ui.fill}><Tile title="Cumul sacs" detail={totals?String(totals.sacks):'En attente'}/></View></View>
  {(historyPartial||totals?.partial)?<Text style={ui.muted}>Cumul partiel, données manquantes ou non conformes.</Text>:null}
  <Section>Chauffage</Section>
  {writable?<><View style={ui.pair}>{['Bois','Charbon','Gaz'].map(type=><Action key={type} compact mode={payload.fuel?.type===type?'primary':'outline'} label={type} onPress={()=>change({...payload,heating:null,fuel:{type,quantity:'',price:''}})}/>)}</View>{payload.fuel?.type?<><Field label="Quantité de chauffage" keyboardType="decimal-pad" value={text(payload.fuel.quantity)} onChangeText={v=>set('fuel',{...payload.fuel,quantity:v})}/><Field label="Prix unitaire du chauffage" keyboardType="number-pad" value={text(payload.fuel.price)} onChangeText={v=>set('fuel',{...payload.fuel,price:v})}/><Tile title="Montant total du jour" detail={heatingTotal(payload)===null?'À compléter':heatingTotal(payload)+' FCFA'}/><Action compact mode="quiet" label="Retirer le détail du chauffage" onPress={()=>change({...payload,fuel:null,heating:null})}/></>:field('Chauffage (FCFA)','heating','number-pad')}</>:<Tile title={payload.fuel?.type??'Chauffage'} detail={heatingTotal(payload)===null?'Non renseigné':heatingTotal(payload)+' FCFA'}/>}
  {field('Observations','observations')}
  {(payload.products??[]).map((p,i)=>writable?<View key={p.id??i} style={ui.box}>{catalog.length?<Action compact mode="outline" label="Choisir dans la pharmacie" onPress={()=>{CI(catalogIndex===i?null:i);Q('');}}/>:null}
   {catalogIndex===i?<><Field label="Rechercher un produit" value={search} onChangeText={Q}/>{catalog.filter(v=>v.name.toLowerCase().includes(search.toLowerCase())).slice(0,8).map((v,index)=><Tile key={v.catalogId??index} title={v.name} detail={v.unit??'Choisir g ou ml'} onPress={()=>{set('products',payload.products.map((x,n)=>n===i?{...x,name:v.name,catalogId:v.catalogId,unit:v.unit??x.unit??'g',quantity:v.unit&&x.unit&&v.unit!==x.unit?'':x.quantity,price:null,priceBasis:undefined}:x));CI(null);}}/>)}</>:null}
   <Field label={'Produit vétérinaire '+(i+1)} value={p.name??''} onChangeText={v=>set('products',payload.products.map((x,n)=>n===i?{...x,name:v,catalogId:undefined,price:null,priceBasis:undefined}:x))}/><Field label='Quantité consommée' value={text(p.quantity)} keyboardType='decimal-pad' onChangeText={v=>set('products',payload.products.map((x,n)=>n===i?{...x,quantity:v}:x))}/><View style={ui.pair}>{['g','ml'].map(unit=><Action key={unit} compact mode={p.unit===unit?'primary':'outline'} label={unit} onPress={()=>set('products',payload.products.map((x,n)=>n===i&&x.unit!==unit?{...x,unit,quantity:'',catalogId:undefined,price:null,priceBasis:undefined}:x))}/>)}</View><Action mode='quiet' label='Retirer le produit' onPress={()=>set('products',payload.products.filter((_,n)=>n!==i))}/></View>:<Tile key={p.id??i} title={p.name} detail={text(p.quantity)+' '+(p.unit??'')}/>)}
  {writable?<Action mode='outline' label='Ajouter un produit vétérinaire' onPress={()=>set('products',[...(payload.products??[]),{id:id(),name:'',quantity:'',unit:'g',price:null}])}/>:null}
 </>:<>
  {totals?<Tile title="Cumul des ventes" detail={totals.quantity+' sujets · '+totals.net+' FCFA'}/>:<Text style={ui.muted}>Cumul en cours de chargement…</Text>}
  {payload.lines.map((line,i)=><View key={line.id} style={ui.box}>
    {writable?['label','quantity','unitPrice','discount'].map((k,j)=><Field key={k} label={['Client / libellé','Quantité','Prix unitaire','Remise'][j]} keyboardType={j?'number-pad':undefined} value={text(line[k])} onChangeText={v=>set('lines',payload.lines.map((l,n)=>n===i?{...l,[k]:v}:l))}/>):<Tile title={line.label} detail={line.quantity+' · '+line.net+' FCFA'}/>}
   {writable&&payload.lines.length>1?<Action mode="quiet" label="Retirer cette ligne" onPress={()=>set('lines',payload.lines.filter((_,n)=>n!==i))}/>:null}
  </View>)}
  {writable?<Action mode="outline" label="Ajouter une ligne" onPress={()=>set('lines',[...payload.lines,{id:id(),label:'',quantity:'',unitPrice:'',discount:'0'}])}/>:null}
 </>}
 {err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}{msg?<Text style={ui.note}>{msg}</Text>:null}
 {writable?<Action label={busy?'Enregistrement…':kind==='expense'?'Enregistrer la dépense':moves?.period.count>1?'Tout enregistrer':'Enregistrer la journée'} disabled={busy||kind==='expense'&&(!validDate(payload.date)||payload.date<band.arrivalDate||payload.deleted===true)} onPress={()=>moves?.period.count>1?saveAll():save()}/>:null}
 {writable&&kind==='expense'&&record&&!record.payload.deleted?<Action mode='danger' label='Supprimer la dépense' disabled={busy} onPress={()=>Alert.alert('Supprimer cette dépense ?', 'La version précédente reste dans l’historique distant.',[{text:'Annuler',style:'cancel'},{text:'Confirmer',onPress:()=>save(true)}])}/>:null}
 {writable&&record&&record.revision!==draft.baseRevision?<Action mode="outline" label="Consulter la version distante" onPress={()=>Alert.alert('Version distante','La version '+record.revision+' est déjà en ligne. Votre brouillon est conservé.',[{text:'Fermer'}])}/>:null}
 </>;
}
