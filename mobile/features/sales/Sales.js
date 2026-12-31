import React,{forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import { Alert, Image, Platform, View } from 'react-native';
import { Text, TextInput } from '../layout/AppText';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {StorageAccessFramework,EncodingType} from 'expo-file-system/legacy';
import {File as PdfFile,Paths} from 'expo-file-system';
import {Action,Tile,Intro,Section,Field,ui,colors} from '../access/chrome';
import {PeriodFields} from '../PeriodFields';
const access=require('../access/model.cjs'),sales=require('./model.cjs'),result=require('./result.cjs'),pdf=require('./pdf.cjs');
const partners=require('../partners/model.cjs');
const {effectiveAmount,adjustments}=require('../bandSettings/model.cjs');
const {journal}=require('../reports/model.cjs');
const {addDays,period,bandDay}=require('../reports/model.cjs');
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const fmt=x=>nf.format(x), cash=x=>fmt(x)+' FCFA';
const signed=n=>(n>0?'+':'')+cash(n);
const id=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const dateText=date=>{const d=new Date(date+'T00:00:00Z');return Number.isNaN(+d)?date:new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',timeZone:'UTC'}).format(d);};
const isDate=s=>{const d=new Date(s+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(+d)&&d.toISOString().slice(0,10)===s;};
const card=(name,caption,total)=> <View style={[ui.box,{backgroundColor:colors.soft}]}><Text style={ui.muted}>{name}</Text><Text style={ui.title}>{total}</Text>{caption&&<Text style={ui.muted}>{caption}</Text>}</View>;
const resultColor={gain:'#146339',loss:'#a12029',neutral:'#233445'};
function Rows({items}){return items.map(([name,value,bold=false,tone],i)=><View style={[ui.moneyRow,i>0&&{borderTopWidth:1,borderTopColor:colors.line}]} key={name}><Text style={[ui.muted,{flex:1},bold&&ui.tileTitle]}>{name}</Text><Text style={[bold?ui.metricVal:ui.muted,tone&&{color:resultColor[tone]}]}>{value}</Text></View>);}
const saleKinds={band:['Toute la bande','Identité, ventes, charges et résultat'],part:['Un participant','La part d’un seul participant'],all:['Tous les participants','Récapitulatif des parts et résultats']};
const periods={all:'Toute la bande',week:'7 derniers jours',month:'30 derniers jours'};
function Numeric({label,value,onChange,i}){
 return <View style={ui.fill}><Text style={[ui.muted,{fontSize:11}]}>{label}</Text><TextInput accessibilityLabel={label+' de la ligne '+(i+1)} value={value} onChangeText={onChange} keyboardType="number-pad" maxLength={12} style={[ui.input,{minHeight:39,paddingHorizontal:8,paddingVertical:5,fontSize:14}]}/></View>;
}
function Preview({doc}){
 return <View style={[ui.box,{padding:17}]}>
   <View style={{flexDirection:'row',alignItems:'center',gap:10}}><Image accessible={false} source={{uri:doc.brand.logo}} style={{width:38,height:38,borderRadius:8}}/><Text style={[ui.tileTitle,{flexShrink:1}]}>{doc.brand.name}</Text></View>
   <Text style={ui.kicker}>{doc.title}</Text>
   <Text accessibilityRole="header" style={[ui.title,{fontSize:25}]}>{doc.bandName}</Text>
   <Text style={ui.muted}>{doc.kicker}</Text>
   <Text style={ui.muted}>{doc.period}</Text><Text style={[ui.kicker,{textAlign:'right'}]}>{doc.status}</Text>
   {doc.areas.map((section,i)=><View key={i} style={{borderTopWidth:1,borderTopColor:colors.line,paddingTop:10,gap:5}}>
    <View style={[ui.topRow,{gap:8}]}><Text style={[ui.tileTitle,{flex:1}]}>{section.title}</Text>{section.summary&&<Text style={[ui.metricVal,{color:resultColor[section.tone],flexShrink:1,textAlign:'right'}]}>{section.summary}</Text>}</View>
    {section.detail&&<Text style={ui.muted}>{section.detail}</Text>}
    {section.rows&&<Rows items={section.rows.map(x=>[x.label,x.value,x.em,x.tone])}/>}
   </View>)}
   {!!doc.ledger.length&&<View style={{gap:4}}><Section>Détail des dépenses enregistrées</Section>
    <Rows items={doc.ledger.slice(0,12).map(x=>[x.date+' · '+x.label,x.amount])}/>
    {doc.ledger.length>12&&<Text style={ui.muted}>Toutes les lignes de dépense figurent dans le PDF.</Text>}
   </View>}
   {!!doc.notice.length&&<View style={ui.cluster}>{doc.notice.map((x,i)=><Text style={ui.muted} key={i}>{x}</Text>)}</View>}
   <View style={{borderTopWidth:1,borderTopColor:colors.line,paddingTop:8,gap:3}}>
    <Text style={ui.tileTitle}>{doc.exportedBy||'Nom à renseigner'}</Text>
    <Text style={ui.muted}>Personne qui génère le bilan et vérifie les données.</Text>
    <Text style={ui.muted}>{doc.sourceText}</Text><Text style={ui.muted}>{doc.footer}</Text>
   </View>
 </View>;
}
const Sales=forwardRef(function Sales({state,route,go,back,commit},ref){
 const o=access.orgOf(state,route.orgId), farm=o?.farms.find(x=>x.id===route.farmId), b=farm?.bands.find(x=>x.id===route.bandId);
 const isResult=route.name.startsWith('result'),right=isResult?'band.result':'band.sales';
 const writeRight=isResult?'band.result.finance':'band.sales.write';
 const authorized=access.can(o,state.session,right)&&access.canBand(o,state.session,farm,b), canEdit=!!(authorized&&!b?.archived&&access.can(o,state.session,writeRight));
 const managePartners=partners.canManage(o,state.session),readPartners=partners.canRead(o,state.session);
 const canExport=authorized&&access.can(o,state.session,'band.result.export');
 const nav=(name,extra={},opts={})=>go({name,orgId:route.orgId,farmId:route.farmId,bandId:route.bandId,...extra},opts);
 const when=route.saleDate??localToday();
 const date=when;
 const today=localToday();
 const firstDay=b?(b.salesRecords?.[today]?today:today<b.arrivalDate?b.arrivalDate:route.saleDate??today):today;
 const [start,setStart]=useState(firstDay),[end,setEnd]=useState(firstDay);
 const [lines,setLines]=useState(()=>b?sales.saleDraft(b,when,id):[]);
 const latest=useRef(lines),changeFlag=useRef(false),saving=useRef(false),chatOpening=useRef(false);
 const storedSale=b?.salesRecords?.[date],storedDraft=b?.saleDrafts?.[date];
 const sourceSignature=JSON.stringify([storedSale??null,storedDraft??null]);
 useEffect(()=>{
  if(!b||!['sales-edit','sales-read'].includes(route.name)||changeFlag.current||saving.current)return;
  const restored=sales.saleDraft(b,date,id);
  latest.current=restored;setLines(restored);
 },[sourceSignature,date,route.name]);
 const [filter,setFilter]=useState(route.filter??'all'),[filterOpen,setFilterOpen]=useState(false);
 const [kind,setKind]=useState(route.kind??'band'),[person,setPerson]=useState(route.person??null);
 const entry=b?.participants?.find(p=>p.id===route.person);
 const [capital,setCapital]=useState(String(entry?.capital??'')),[withdrawn,setWithdrawn]=useState(String(entry?.withdrawn??''));
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[exporting,setExporting]=useState(false);
 const profileName=(state.localProfile?.id===state.session?state.localProfile?.name:null)??access.memberOf(o,state.session)?.name;
 const namedProfile=typeof profileName==='string'&&!/^(vous|espace local|propriétaire)$/i.test(profileName.trim())?profileName.trim():'';
 const [exportName,setExportName]=useState('');
 const busyExport=useRef(false);
 const rawBack=()=>{
  if(route.name!=='sales-edit'||!changeFlag.current){back();return;}
  Alert.alert('Quitter la saisie ?',isDate(date)?'Votre brouillon reste enregistré pour cette date.':'La date est invalide ; cette saisie n’a pas été enregistrée.',
    [{text:'Continuer la saisie',style:'cancel'},{text:'Garder le brouillon et revenir',onPress:back}]);
 };
 const persist=(apply,after)=>{
   setError('');return commit(s=>access.updateBand(s,route.orgId,route.farmId,route.bandId,apply,writeRight)).then(()=>after?.(),e=>{setError(e.message);throw e;});
 };
 const changeRows=next=>{
  changeFlag.current=true;latest.current=next;setLines(next);
  if(isDate(date)&&date>=b.arrivalDate)persist(x=>sales.saveDraft(x,date,next)).catch(()=>{});
 };
 const save=async()=>{
   if(saving.current||!canEdit||route.name!=='sales-edit')return;
   saving.current=true;
   try{
    if(!isDate(date)){setError('Saisissez une date valide au format AAAA-MM-JJ.');return;}
    if(changeFlag.current)await persist(x=>sales.saveDraft(x,date,latest.current));
    let saved=0,empty=0,remaining=0;
    await persist(x=>{const p=route.period??{start:date,end:date,count:1},drafts=sales.allDrafts(x);const entered=Object.keys(drafts).filter(d=>d>=p.start&&d<=p.end&&sales.saleEntered(drafts[d]));saved=entered.length;empty=p.count-Object.keys(sales.allSales(x)).filter(d=>d>=p.start&&d<=p.end&&!entered.includes(d)).length-saved;const updated=sales.saveSalePeriod(x,p,drafts,id);remaining=updated.live;return updated;});
    if(!saved){setMessage('Aucune nouvelle vente à enregistrer.');return;}
    changeFlag.current=false;
    if(route.period){setMessage((saved===1?'Ventes enregistrées pour 1 jour.':'Ventes enregistrées pour '+saved+' jours.')+(empty>0?' '+empty+' jour'+(empty===1?' vide ignoré.':'s vides ignorés.') : '')+(remaining<0?' Écart de stock : '+fmt(-remaining)+' sujet(s) à vérifier. Vos déclarations sont conservées.':''));}else{nav('sales-saved',{saleDate:date},{replace:true});}
   }catch(e){setError(e.message);
   }finally{saving.current=false;}
 };
 const saveAll=async()=>{
  if(saving.current||!canEdit||route.name!=='sales')return;
  saving.current=true;setMessage('');
  try{
   let result;
   await persist(x=>{result=sales.saveAllDrafts(x,id);return result.band;});
   const count=result.saved.length;
   const summary=count===0?'Aucun brouillon complet à enregistrer.':count===1?'Ventes enregistrées pour 1 jour.':'Ventes enregistrées pour '+count+' jours.';
   setMessage(summary+(result.empty.length?' '+result.empty.length+' brouillon(s) vide(s) conservé(s).':'')+(result.band.live<0?' Écart de stock : '+fmt(-result.band.live)+' sujet(s) à vérifier.':'')+(result.failed.length?' '+result.failed.length+' brouillon(s) à compléter, conservé(s).':''));
   if(result.failed.length)setError(result.failed.map(x=>dateText(x.date)+' : '+x.message).join('\n'));
  }catch(e){setError(e.message);}finally{saving.current=false;}
 };
 useImperativeHandle(ref,()=>({save,requestBack:rawBack}));
 if(!authorized)return <Intro title="Activité indisponible" caption="Ce compte ne possède pas cet accès pour la bande ouverte."/>;
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 const salesRows=Object.values(sales.allSales(b)).sort((x,y)=>y.date.localeCompare(x.date));
 const net=effectiveAmount(b,'sales');
 const K=b.name+' / '+(isResult?'Résultat':'Ventes');
 const saleOn=sales.allSales(b)[when];
 const historical=b.sales>0;
 const stock=b.live+(saleOn?.quantity??0);
 const pendingSales=adjustments(b).filter(x=>x.target==='sales');
 const sold=b.received-b.deaths-b.consumed-b.live;
 const onLine=(line,k,v)=>changeRows(latest.current.map(x=>x.id===line?{...x,[k]:v.replace(/\D/g,'')}:x));
 const saleRow=x=><Tile key={x.date} title={dateText(x.date)+' · '+x.lines.length+' ligne'+(x.lines.length===1?'':'s')} detail={fmt(x.quantity)+' poulets vendus · '+cash(x.net)} onPress={()=>nav(canEdit?'sales-edit':'sales-read',{saleDate:x.date})}/>;
 if(route.name==='sales'){
  const draftDates=Object.keys(sales.allDrafts(b)).sort().reverse();
  return <><Intro kicker={K} title="Ventes de la bande" caption="Ajoutez des lignes sans quitter la saisie."/>
   {card('Ventes à ce jour',fmt(sold)+' poulets vendus · hors brouillons',cash(net))}
   {b.live<0&&<Text style={ui.note}>Écart de stock : {fmt(-b.live)} sujet(s) à vérifier. Les ventes déclarées sont conservées.</Text>}
   {canEdit&&<Action label="Enregistrer des ventes" onPress={()=>nav('sales-period')}/>}
   {canEdit&&draftDates.length>0&&<Action label="Enregistrer tous les brouillons" onPress={saveAll}/>}
   {!!message&&<Text accessibilityLiveRegion="polite" style={ui.note}>{message}</Text>}{err}
   {canEdit&&draftDates.map(d=><Tile key={d} title={'Reprendre le brouillon du '+dateText(d)} onPress={()=>nav('sales-edit',{saleDate:d})}/>)}
   <Section>Dernières écritures</Section>{salesRows.length?salesRows.slice(0,4).map(saleRow):<Text style={ui.muted}>Aucune vente détaillée enregistrée sur ce téléphone.</Text>}
   <Tile title="Bilan des ventes" detail="Quantités par prix et recette totale" onPress={()=>nav('sales-summary')}/>
  </>;
 }
 if(route.name==='sales-period'){
  if(!canEdit)return <Intro title="Ventes en lecture seule"/>;
  return <><Intro kicker={K} title="Choisir une période"/><PeriodFields b={b} start={start} end={end} setStart={setStart} setEnd={setEnd} existing={sales.allSales(b)}/>
   {err}<Action label="Ouvrir les formulaires" onPress={()=>{try{const p=period(b,start,'end',end);nav('sales-edit',{saleDate:p.start,period:p},{replace:true});}catch(e){setError(e.message);}}}/>
  </>;
 }
 if(route.name==='sales-edit'||route.name==='sales-read'){
  if(route.name==='sales-edit'&&!canEdit)return <Intro title="Ventes en lecture seule"/>;
  const totals=sales.compute(lines,{partial:true});
  const actual=sales.allSales(b)[date];
  const p=route.period,prev=addDays(date,-1),next=addDays(date,1);
  const editable=route.name==='sales-edit'&&canEdit;
  const cumulative=sales.cumulativeSales(b,date,{includeDrafts:editable,...(editable&&changeFlag.current?{currentLines:lines}:{})});
  const show=d=>nav('sales-edit',{saleDate:d,period:p},{replace:true});
  const openChat=async()=>{if(chatOpening.current||saving.current)return;chatOpening.current=true;try{if(editable&&changeFlag.current)await persist(x=>sales.saveDraft(x,date,latest.current));go({name:'company-chat-context',orgId:route.orgId,farmId:route.farmId,bandId:route.bandId,kind:'sale',date});}catch(e){setError(e.message);}finally{chatOpening.current=false;}};
  return <><Intro kicker={K} title={editable?'Enregistrer des ventes':'Consulter les ventes'} caption={editable?'Saisissez vos ventes puis enregistrez tous les jours en une seule fois.':undefined}/>
   <Tile title={dateText(date)} detail={'Jour '+bandDay(b,date)+(p&&p.count>1?' · '+(bandDay(b,date)-bandDay(b,p.start)+1)+' sur '+p.count+' jours':'')}/>
   <View style={{alignSelf:'flex-end'}}><Action compact mode="quiet" label="Chat de cette journée" onPress={openChat}/></View>
   {editable&&p&&<View style={ui.topRow}><Action compact mode="quiet" label="‹ Jour précédent" disabled={prev<p.start} onPress={()=>show(prev)}/><Action compact mode="quiet" label="Jour suivant ›" disabled={next>p.end} onPress={()=>show(next)}/></View>}
   {editable?lines.map((line,i)=>{
    const one=sales.compute([line],{partial:true});
    return <View style={ui.box} key={line.id}><View style={ui.topRow}><Text style={ui.tileTitle}>Ligne {i+1}</Text><Text style={ui.metricVal}>{cash(one.net)}</Text></View>
     <View style={ui.pair}><Numeric label="Quantité" value={line.quantity} onChange={v=>onLine(line.id,'quantity',v)} i={i}/><Numeric label="Prix unitaire" value={line.unitPrice} onChange={v=>onLine(line.id,'unitPrice',v)} i={i}/><Numeric label="Remise" value={line.discount} onChange={v=>onLine(line.id,'discount',v)} i={i}/></View>
     {lines.length>1&&<View style={{alignSelf:'flex-start'}}><Action compact mode="bare" label={'Retirer la ligne '+(i+1)} onPress={()=>changeRows(latest.current.filter(x=>x.id!==line.id))}/></View>}
    </View>;
   }):actual?.lines.map((line,i)=><Tile key={line.id} title={'Ligne '+(i+1)+' · '+cash(line.net)} detail={fmt(line.quantity)+' poulets · '+cash(line.unitPrice)+' par poulet · Remise '+cash(line.discount)}/>)}
   {editable&&<Action label="＋ Ajouter une ligne dans cet écran" mode="outline" onPress={()=>changeRows([...latest.current,{id:id(),label:'',quantity:'',unitPrice:'',discount:''}])}/>}
   {card('Total de la saisie',fmt(totals.quantity)+' poulets · Remise totale de '+cash(totals.discount),cash(totals.net))}
   {card('Cumul des ventes jusqu’au '+dateText(date)+(cumulative.provisional?' · Provisoire':''),cumulative.overflow?'Limite de calcul dépassée':fmt(cumulative.quantity)+' poulets vendus · recette nette',cumulative.overflow?'À vérifier':cash(cumulative.net))}
   {cumulative.incomplete&&!cumulative.overflow&&<Text style={ui.note}>Saisies incomplètes : le cumul est provisoire. Les quantités renseignées sont incluses et seuls les montants calculables sont comptés.</Text>}
   {historical&&<Text style={ui.muted}>Les anciennes ventes non datées ne sont pas incluses dans ce cumul journalier.</Text>}{message&&<Text accessibilityLiveRegion="polite" style={ui.note}>{message}</Text>}{err}
   {editable&&<Action label={p&&p.count>1?'Tout enregistrer':'Enregistrer'} onPress={save}/>}
  </>;
 }
 if(route.name==='sales-stock')return <><Intro kicker={K} title="Reprendre vos ventes" caption="Les déclarations peuvent être enregistrées même si le stock est insuffisant."/><Action label="Revenir à la saisie" onPress={back}/></>;
 if(route.name==='sales-saved')return <><Intro kicker={K} title="Ventes enregistrées" caption={dateText(when)}/>{saleOn&&card('Vente enregistrée',fmt(saleOn.quantity)+' poulets · Stock restant : '+fmt(b.live),cash(saleOn.net))}{b.live<0&&<Text style={ui.note}>Écart de stock : {fmt(-b.live)} sujet(s) à vérifier. Vente enregistrée.</Text>}<Action label="Revenir aux ventes" onPress={back}/></>;
 if(['sales-summary','sales-days','sales-price','sales-adjustments'].includes(route.name)){
  const bound=filter==='all'?null:addDays(localToday(),filter==='week'?-6:-29);
  const selected=salesRows.filter(x=>!bound||x.date>=bound);
  const group={};
  selected.forEach(x=>x.lines.forEach(row=>{const z=group[row.unitPrice]??{qty:0,gross:0,discount:0};z.qty+=row.quantity;z.gross+=row.gross;z.discount+=row.discount;group[row.unitPrice]=z;}));
  const qty=selected.reduce((n,x)=>n+x.quantity,0);
  const chosenAdjust=pendingSales.filter(x=>!bound||x.createdAt.slice(0,10)>=bound);
  const netFor=bound?selected.reduce((n,x)=>n+x.net,0)+chosenAdjust.reduce((n,x)=>n+x.amount,0):net;
  if(route.name==='sales-adjustments')return <><Intro kicker={K} title="Ajustements nets"/>{chosenAdjust.length?chosenAdjust.map(x=><Tile key={x.id} title={signed(x.amount)} detail={dateText(x.createdAt.slice(0,10))+' · '+x.reason}/>):<Text style={ui.muted}>Aucun ajustement sur cette période.</Text>}</>;
  if(route.name==='sales-days'||route.name==='sales-price')return <><Intro kicker={K} title={route.name==='sales-price'?'Ventes au prix de '+cash(route.price):'Jours de vente'} caption={periods[filter]}/>
   {selected.filter(x=>route.name==='sales-days'||x.lines.some(y=>y.unitPrice===route.price)).map(saleRow)}
   {!selected.some(x=>route.name==='sales-days'||x.lines.some(y=>y.unitPrice===route.price))&&<Text style={ui.muted}>Aucun jour de vente pour cette sélection.</Text>}
  </>;
  return <><Intro kicker={K} title="Bilan des ventes" caption="Quantités regroupées par prix de vente."/>
   <Text style={ui.fieldLabel}>Période</Text><Tile title={periods[filter]} onPress={()=>setFilterOpen(!filterOpen)}/>
   {filterOpen&&Object.keys(periods).map(k=><Tile key={k} title={periods[k]} onPress={()=>{setFilter(k);setFilterOpen(false);}}/>)}
   {card('Recette nette',fmt(bound?qty:sold)+' poulets vendus',cash(netFor))}
   <Section>Prix unitaire</Section>
   {Object.entries(group).map(([price,data])=><Tile key={price} title={cash(Number(price))+' · '+fmt(data.qty)+' poulets'} detail={cash(data.gross)+' avant remises'} onPress={()=>nav('sales-price',{filter,price:Number(price)})}/>)}
   {!Object.keys(group).length&&<Text style={ui.muted}>Aucune ligne détaillée pour la période.</Text>}
   {!bound&&historical&&<Tile title="Ventes antérieures reprises" detail={cash(b.sales)+' · montant de départ non ventilé'}/>}
   <Tile title="Ajustements nets" detail={signed(chosenAdjust.reduce((n,x)=>n+x.amount,0))+' · Voir la trace'} onPress={()=>nav('sales-adjustments',{filter})}/>
   <Action mode="outline" label="Voir les jours de vente" onPress={()=>nav('sales-days',{filter})}/>
  </>;
 }
 let r;try{r=result.getResult(b);}catch(e){return <Intro title="Bilan à vérifier" caption={e.message}/>;}
 const resultCaption=(r.resultat<0?'Perte':'Bénéfice')+(r.provisoire?' provisoire':r.resultat<0?' finale':' final');
 if(route.name==='result'){
   const prices=journal(b).filter(x=>x.amount===null),canSeeExpenses=access.can(o,state.session,'band.expenses');
   const openPrices=()=>prices.length===1&&prices[0].category==='vet'?nav('expense-price',{rowId:prices[0].id}):nav('expense-pending');
   return <><Intro kicker={K} title="Résultat de la bande" caption={b.archived?'Bande archivée · lecture seule.':'Situation provisoire tant que la bande est en cours.'}/>
    {card(resultCaption,'Ventes nettes moins charges.',cash(r.resultat))}
    <View style={ui.pair}><View style={ui.fill}><Tile title="Ventes" detail={cash(r.recettes)}/></View><View style={ui.fill}><Tile title="Charges" detail={cash(r.chargesConfirmees)}/></View></View>
    {!!r.chargesSansPrix&&<Tile tint title={r.chargesSansPrix===1?'Un prix manque':'Prix manquants : '+r.chargesSansPrix} detail="Ces dépenses ne sont pas incluses dans le bénéfice." onPress={canSeeExpenses?openPrices:undefined}/>}
    <Tile title="Résultat par participant" detail={(b.participants?.length??0)+' participants · Part au prorata des sujets'} onPress={()=>nav('result-people')}/>
    {access.can(o,state.session,'band.expenses')&&<Tile title="Détail des charges" detail="Dépenses manuelles et charges calculées" onPress={()=>nav('expenses')}/>}
    {canExport&&<Action label="Exporter un PDF" onPress={()=>nav('result-export')}/>}
   </>;
 }
 if(route.name==='result-people'){
   const who=r.participants.find(p=>p.id===person)??r.participants[0];
   const linked=b.participants?.find(x=>x.id===who?.id)?.partnerLink;
   const account=readPartners&&linked?partners.accountOf(o,linked.accountId):null;
   let global=null;try{if(account)global=partners.ledger(o,account.id).balance;}catch{};
   return <><Intro kicker={K} title="Résultat par participant" caption="Les parts viennent des sujets attribués."/>
    {card(r.resultat<0?'Perte répartie':'Bénéfice réparti',fmt(b.received-(r.ecartAttribution??b.received))+' / '+fmt(b.received)+' sujets attribués'+(r.ecartAttribution===0?' · Écart 0 FCFA':''),r.ecartAttribution===0?cash(r.resultat):'Répartition à vérifier')}
    {r.participants.map(p=><Tile key={p.id} title={p.name+' · '+fmt(p.sujets)+' sujets · '+fmt(p.pourcentage)+' %'} detail={(p.resultat<0?'Perte : ':'Bénéfice : ')+cash(p.resultat)} onPress={()=>setPerson(p.id)}/>)}
    {!who&&<Text style={ui.note}>La répartition doit correspondre à l’effectif initial. Aucune part n’est calculée tant que l’écart subsiste.</Text>}
    {who&&<View style={ui.box}><Text style={ui.tileTitle}>Capital et retraits · {who.name}</Text><Text style={ui.muted}>Capital et résultat de cette bande.</Text><Rows items={[[ 'Capital initial',cash(who.capitalInitial)],...(who.apports!==undefined?[['Apports complémentaires',cash(who.apports)]]:[]),['Part de résultat',signed(who.resultat)],['Montant retiré',cash(who.retrait)],['Solde restant',cash(who.soldeRestant),true]]}/>
     {canEdit&&(!linked||managePartners)&&<Action compact mode="quiet" label="Modifier le capital et les retraits" onPress={()=>nav('result-finance',{person:who.id})}/>}
     <Tile title="Mouvements du participant" detail="Apports, retraits, prêts, construction et autres libellés" onPress={()=>nav('partners-band-detail',{person:who.id})}/>
     {account&&<Tile tint title={'Compte global · '+account.name} detail={global===null?'Solde à vérifier':cash(global)} onPress={()=>nav('partners-detail',{accountId:account.id})}/>}
     {!linked&&canEdit&&managePartners&&<Action compact mode="outline" label="Associer un compte partenaire" onPress={()=>nav('partners-link',{person:who.id})}/>}
     {linked&&canEdit&&managePartners&&<Action compact mode="quiet" label="Corriger l’association" onPress={()=>Alert.alert('Dissocier ce compte ?', 'La bande et le capital initial sont conservés. La liaison ne peut être retirée que si aucun mouvement n’y a été reporté.',[{text:'Annuler',style:'cancel'},{text:'Dissocier',onPress:()=>commit(s=>partners.unlink(s,o.id,farm.id,b.id,who.id)).catch(e=>Alert.alert('Association conservée',e.message))}])}/>}

    </View>}
    {canExport&&!!r.participants.length&&<Action label="Exporter le récapitulatif" mode="outline" onPress={()=>nav('result-preview',{kind:'all'})}/>}
   </>;
 }
 if(route.name==='result-finance'){
   if(!canEdit||!entry||(entry.partnerLink&&!managePartners))return <Intro title="Modification non autorisée"/>;
   const p=r.participants.find(x=>x.id===entry.id);
   const account=entry.partnerLink?partners.accountOf(o,entry.partnerLink.accountId):null;
   let global=null;try{if(account)global=partners.ledger(o,account.id).balance;}catch{};
   return <><Intro kicker={K} title={'Capital et retraits · '+entry.name}/>
    <Field label="Capital initial (FCFA)" value={capital} onChangeText={setCapital} keyboardType="number-pad" maxLength={15}/>
    {account&&global!==null&&<Tile tint title="Capital global actualisé" detail={cash(global)+' · Information uniquement. Le capital initial de cette bande est conservé.'}/>}
    <Field label="Montant retiré (hors mouvements détaillés, FCFA)" value={withdrawn} onChangeText={setWithdrawn} keyboardType="number-pad" maxLength={15}/>
    {p&&<Tile tint title="Part du résultat" detail={signed(p.resultat)}/>}
    <Text style={ui.note}>Solde de la bande = capital initial + apports complémentaires + résultat individuel − retraits. Le capital initial reste distinct du compte global.</Text>{err}
    <Action label="Enregistrer" onPress={()=>persist(x=>sales.participantFinance(x,entry.id,{capital,withdrawn}),back).catch(()=>{})}/>
   </>;
 }
 if(route.name==='result-export'){
   if(!canExport)return <Intro title="Export non autorisé"/>;
   const formatDisabled=kind!=='band'&&!r.participants.length;
   return <><Intro kicker={K} title="Exporter un PDF" caption="Choisissez le document à transmettre."/>
    {Object.entries(saleKinds).map(([k,[label,detail]])=><Tile key={k} title={(k===kind?'● ':'○ ')+label} detail={detail} onPress={()=>setKind(k)}/>)}
    {kind==='part'&&r.participants.map(p=><Tile key={p.id} title={(p.id===person?'● ':'○ ')+p.name} detail={fmt(p.sujets)+' sujets'} onPress={()=>setPerson(p.id)}/>)}
    <Tile tint title="État du bilan" detail={'Le PDF indique si le résultat est provisoire.\nSeules les données autorisées sont exportées.'}/>
    {formatDisabled&&<Text style={ui.note}>Complétez d’abord la répartition des participants.</Text>}
    <Action label="Prévisualiser le PDF" disabled={formatDisabled||(kind==='part'&&!r.participants.some(p=>p.id===person))} onPress={()=>nav('result-preview',{kind,person})}/>
    <Action mode="outline" label="Revenir au résultat" onPress={back}/>
   </>;
 }
 if(route.name==='result-preview'){
   if(!canExport)return <Intro title="Export non autorisé"/>;
   let doc;try{doc=pdf.buildDocument(b,route.kind,route.person,{orgName:o.name,farmName:farm.name,issuedDate:localToday(),exportedBy:namedProfile||exportName});}catch(e){return <Intro title="Aperçu indisponible" caption={e.message}/>;}
   const exportPdf=async(action)=>{
    if(busyExport.current)return;
    busyExport.current=true;setExporting(true);setError('');setMessage('');
    try{
       if(action==='chat'){
        const file=await Print.printToFileAsync({html:pdf.documentHtml(doc),width:595,height:842});
        nav('company-chat-pdf',{pdfUri:file.uri,pdfName:doc.fileName,sourceKind:route.kind});
        return;
       }
       const saf=Platform.OS==='android'?StorageAccessFramework:null;
       const outcome=await pdf.exportDocument(doc,action,{
        print:options=>Print.printToFileAsync(options),
        canShare:()=>Sharing.isAvailableAsync(),
        shareNamed:async(uri,name)=>{
         const named=new PdfFile(Paths.cache,name);
         const source=new PdfFile(uri);
         if(named.exists)named.delete();
         source.copy(named);
         await Sharing.shareAsync(named.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Envoyer le PDF vers…'});
        },
        pickFolder:saf?.requestDirectoryPermissionsAsync?()=>saf.requestDirectoryPermissionsAsync():null,
        createFile:(...args)=>saf.createFileAsync(...args),
        writeBase64:(uri,base64)=>saf.writeAsStringAsync(uri,base64,{encoding:EncodingType.Base64}),
       });
       if(outcome==='saved')setMessage('PDF enregistré dans le dossier choisi.');
       if(outcome==='cancelled')setMessage('Aucun fichier enregistré.');
    }catch{setError('Le PDF n’a pas pu être enregistré. Réessayez depuis l’aperçu.');}
    finally{busyExport.current=false;setExporting(false);}
   };
   return <>{!namedProfile&&<Field label="Nom de la personne responsable de l’export" value={exportName} onChangeText={setExportName} maxLength={90}/>}
    <Preview doc={doc}/><Tile title="Nom du fichier" detail={doc.fileName}/><View style={ui.cluster}><Action label={exporting?'Préparation du PDF…':'Télécharger le PDF'} disabled={exporting||!doc.exportedBy} onPress={()=>exportPdf('save')}/><Action mode="outline" label="Envoyer vers…" disabled={exporting||!doc.exportedBy} onPress={()=>exportPdf('share')}/>
    <Action mode="outline" label="Envoyer dans le chat de l’entreprise" disabled={exporting||!doc.exportedBy} onPress={()=>exportPdf('chat')}/></View>
    {message&&<Text style={ui.note} accessibilityLiveRegion="polite">{message}</Text>}{err}<Text style={[ui.muted,{textAlign:'center'}]}>Les montants sont exprimés en francs CFA.</Text></>;
 }
 return <Intro title="Activité indisponible"/>;
});
export default Sales;
