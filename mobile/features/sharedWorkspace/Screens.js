import React,{useEffect,useState,useRef} from 'react';
import {AppState,Alert,View} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {Text} from '../layout/AppText';
import {PeriodFields} from '../PeriodFields';
import {Intro,Field,Action,Tile,Section,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
import {Choice} from '../PeriodFields';
import {VetPhoto,VetPhotoPicker} from '../reports/VetPhoto';
const vetPhoto=require('../reports/vet-photo.cjs');
const vetCategories=require('../inventory/categories.cjs');
const {hasRight}=require('./grant.cjs');
const {validDate,rightFor}=require('./records.cjs');
const {collectPages}=require('../publicDirectory/alerts.cjs');
const {dailyTotals}=require('./totals.cjs');
const {normalizeMovement}=require('./stock-command.cjs');
const {normalizeTariffRequest}=require('./tariffs.cjs');
const {heatingTotal}=require('../reports/model.cjs');
const periods=require('./period.cjs');
const sales=require('../sales/model.cjs');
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
 const services=cloudServices,[member,M]=useState(null),[err,E]=useState(''),[seq,S]=useState(0),uid=services?.memberOffline.current();
 useEffect(()=>services?.auth.subscribe(()=>S(n=>n+1)),[]);
 useEffect(()=>{
  let active=true,busy=false;M(null);E('');
  const load=async()=>{
   if(!active||busy||!uid)return;
   busy=true;try{const row=await services.memberOffline.mine(orgId,uid);if(active&&services.memberOffline.current()===uid){M(row);E('');}}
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
   try{const value=await cloudServices.memberOffline.records.getBandStatus({orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},uid);if(active){S(value);E('');}}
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
 if(route.name==='shared-company')return <><Intro kicker="Entreprise partagée" title={member.companyName} caption={'Rôle : '+grant.role}/><Tile title="Chat de l’entreprise" detail="Discussions sur les rapports et les ventes" onPress={()=>go({name:'company-chat-context',orgId:route.orgId,remote:true})}/><Section>Fermes accessibles</Section>
  {Object.entries(grant.farms).map(([fid,f])=><Tile key={fid} title={f.name} onPress={()=>go({name:'shared-farm',orgId:route.orgId,farmId:fid})}/>)}
  {!Object.keys(grant.farms).length?<Text style={ui.muted}>Vous êtes membre. Aucune ferme n’a encore été attribuée.</Text>:null}</>;
 if(!farm)return <Intro title="Ferme non autorisée"/>;
 if(route.name==='shared-farm')return <><Intro title={farm.name} kicker={member.companyName}/><Section>Bandes accessibles</Section>
  {Object.entries(farm.bands).map(([bid,b])=><Tile key={bid} title={b.name} onPress={()=>go({...route,name:'shared-band',bandId:bid})}/>)}
  {!Object.keys(farm.bands).length?<Text style={ui.muted}>Aucune bande attribuée.</Text>:null}
  {grant.rights.includes('farm.inventory.view')?<><Section>Stocks de la ferme</Section><Tile title="Magasin" onPress={()=>go({...route,name:'shared-inventory',stockKind:'feed'})}/><Tile title="Pharmacie" onPress={()=>go({...route,name:'shared-inventory',stockKind:'vet'})}/></>:null}</>;
 if(route.name==='shared-inventory')return grant.rights.includes('farm.inventory.view')?<SharedInventory uid={uid} route={route} title={farm.name} writable={grant.rights.includes('farm.inventory.manage')} go={go}/>:<Intro title="Accès au stock non autorisé"/>;
 if(['shared-stock-movement','shared-stock-create-product','shared-stock-complete-price'].includes(route.name))return grant.rights.includes('farm.inventory.manage')?<StockMovement uid={uid} route={route} title={farm.name} back={back}/>:<Intro title="Saisie de stock non autorisée"/>;
 if(route.name==='shared-stock-history')return grant.rights.includes('farm.inventory.manage')?<StockHistory uid={uid} route={route} title={farm.name} go={go}/>:<Intro title="Historique de stock non autorisé"/>;

 if(!band)return <Intro title="Bande non autorisée"/>;
 if(bandStatus.status==='removed')return <Intro title="Bande retirée" caption="La bande a été placée dans la corbeille par le PDG."/>;
 if(!bandStatus.status)return <Intro title="Vérification de la bande…" caption={bandStatus.error||'Le statut doit être confirmé par le PDG.'}/>;
 if(route.name==='shared-band')return <><Intro title={band.name} kicker={farm.name} caption={bandStatus.status==='archived'?'Archivée · Consultation uniquement':undefined}/>{Object.entries(kindTitle).filter(([k])=>hasRight(grant,route.farmId,route.bandId,right(k))).map(([k,t])=><Tile key={k} title={k==='expense'?'Dépenses':t} onPress={()=>go({...route,name:k==='result'?'shared-result':k==='expense'?'shared-expense-hub':'shared-period',kind:k})}/>)}</>;
 if(!hasRight(grant,route.farmId,route.bandId,right(route.kind)))return <Intro title="Droit de consultation absent"/>;
 if(route.name==='shared-result')return <Result uid={uid} route={route} title={band.name}/>;
 if(route.name==='shared-period')return <SharedPeriod uid={uid} route={route} band={band} go={go}/>;
 const writable=bandStatus.status==='active'&&hasRight(grant,route.farmId,route.bandId,right(route.kind)+'.write');
 const mayManageTariff=bandStatus.status==='active'&&hasRight(grant,route.farmId,route.bandId,'band.expenses.write');
 if(['shared-tariff-catalog','shared-tariff-detail'].includes(route.name))return mayManageTariff?<TariffSelection uid={uid} route={route} title={band.name} go={go} back={back}/>:<Intro title="Gestion des tarifs non autorisée"/>;
 if(route.name==='shared-expense-hub'||route.name==='shared-expense-costs')return <CostOverview uid={uid} route={route} title={band.name} go={go} manageTariff={mayManageTariff}/>;
 if(route.name==='shared-expenses')return <ExpenseList uid={uid} route={route} title={band.name} writable={writable} go={go}/>;
 return <Entry key={[uid,route.orgId,route.farmId,route.bandId,route.kind,route.date,writable,route.period?.start,route.period?.end].join('/')} uid={uid} route={route} writable={writable} title={band.name} band={band} back={back} go={go} manageInventory={grant.rights.includes('farm.inventory.manage')}/>;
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
   try{let invalid=false;const rows=await collectPages(async cursor=>{const page=await cloudServices.memberOffline.records.list(scope,route.kind,cursor,uid);if(page.invalid?.length)invalid=true;return page;});if(alive){X(periods.recordedDates(rows));P(invalid);}}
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
   try{const result=await cloudServices.memberOffline.records.getFarmStock({orgId:route.orgId,farmId:route.farmId},uid);if(active){S(result);E('');}}
   catch(e){if(active){S(null);E(e.message);}}finally{busy=false;if(active)L(false);}
  }
  void load();const timer=setInterval(()=>{if(AppState.currentState==='active')void load();},15000);
  return()=>{active=false;clearInterval(timer);};
 },[uid,route.orgId,route.farmId]);
 const data=stock?.[route.stockKind],fmt=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(n);
 return <><Intro title={route.stockKind==='feed'?'Magasin':'Pharmacie'} kicker={title} caption={writable?'Choisissez un article pour déclarer un mouvement.':'Consultation du stock déclaré par la ferme.'}/>
 {writable?<Action mode="outline" label="Déclarations de stock" onPress={()=>go({...route,name:'shared-stock-history'})}/>:null}
 {data?.enabled?<>{writable&&route.stockKind==='vet'?<Action label="Ajouter un produit vétérinaire" onPress={()=>go({...route,name:'shared-stock-create-product',categoryNames:vetCategories.choices(data.items)})}/>:null}<Field label="Rechercher un article" value={query} onChangeText={Q}/>
 {data.items.filter(r=>r.name.toLowerCase().includes(query.toLowerCase())).map(r=><Tile key={r.id} title={r.name} detail={fmt(r.stockMilli/1000)+' '+r.unit+(['sac','flacon','boîte','sachet','dose','unité'].includes(r.unit)&&Math.abs(r.stockMilli)>1000?'s':'')+(r.stockMilli<0?' · Écart déclaré':'')+(r.price!==null?' · '+fmt(r.price)+' FCFA / '+r.unit:r.priceRate?' · '+r.priceRate+' FCFA / '+r.unit:'')} onPress={writable?()=>go({...route,name:'shared-stock-movement',itemId:r.id,itemName:r.name,unit:r.unit}):undefined}/>)}
 {!data.items.length?<Text style={ui.muted}>Aucun article enregistré.</Text>:null}</>:<Text style={ui.muted}>{err|| (loading?'Chargement…':data?'Module désactivé pour cette ferme.':'Le PDG doit synchroniser le stock.')}</Text>}
 {stock?.updatedAt?<Text style={ui.muted}>Dernière publication : {new Date(stock.updatedAt).toLocaleString('fr-FR')}.</Text>:null}</>;
}
const commandStatus={local:'Enregistré sur cet appareil · à synchroniser',pending:'En attente d’intégration',applied:'Intégré au stock',needs_review:'À vérifier par le PDG'};
function StockMovement({uid,route,title,back}){
 const creating=route.name==='shared-stock-create-product',completing=route.name==='shared-stock-complete-price';
 const scope={orgId:route.orgId,farmId:route.farmId},key='frammanager.stock.draft.'+[uid,route.orgId,route.farmId,route.stockKind,creating?(route.reportProductId?'new-vet-'+route.reportProductId:'new-vet'):completing?'price-'+route.receiptId:route.itemId].join('.');
 const blankForm=()=>{const commandId=id();return {id:commandId,payload:completing?{kind:'vet',itemId:route.itemId,unit:route.unit,direction:'complete-price',date:route.date,quantity:'0',amountTotal:'',receiptId:route.receiptId}:creating?{kind:'vet',itemId:'remote-vet-'+commandId,unit:route.declaredUnit??'g',measure:route.declaredUnit??'g',direction:'create-vet',date:today(),quantity:'',amountTotal:'',productName:route.declaredName??'',category:''}:{kind:route.stockKind,itemId:route.itemId,unit:route.unit,direction:'out',date:today(),quantity:'',reason:''}};};
 const [draft,D]=useState(null),[row,R]=useState(null),[err,E]=useState(''),[busy,B]=useState(false);
 const working=useRef(null),tail=useRef(Promise.resolve()),alive=useRef(true),lock=useRef(false);
 function persist(next){
  working.current=next;D(next);
  const task=tail.current.catch(()=>{}).then(()=>Storage.setItem(key,JSON.stringify(next)));tail.current=task;
  task.catch(()=>{if(alive.current)E('Brouillon non confirmé. Réessayez.');});return task;
 }
 useEffect(()=>{alive.current=true;(async()=>{try{const raw=await Storage.getItem(key);if(!alive.current)return;const next=raw?JSON.parse(raw):blankForm();working.current=next;D(next);}catch(e){if(alive.current)E('Impossible de récupérer le brouillon.');}})();return()=>{alive.current=false;};},[key]);
 useEffect(()=>{if(!row||!['pending','local'].includes(row.status))return;let active=true;const timer=setInterval(async()=>{if(!active||AppState.currentState!=='active')return;try{const result=await cloudServices.memberOffline.records.getStockCommand(scope,row.id,uid);if(active&&result)R(result);}catch{}},6000);return()=>{active=false;clearInterval(timer);};},[row?.id,row?.status]);
 function set(k,v){if(!lock.current&&working.current&&!working.current.attempted){
  const payload={...working.current.payload,[k]:v};
  if(k==='direction'&&v!==working.current.payload.direction){payload.measure=route.unit;payload.amountTotal='';payload.quantity='';}
  if(k==='measure'&&creating){payload.unit=['kg','g'].includes(v)?'g':'ml';if(payload.unit!==working.current.payload.unit)payload.quantity='';}
  void persist({...working.current,payload}).catch(()=>{});
 }}
 async function submit(){
  if(lock.current||!working.current)return;lock.current=true;B(true);E('');
  try{
   normalizeMovement(working.current.payload);
   const next={...working.current,attempted:true};await persist(next);
   const confirmed=await cloudServices.memberOffline.records.submitStockCommand(scope,next.id,next.payload,uid);
   await tail.current;await Storage.removeItem(key);
   if(alive.current)R(confirmed);
  }catch(e){
   if(working.current?.attempted){
    try{
     const confirmed=await cloudServices.memberOffline.records.getStockCommand(scope,working.current.id,uid);
     if(confirmed&&confirmed.writerUid===uid&&JSON.stringify(confirmed.payload)===JSON.stringify(normalizeMovement(working.current.payload))){await Storage.removeItem(key);if(alive.current){R(confirmed);E('');}return;}
     if(!confirmed)await persist({...working.current,attempted:false});
    }catch{}
   }
   if(alive.current)E(e.message);
  }finally{lock.current=false;if(alive.current)B(false);}
 }
 async function returnToReport(){
  if(!route.reportProductId||!row){back();return;}
  const reportKey='frammanager.shared.draft.'+[uid,route.orgId,route.farmId,route.bandId,'report',route.date].join('.');
  try{
   const raw=await Storage.getItem(reportKey),saved=raw&&JSON.parse(raw),p=row.payload;
   if(!saved?.payload?.products?.some(x=>x.id===route.reportProductId))throw Error('Brouillon du rapport introuvable. Le produit reste enregistré dans la pharmacie.');
   const products=saved.payload.products.map(x=>x.id!==route.reportProductId?x:{...x,name:p.productName,unit:p.unit,quantity:x.unit===p.unit?x.quantity:'',catalogId:row.status==='applied'?p.itemId:undefined,price:null,priceBasis:undefined});
   await Storage.setItem(reportKey,JSON.stringify({...saved,payload:{...saved.payload,products}}));back();
  }catch(e){E(e.message);}
 }
 if(!draft)return <Intro title="Déclarer un mouvement" caption={err||'Chargement du brouillon…'}/>;
 return <><Intro title={creating?'Nouveau produit vétérinaire':completing?'Compléter le prix d’achat':route.itemName} kicker={title} caption={completing?'Quantité et date de l’achat restent inchangées.':creating?'Créez la fiche de la pharmacie et, si besoin, indiquez le premier achat.':'Déclarez la quantité réelle, même si le stock calculé semble insuffisant.'}/>
 {row?<><Tile tint title={commandStatus[row.status]} detail={row.message||'Déclaration enregistrée en ligne. Le PDG doit encore la recevoir.'}/>
 <Tile title={completing?route.itemName:creating?row.payload.productName:row.payload.direction==='purchase'?'Achat':row.payload.direction==='in'?'Entrée':'Sortie'} detail={(completing?String(route.receiptQuantityMilli/1000):String(row.payload.quantityMilli/1000))+' '+row.payload.unit+' · '+row.payload.date+(['purchase','create-vet','complete-price'].includes(row.payload.direction)?' · '+(row.payload.amountTotal??'Prix à compléter')+(row.payload.amountTotal!=null?' FCFA':''):'')}/>
 {!route.reportProductId&&!completing?<Action mode="outline" label={creating?'Créer un autre produit':'Déclarer un autre mouvement'} onPress={()=>{R(null);E('');void persist(blankForm()).catch(()=>{});}}/>:null}{creating||completing?<Action mode="quiet" label={completing?'Retour aux déclarations':route.reportProductId?'Retour au rapport':'Retour à la pharmacie'} onPress={returnToReport}/>:null}{err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}</>:<>
 {draft.attempted?<Text style={ui.note}>Transmission à vérifier. La déclaration reste intacte pour éviter un doublon.</Text>:null}{completing?<><Tile title={route.itemName} detail={route.date+' · '+route.receiptQuantityMilli/1000+' '+route.unit}/><Field label="Prix total de cet achat (FCFA)" value={draft.payload.amountTotal} onChangeText={v=>set('amountTotal',v)} keyboardType="number-pad"/></>:creating?<><Field label="Nom du produit" value={draft.payload.productName} onChangeText={v=>set('productName',v)} maxLength={90}/>
 <Choice label="Catégorie (facultative)" value={draft.payload.category||'Sans catégorie'} items={['Sans catégorie',...new Set([...(route.categoryNames??vetCategories.standard),draft.payload.category].filter(Boolean))]} onChange={v=>set('category',v==='Sans catégorie'?'':v)} createLabel="Créer une catégorie" inlineFormStyle={{backgroundColor:'#eff6ff'}} onCreate={async v=>vetCategories.category(v)}/>
 <Section>Premier achat (facultatif)</Section>
 <Choice label="Unité" value={draft.payload.measure} items={['g','kg','ml','L']} onChange={v=>set('measure',v)}/>
 <Field label="Date d’achat" value={draft.payload.date} onChangeText={v=>set('date',v)}/>
 <Field label={'Quantité achetée ('+draft.payload.measure+', facultatif)'} value={draft.payload.quantity} onChangeText={v=>set('quantity',v)} keyboardType="decimal-pad"/>
 <Field label="Prix total d’achat (FCFA, facultatif)" value={draft.payload.amountTotal} onChangeText={v=>set('amountTotal',v)} keyboardType="number-pad"/>
 </>:<><Section>Type de mouvement</Section><View style={ui.pair}><Action mode={draft.payload.direction==='in'?'primary':'outline'} label="Entrée" onPress={()=>set('direction','in')}/><Action mode={draft.payload.direction==='out'?'primary':'outline'} label="Sortie" onPress={()=>set('direction','out')}/></View>
 {route.stockKind==='vet'&&['g','ml'].includes(route.unit)?<Action mode={draft.payload.direction==='purchase'?'primary':'outline'} label="Enregistrer un achat" onPress={()=>set('direction','purchase')}/>:null}
 <Field label="Date du mouvement" value={draft.payload.date} onChangeText={v=>set('date',v)} />
 {draft.payload.direction==='purchase'?<><Section>Unité d’achat</Section><View style={ui.pair}>{[route.unit,route.unit==='g'?'kg':'L'].map(u=><Action key={u} mode={(draft.payload.measure??route.unit)===u?'primary':'outline'} label={u} onPress={()=>set('measure',u)}/>)}</View></>:null}
 <Field label={'Quantité ('+(draft.payload.direction==='purchase'?(draft.payload.measure??route.unit):route.unit)+')'} value={draft.payload.quantity} onChangeText={v=>set('quantity',v)} keyboardType="decimal-pad"/>
 {draft.payload.direction==='purchase'?<Field label="Prix total d’achat (FCFA, facultatif)" value={draft.payload.amountTotal??''} onChangeText={v=>set('amountTotal',v)} keyboardType="number-pad"/>:<Field label="Motif du mouvement" value={draft.payload.reason} onChangeText={v=>set('reason',v)} maxLength={140}/>}</>}
 {err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}
 <Action label={busy?'Transmission…':draft.attempted?'Vérifier et réessayer':completing?'Enregistrer le prix':creating?'Créer le produit':'Enregistrer la déclaration'} disabled={busy} onPress={submit}/></>}
 </>;
}
export function StockHistory({uid,route,title,go}){
 const scope={orgId:route.orgId,farmId:route.farmId},[rows,R]=useState([]),[stock,S]=useState(null),[err,E]=useState(''),[busy,B]=useState(false),[next,N]=useState(null),running=useRef(false),active=useRef(true),cursor=useRef(null);
 async function load(more=false){
  if(running.current)return;running.current=true;B(true);
  try{const page=await cloudServices.memberOffline.records.listStockCommands(scope,uid,{after:more?cursor.current:null});const inventory=await cloudServices.memberOffline.records.getFarmStock(scope,uid).catch(()=>null);if(active.current){S(inventory);R(old=>more?[...new Map([...old,...page.items].map(x=>[x.id,x])).values()]:page.items);cursor.current=page.next;N(page.next);E(page.invalid.length?'Certaines déclarations nécessitent une vérification.':'');}}
  catch(e){if(active.current)E(e.message);}finally{running.current=false;if(active.current)B(false);}
 }
 useEffect(()=>{active.current=true;void load();const timer=setInterval(()=>{if(!cursor.current&&AppState.currentState==='active')void load();},12000);return()=>{active.current=false;clearInterval(timer);};},[]);
 return <><Intro title="Déclarations de stock" kicker={title} caption="Les mouvements transmis restent traçables."/>
 {rows.filter(r=>!route.stockKind||r.payload.kind===route.stockKind).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(r=>{
  const p=r.payload,name=stock?.[p.kind]?.items.find(i=>i.id===p.itemId)?.name??p.productName??p.itemId;
  const receiptId=p.direction==='create-vet'?p.itemId:'shared-stock-'+r.id;
  const priorPrice=rows.find(x=>x.payload.direction==='complete-price'&&x.payload.receiptId===receiptId&&x.status!=='needs_review');
  const receipt=['purchase','create-vet'].includes(p.direction)&&p.quantityMilli>0;
  const mayComplete=go&&receipt&&r.status==='applied'&&p.amountTotal==null&&!priorPrice;
  const action=p.direction==='complete-price'?'Valorisation':p.direction==='create-vet'?'Création':p.direction==='purchase'?'Achat':p.direction==='in'?'Entrée':'Sortie';
  const price=p.amountTotal!=null?p.amountTotal+' FCFA':priorPrice?(priorPrice.status==='applied'?priorPrice.payload.amountTotal+' FCFA':'Prix transmis'):'Prix à compléter';
  return <Tile key={r.id} title={name+' · '+action+(p.direction==='complete-price'?'':' '+p.quantityMilli/1000+' '+p.unit)} detail={p.date+' · '+(receipt||p.direction==='complete-price'?price+' · ':'')+commandStatus[r.status]+(r.message?' · '+r.message:'')+(mayComplete?' · Toucher pour renseigner le prix':'')} onPress={mayComplete?()=>go({...route,name:'shared-stock-complete-price',itemId:p.itemId,itemName:name,unit:p.unit,date:p.date,receiptId,receiptQuantityMilli:p.quantityMilli}):undefined}/>;
 })}
 {err?<Text style={ui.error}>{err}</Text>:null}
 {!rows.length&&!busy?<Text style={ui.muted}>Aucune déclaration.</Text>:null}
 {next?<Action mode="outline" label="Afficher la suite" disabled={busy} onPress={()=>load(true)}/>:null}
 <Action mode="quiet" label="Actualiser" disabled={busy} onPress={()=>load()}/></>;
}
function TariffSelection({uid,route,title,go,back}){
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},detail=route.name==='shared-tariff-detail';
 const [catalog,C]=useState(null),[draft,D]=useState(null),[row,R]=useState(null),[err,E]=useState(''),[busy,B]=useState(false);
 const alive=useRef(true),lock=useRef(false),working=useRef(null),tail=useRef(Promise.resolve());
 const key='frammanager.tariff.draft.'+[uid,scope.orgId,scope.farmId,scope.bandId,route.storeId,route.itemId].join('.');
 const fmt=n=>n==null?'Prix à compléter':new Intl.NumberFormat('fr-FR').format(n)+' FCFA / sac';
 function persist(next){working.current=next;D(next);const task=tail.current.catch(()=>{}).then(()=>Storage.setItem(key,JSON.stringify(next)));tail.current=task;task.catch(()=>{if(alive.current)E('Brouillon non confirmé. Réessayez.');});return task;}
 useEffect(()=>{
  alive.current=true;let fetching=false;
  async function load(){
   if(!alive.current||fetching)return;fetching=true;
   try{
    const data=await cloudServices.memberOffline.records.getTariffs(scope,uid);
    if(!alive.current)return;C(data);
    if(detail&&!working.current){
     const raw=await Storage.getItem(key),selected=data?.tariffs.find(t=>t.storeId===route.storeId&&t.tariffId===route.itemId);
     if(!alive.current)return;
     const value=raw?JSON.parse(raw):selected?{id:id(),payload:{storeId:selected.storeId,tariffId:selected.tariffId,date:selected.referenceDate}}:null;
     if(value){working.current=value;D(value);}
    }
    if(detail&&working.current?.attempted){const value=await cloudServices.memberOffline.records.getTariffCommand(scope,working.current.id,uid);if(alive.current&&value)R(value);}
   }catch(e){if(alive.current)E(e.message);}finally{fetching=false;}
  }
  void load();const timer=setInterval(()=>{if(!lock.current&&AppState.currentState==='active')void load();},6000);return()=>{alive.current=false;clearInterval(timer);};
 },[key]);
 async function submit(){
  if(lock.current||!working.current||catalog?.manual||!catalog?.active)return;
  lock.current=true;B(true);E('');
  try{
   normalizeTariffRequest(working.current.payload);
   const next={...working.current,attempted:true};await persist(next);
   const confirmed=await cloudServices.memberOffline.records.submitTariffCommand(scope,next.id,next.payload,uid);
   if(alive.current)R(confirmed);
  }catch(e){
   if(working.current?.attempted)try{
    const confirmed=await cloudServices.memberOffline.records.getTariffCommand(scope,working.current.id,uid);
    if(confirmed&&confirmed.writerUid===uid&&JSON.stringify(confirmed.payload)===JSON.stringify(normalizeTariffRequest(working.current.payload))){if(alive.current)R(confirmed);return;}
    if(!confirmed)await persist({...working.current,attempted:false});
   }catch{}
   if(alive.current)E(e.message);
  }finally{lock.current=false;if(alive.current)B(false);}
 }
 if(!detail)return <><Intro title="Associer un tarif existant" kicker={title} caption="Tarifs des magasins liés à cette bande. Aucun prix d’ingrédient n’est partagé."/>
  {catalog?.manual?<Text style={ui.note}>La bande utilise les dépenses d’aliment manuelles. Aucun tarif ne sera appliqué.</Text>:catalog?.tariffs.map(t=><Tile key={t.storeId+'/'+t.tariffId} title={'Tarif '+t.code+' · '+t.formulaName} detail={t.storeName+' · '+t.referenceDate} onPress={()=>go({...route,name:'shared-tariff-detail',storeId:t.storeId,itemId:t.tariffId})}/>)}
  {catalog&&!catalog.manual&&!catalog.tariffs.length?<Text style={ui.muted}>Aucun magasin lié à cette bande. Le PDG peut d’abord associer un tarif ou autoriser un magasin.</Text>:null}
  {(!catalog||err)?<Text style={ui.muted}>{err||'Chargement des tarifs…'}</Text>:null}
 </>;
 const t=catalog?.tariffs.find(x=>x.storeId===route.storeId&&x.tariffId===route.itemId);
 const startNew=()=>{if(!t)return;R(null);E('');void persist({id:id(),payload:{storeId:t.storeId,tariffId:t.tariffId,date:t.referenceDate}}).catch(()=>{});};
 return <><Intro title={t?'Tarif '+t.code+' · '+t.formulaName:'Tarif'} kicker={title} caption={t?.storeName}/>
  {row?<><Tile tint title={row.status==='applied'?'Tarif appliqué':row.status==='local'?'Enregistré localement · à synchroniser':row.status==='pending'?'En attente d’intégration':'À vérifier par le PDG'} detail={row.message||'Demande conservée en ligne.'}/><Tile title="Date d’effet demandée" detail={row.payload.date}/>
   <Action label="Retour aux dépenses" onPress={()=>go({...route,name:'shared-expense-costs',costKind:'feed'},{replace:true})}/>
   {!['pending','local'].includes(row.status)&&t?<Action mode="quiet" label="Nouvelle application" onPress={startNew}/>:null}</>:t&&draft?<><Section>Prix du sac par âge</Section>
   {t.stages.map(s=><Tile key={s.id} title={s.name+' · '+fmt(s.amount)} detail={'J'+s.from+(s.to===null?' et plus':' à J'+s.to)}/>)}
   <Field label="Date d’effet pour cette bande" value={draft.payload.date} onChangeText={v=>{if(!working.current?.attempted)void persist({...working.current,payload:{...working.current.payload,date:v}}).catch(()=>{});}} maxLength={10}/>
   <Text style={ui.note}>Date libre, y compris antérieure au tarif. Seule cette bande est concernée jusqu’au tarif suivant. Les corrections manuelles restent prioritaires.</Text>
   {draft.attempted?<Text style={ui.muted}>Transmission à vérifier. La date reste conservée pour éviter les doublons.</Text>:null}
   <Action label={busy?'Transmission…':draft.attempted?'Vérifier et réessayer':'Appliquer ce tarif à cette bande'} disabled={busy||!catalog?.active||catalog.manual} onPress={submit}/></>:<Text style={ui.muted}>{catalog?'Tarif indisponible ou magasin retiré.':'Chargement…'}</Text>}
  {err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}
 </>;
}
function CostOverview({uid,route,title,go,manageTariff}){
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId},[summary,S]=useState(null),[error,E]=useState('');
 useEffect(()=>{
  let active=true,busy=false;
  async function load(){if(!active||busy)return;busy=true;try{const value=await cloudServices.memberOffline.records.getBandCosts(scope,uid);if(active){S(value);E('');}}catch(e){if(active){S(null);E(e.message);}}finally{busy=false;}}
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
 {kind==='feed'&&manageTariff?<Action label="Associer un tarif" onPress={()=>go({...route,name:'shared-tariff-catalog'})}/>:null}
 {summary?<><Tile tint title="Total valorisé" detail={cash(rows.reduce((n,x)=>n+x.amount,0))}/>
 {kind==='feed'?rows.map((r,i)=><View key={i} style={ui.box}><Text style={ui.tileTitle}>{r.age} · {r.formula}</Text><Text style={ui.muted}>{r.from} au {r.to} · {r.days} jour(s)</Text><Text>{fmt(r.quantity)} sacs · {r.price===null?'Prix à compléter':cash(r.price)+' / sac'}{r.code!==null?' · Tarif '+r.code:''}</Text><Text style={ui.metricVal}>{cash(r.amount)}</Text>{r.missingQuantity>0?<Text style={ui.note}>{fmt(r.missingQuantity)} sacs à valoriser</Text>:null}</View>):kind==='vet'?rows.map((r,i)=><Tile key={i} title={r.label} detail={cash(r.amount)+(r.missingCount?' · '+r.missingCount+' saisie(s) sans prix':'')}/>):rows.map((r,i)=><Tile key={i} title={r.label} detail={cash(r.amount)+' · '+r.days+' jour(s)'}/>)}
 {!rows.length?<Text style={ui.muted}>Aucune charge enregistrée dans cette rubrique.</Text>:null}</>:<Text style={ui.muted}>{error||'Résumé en cours de synchronisation.'}</Text>}</>;
}
function Result({uid,route,title}){
 const [value,V]=useState(null),[error,E]=useState(''),[loading,L]=useState(true),busy=useRef(false),alive=useRef(true);
 const scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId};
 async function load(){
  if(busy.current)return;busy.current=true;L(true);
  try{const result=await cloudServices.memberOffline.records.getResult(scope,uid);if(alive.current){V(result);E('');}}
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
   const page=await cloudServices.memberOffline.records.list(scope,'expense',more?cursor.current:null,uid);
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
function Entry({uid,route,writable:grantedWrite,title,band,back,go,manageInventory}){
 const {kind,date}=route,scope={orgId:route.orgId,farmId:route.farmId,bandId:route.bandId};
 const [draft,D]=useState(null),[record,R]=useState(null),[busy,B]=useState(false),[msg,M]=useState(''),[err,E]=useState(''),[catalog,C]=useState([]),[catalogIndex,CI]=useState(null),[search,Q]=useState(''),[history,H]=useState(null),[historyPartial,HP]=useState(false);
 const prefix=periods.draftPrefix(uid,scope,kind),key=periods.dateKey(prefix,date);
 const [review,V]=useState(null),[saleSaved,SS]=useState(false),[photoBusy,PB]=useState(false),photoLock=useRef(false),writable=grantedWrite;
 const beginPhoto=busy=>{if(busy&&photoLock.current)return false;photoLock.current=busy;PB(busy);return true;};
 const moves=kind==='expense'?null:periods.dayMoves(band,route.period,date);
 const working=useRef(null),tail=useRef(Promise.resolve()),alive=useRef(true),lock=useRef(false),dirty=useRef(false),historyBusy=useRef(false),loadBusy=useRef(false);
 function persist(next){working.current=next;D(next);const task=tail.current.catch(()=>{}).then(()=>Storage.setItem(key,JSON.stringify(next)));tail.current=task;task.catch(()=>{if(alive.current)E('Le brouillon local n’a pas été confirmé. Réessayez avant de quitter.');});return task;}
 async function refreshHistory(){
  if(kind==='expense'||historyBusy.current)return;historyBusy.current=true;
  try{let partial=false;const rows=await collectPages(async cursor=>{const page=await cloudServices.memberOffline.records.list(scope,kind,cursor,uid);if(page.invalid?.length)partial=true;return page;});if(alive.current){let combined=rows;if(writable){try{const local=await periods.scopedDrafts(Storage,prefix,band.arrivalDate,date);const byDate=new Map(rows.map(r=>[r.date,r]));for(const r of local.valid)if(periods.shouldSend(kind,r.draft))byDate.set(r.date,{kind,date:r.date,payload:r.draft.payload});combined=[...byDate.values()];partial=partial||local.invalid.length>0;}catch{partial=true;}}if(alive.current){H(combined);HP(partial);}}}catch{if(alive.current)HP(true);}
  if(kind==='report')try{const choices=await cloudServices.memberOffline.records.getCatalog(scope,uid);if(alive.current)C(choices);}catch{}
  historyBusy.current=false;
 }
 async function load(){
  if(loadBusy.current)return;loadBusy.current=true;
  try{
   const stored=await Storage.getItem(key);let pending=stored?JSON.parse(stored):null;
   const row=await cloudServices.memberOffline.records.get(scope,kind,date,uid);
   if(!alive.current||lock.current)return;
   R(row);
   const receipt=await periods.readReview(Storage,key);let proposal=receipt?.proposal??null;
   try{
    if(receipt?.id){
     const confirmed=await cloudServices.memberOffline.records.getProposal(scope,kind,receipt.id,uid);
     if(confirmed){proposal=confirmed;if(!receipt.proposal||receipt.proposal.status!==confirmed.status)await periods.rememberReview(Storage,key,confirmed);}
    }
   }catch{/* A network error never marks an unconfirmed proposal as accepted. */}
   if(!alive.current||lock.current)return;
   if(row?.localPending){proposal=null;V(null);M('Enregistré sur cet appareil. Synchronisation automatique au retour d’Internet.');}
   if(proposal){
    V(proposal);
    if(pending?.mutationId===proposal.id&&(!working.current||working.current.mutationId===pending.mutationId)&&await Storage.getItem(key)===stored){await Storage.removeItem(key);pending=null;dirty.current=false;}
   }
   if(dirty.current&&working.current)return;
   if(pending&&writable){dirty.current=true;working.current=pending;D(pending);M('Brouillon conservé sur cet appareil.');}
   else{const activeRow=row?.payload?.deleted&&kind!=='expense'?{...row,payload:null}:row;const next=periods.refreshedDraft(working.current,activeRow,()=>blank(kind),id,proposal);if(next!==working.current){working.current=next;D(next);}}
  }catch(e){if(alive.current)E(e.message);}finally{loadBusy.current=false;}
 }
 useEffect(()=>{alive.current=true;void load();void refreshHistory();const timer=setInterval(()=>{if(!lock.current&&!dirty.current&&AppState.currentState==='active')void load();},6000);const historyTimer=setInterval(()=>{if(AppState.currentState==='active')void refreshHistory();},30000);return()=>{alive.current=false;clearInterval(timer);clearInterval(historyTimer);};},[]);
 function change(payload){if(writable&&!lock.current&&working.current){dirty.current=true;SS(false);const current=working.current;const task=persist({...current,payload,...(current.attempted?{mutationId:id(),attempted:false}:{})});void task.catch(()=>{});return task;}}
 async function openProduct(product){
  if(!manageInventory||!writable||lock.current||!working.current)return;
  try{await persist(working.current);go({...route,name:'shared-stock-create-product',stockKind:'vet',declaredName:product.name??'',declaredUnit:product.unit??'g',reportProductId:product.id});}catch(e){E('Brouillon du rapport non confirmé. Réessayez.');}
 }
 async function openChat(){
  if(lock.current||photoLock.current||!['report','sale'].includes(kind)||!working.current)return;lock.current=true;B(true);E('');
  try{if(dirty.current)await persist(working.current);await tail.current;if(alive.current)go({name:'company-chat-context',...scope,kind,date,remote:true});}
  catch(e){if(alive.current)E(e.message||'Le brouillon local n’a pas été confirmé.');}finally{lock.current=false;if(alive.current)B(false);}
 }
 async function save(deleted=false){
  if(lock.current||photoLock.current||!writable||!working.current)return;lock.current=true;B(true);E('');M('');
  const pending={...working.current,attempted:true,...(deleted?{payload:{...working.current.payload,deleted:true}}:{})};
  try{
   if(kind==='sale'&&!deleted&&!periods.shouldSend(kind,pending)){M('Aucune vente renseignée.');return;}
   await persist(pending);
   const row=await cloudServices.memberOffline.records.save(scope,kind,date,pending.payload,pending.mutationId,pending.baseRevision,uid,await periods.employeeSaveOptions(Storage,key));
   if(row.reviewPending)await periods.rememberReview(Storage,key,row.proposal);
   await tail.current;
   await Storage.removeItem(key);
   if(kind==='expense'&&deleted&&!row.reviewPending){if(alive.current)back();return;}
   if(alive.current){
    dirty.current=false;R(row);
    const next=periods.refreshedDraft(null,row,()=>blank(kind),id,row.proposal);
    working.current=next;D(next);
    if(row.localPending){V(null);M('Enregistré sur cet appareil. Synchronisation automatique au retour d’Internet.');}
    else if(row.reviewPending){V(row.proposal);M('Modification transmise au PDG. Enregistrement réussi.');}
    else M('Enregistré en ligne et relu depuis Firebase.');
    if(kind==='sale'&&moves?.period.count===1)SS(true);
    void refreshHistory();
   }
  }catch(e){if(alive.current){E(e.message);if(e.code==='conflict'&&e.record)R(e.record);}}
  finally{lock.current=false;if(alive.current)B(false);}
 }

 async function moveDay(next){
  if(!next||lock.current||photoLock.current)return;
  lock.current=true;B(true);E('');
  try{await tail.current;if(alive.current)go({...route,date:next,period:moves.period},{replace:true});}
  catch{if(alive.current)E('Le brouillon n’a pas été enregistré. Réessayez avant de changer de jour.');}
  finally{lock.current=false;if(alive.current)B(false);}
 }
 async function saveAll(){
  if(lock.current||photoLock.current||!writable||!moves||!working.current)return;
  lock.current=true;B(true);E('');M('');
  try{
   if(dirty.current)await persist({...working.current,attempted:true});await tail.current;
   const result=await periods.savePeriodDrafts({storage:Storage,api:cloudServices.memberOffline.records,scope,uid,kind,band,period:moves.period,alive:()=>alive.current});
   if(!alive.current)return;
   const current=result.saved.find(r=>r.date===date)??result.proposed.find(r=>r.date===date)??result.queued?.find(r=>r.date===date);
   if(current){dirty.current=false;R(current);const next=periods.refreshedDraft(null,current,()=>blank(kind),id,current.proposal);working.current=next;D(next);if(current.reviewPending)V(current.proposal);}
   const conflict=result.failed.find(x=>x.date===date&&x.record);if(conflict)R(conflict.record);
   M(result.saved.length+' jour(s) enregistré(s) et relu(s) en ligne.'+(result.queued?.length?' '+result.queued.length+' jour(s) enregistré(s) sur cet appareil, à synchroniser.':'')+(result.proposed.length?' '+result.proposed.length+' modification(s) transmises pour validation du PDG.':'')+(result.empty.length?' '+result.empty.length+' brouillon(s) vide(s) conservé(s).':''));
   if(result.failed.length)E(result.failed.map(r=>r.date+' : '+r.message).join('\n'));
   void refreshHistory();
  }catch(e){if(alive.current)E(e.message);}
  finally{lock.current=false;if(alive.current)B(false);}
 }
 if(!draft)return <Intro title={kindTitle[kind]} caption={err||'Chargement de la journée…'}/>;
 const payload=draft.payload;
 const totals=history&&kind!=='expense'?dailyTotals(history,kind,date,payload):null;
 const set=(k,v)=>change({...payload,[k]:v});
 if(saleSaved)return <><Intro title="Vente enregistrée" kicker={title} caption={date}/>
  <Text style={ui.note} accessibilityLiveRegion="polite">{msg||'Enregistrement réussi.'}</Text>
  <Action label="Revenir aux ventes" onPress={back}/>
  {writable?<Action mode="outline" label="Modifier cette journée" onPress={()=>SS(false)}/>:null}
 </>;
 const field=(label,k,keyboardType)=>writable?<Field key={k} label={label} value={text(payload[k])} onChangeText={v=>set(k,v)} keyboardType={keyboardType}/>:<Tile key={k} title={label} detail={text(payload[k])||'Non renseigné'}/>;
 return <><Intro title={kindTitle[kind]} kicker={title} caption={(kind==='expense'?(payload.date??''):date)+(writable?' · Saisie partagée':' · Consultation')}/>
 {['report','sale'].includes(kind)?<View style={{alignSelf:'flex-end'}}><Action compact mode="quiet" label="Chat de cette journée" disabled={busy||photoBusy} onPress={openChat}/></View>:null}
 {moves?.period.count>1?<><View style={ui.pair}><Action compact mode="quiet" label="‹ Jour précédent" disabled={busy||photoBusy||!moves.previous} onPress={()=>moveDay(moves.previous)}/><Action compact mode="quiet" label="Jour suivant ›" disabled={busy||photoBusy||!moves.next} onPress={()=>moveDay(moves.next)}/></View><Text style={ui.note}>Jour {moves.number} · {moves.index} sur {moves.period.count}</Text></>:null}
 {record?.localPending?<Text style={ui.note}>Dernière saisie sur cet appareil · en attente de synchronisation{record.blocked?' · '+record.blocked:''}</Text>:record?<Text style={ui.muted}>Version en ligne : {record.revision}</Text>:null}
 {review?<Tile tint={review.status==='pending'} title={review.status==='pending'?'Modification en attente du PDG':review.status==='accepted'?'Modification acceptée':'Modification refusée'} detail={review.status==='pending'?'Votre dernière saisie a été enregistrée. Vous pouvez la modifier à nouveau. Le PDG choisira la version officielle.':review.status==='rejected'?'La version officielle a été conservée.':'Le PDG a validé la correction.'}/>:null}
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
   <Field label={'Produit vétérinaire '+(i+1)} value={p.name??''} onChangeText={v=>set('products',payload.products.map((x,n)=>n===i?{...x,name:v,catalogId:undefined,price:null,priceBasis:undefined}:x))}/>
   <VetPhotoPicker member scope={scope} date={date} row={p} uid={uid} disabled={busy||photoBusy} onBusy={beginPhoto} onChange={fields=>{const current=working.current?.payload;if(!current?.products.some(x=>x.id===p.id)||!writable||lock.current)throw Error('La ligne de saisie ne se trouve plus dans ce rapport.');return change({...current,products:current.products.map(x=>x.id===p.id?{...x,...fields}:x)});}}/><Field label='Quantité consommée' value={text(p.quantity)} keyboardType='decimal-pad' onChangeText={v=>set('products',payload.products.map((x,n)=>n===i?{...x,quantity:v}:x))}/><View style={ui.pair}>{['g','ml'].map(unit=><Action key={unit} compact mode={p.unit===unit?'primary':'outline'} label={unit} onPress={()=>set('products',payload.products.map((x,n)=>n===i&&x.unit!==unit?{...x,unit,quantity:'',catalogId:undefined,price:null,priceBasis:undefined}:x))}/>)}</View>{manageInventory&&!p.catalogId?<Action compact mode='outline' label='Créer la fiche dans la pharmacie' onPress={()=>openProduct(p)}/>:null}<Action mode='quiet' label='Retirer le produit' onPress={()=>set('products',payload.products.filter((_,n)=>n!==i))}/></View>:<View key={p.id??i}><Tile title={vetPhoto.label(p)} detail={vetPhoto.quantityLabel(p)}/><VetPhoto member scope={scope} date={date} row={p} uid={uid}/></View>)}
  {writable?<Action mode='outline' label='Ajouter un produit vétérinaire' onPress={()=>set('products',[...(payload.products??[]),{id:id(),name:'',quantity:'',unit:'g',price:null}])}/>:null}
 </>:<>
  {totals?<Tile title="Cumul des ventes" detail={totals.quantity+' sujets · '+totals.net+' FCFA'}/>:<Text style={ui.muted}>Cumul en cours de chargement…</Text>}
  {(writable?payload.lines:(payload.lines??[]).filter(sales.saleLineEntered)).map((line,i)=><View key={line.id} style={ui.box}>
    {writable?['label','quantity','unitPrice','discount'].map((k,j)=><Field key={k} label={['Client / libellé','Quantité','Prix unitaire','Remise'][j]} keyboardType={j?'number-pad':undefined} value={text(line[k])} onChangeText={v=>set('lines',payload.lines.map((l,n)=>n===i?{...l,[k]:v}:l))}/>):<Tile title={line.label||'Vente'} detail={sales.compute([line],{partial:true}).quantity+' sujets · '+sales.compute([line],{partial:true}).net+' FCFA'}/>}
   {writable&&payload.lines.length>1?<Action mode="quiet" label="Retirer cette ligne" onPress={()=>set('lines',payload.lines.filter((_,n)=>n!==i))}/>:null}
  </View>)}
  {!writable&&!(payload.lines??[]).some(sales.saleLineEntered)?<Text style={ui.muted}>Aucune vente renseignée pour cette journée.</Text>:null}
  {writable?<Action mode="outline" label="Ajouter une ligne" onPress={()=>set('lines',[...payload.lines,{id:id(),label:'',quantity:'',unitPrice:'',discount:'0'}])}/>:null}
 </>}
 {err?<Text accessibilityRole="alert" style={ui.error}>{err}</Text>:null}{msg?<Text style={ui.note}>{msg}</Text>:null}
 {writable?<Action label={busy?'Enregistrement…':kind==='expense'?'Enregistrer la dépense':moves?.period.count>1?'Tout enregistrer':'Enregistrer la journée'} disabled={busy||photoBusy||kind==='expense'&&(!validDate(payload.date)||payload.date<band.arrivalDate||payload.deleted===true)} onPress={()=>moves?.period.count>1?saveAll():save()}/>:null}
 {writable&&kind==='expense'&&record&&!record.payload.deleted?<Action mode='danger' label='Supprimer la dépense' disabled={busy} onPress={()=>Alert.alert('Supprimer cette dépense ?', 'La version précédente reste dans l’historique distant.',[{text:'Annuler',style:'cancel'},{text:'Confirmer',onPress:()=>save(true)}])}/>:null}
 {writable&&msg&&moves?.period.count===1?<Action mode="quiet" label="Fermer la saisie" onPress={back}/>:null}
 </>;
}
