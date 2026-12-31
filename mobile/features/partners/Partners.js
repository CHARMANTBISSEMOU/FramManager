import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,Toggle,colors,ui} from '../access/chrome';
const access=require('../access/model.cjs'),p=require('./model.cjs'),m=require('./movements.cjs');
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,11);
const today=m.today;
const money=n=>new Intl.NumberFormat('fr-FR').format(n)+' FCFA';
const signed=n=>(n>0?'+':'')+money(n);
function Value({label,amount,bold=false}){return <View style={ui.moneyRow}><Text style={{flex:1,color:colors.quiet}}>{label}</Text><Text style={[bold?ui.metricVal:ui.muted,{color:amount<0?colors.red:colors.navy}]}>{money(amount)}</Text></View>;}
export default function Partners({state,route,go,back,commit}){
 const o=access.orgOf(state,route.orgId),f=o?.farms.find(x=>x.id===route.farmId),b=f?.bands.find(x=>x.id===route.bandId),person=b?.participants?.find(x=>x.id===route.person);
 const account=p.accountOf(o,route.accountId),manage=p.canManage(o,state.session),read=p.canRead(o,state.session);
 const bandRead=!!(person&&access.canBand(o,state.session,f,b)&&access.can(o,state.session,'band.result'));
 const bandWrite=!!(bandRead&&!b.archived&&access.can(o,state.session,'band.result.finance')&&(!person.partnerLink||manage));
 const rows=route.name==='partners-band-movement'?person?.capitalMovements??[]:account?.movements??[];
 const previous=rows.find(x=>x.id===route.rowId);
 const [name,setName]=useState(account?.name??(route.name==='partners-create-link'?person?.name??'':'')),[opening,setOpening]=useState(String(route.name==='partners-correct-opening'?account?.opening??0:route.name==='partners-create-link'?person?.capital??0:0));
 const [date,setDate]=useState(()=>route.name==='partners-create-link'?b?.arrivalDate??today():previous?.date>today()?previous.date:today()),[amount,setAmount]=useState(''),[direction,setDirection]=useState(route.kind==='out'?'out':'in'),[label,setLabel]=useState(m.labels[route.kind==='out'?'out':'in'][0]),[note,setNote]=useState('');
 const [labelOpen,setLabelOpen]=useState(false),[chosen,setChosen]=useState(null),[includePrevious,setIncludePrevious]=useState(route.name==='partners-create-link'),[useBalance,setUseBalance]=useState(p.canSnapshot(person));
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),newId=useRef(uid());
 const nav=(n,extra={})=>go({name:n,orgId:o?.id,accountId:route.accountId,...extra});
 const save=async(fn,after=back)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await commit(fn);after?.();}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}};
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 if(route.name==='partners-organisations'){
  const companies=p.organisations(state);
  return <><Intro title="Comptes des partenaires" caption="Choisissez l’entreprise. Ses comptes sont communs à toutes ses fermes."/>
   {companies.map(org=><Tile key={org.id} title={org.name} detail={p.accounts(org).length+' compte(s)'} onPress={()=>go({name:'partners-home',orgId:org.id})}/>)}
   {!companies.length&&<Text style={ui.note}>Aucun compte partenaire accessible. Le PDG peut accorder les droits depuis les rôles de l’entreprise.</Text>}</>;
 }
 if(route.name==='partners-home'){
  if(!read)return <Intro title="Comptes indisponibles"/>;
  return <><Intro title="Comptes des partenaires" kicker={o.name} caption="Un compte par partenaire, partagé entre les fermes de cette entreprise."/>
   {p.accounts(o).map(a=>{let balance;try{balance=p.ledger(o,a.id).balance;}catch{}return <Tile key={a.id} title={a.name} detail={balance===undefined?'Solde à vérifier':money(balance)} onPress={()=>nav('partners-detail',{accountId:a.id})}/>;})}
   {!p.accounts(o).length&&<Text style={ui.note}>Aucun compte pour le moment. Les anciens participants ne sont pas associés automatiquement.</Text>}
   {manage&&<Action label="＋ Créer un compte partenaire" onPress={()=>nav('partners-create')}/>}</>;
 }
 if(route.name==='partners-create'||route.name==='partners-rename'){
  if(!manage||route.name==='partners-rename'&&!account)return <Intro title="Action non autorisée"/>;
  const editing=route.name==='partners-rename';
  return <><Intro title={editing?'Modifier le nom':'Nouveau compte partenaire'} kicker={o.name}/>
   <Field label="Nom du partenaire" value={name} onChangeText={setName} maxLength={70}/>
   {!editing&&<><Field label="Capital de départ (FCFA)" value={opening} onChangeText={setOpening} keyboardType="number-pad" maxLength={15}/>
   <Field label="Date du solde de départ (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
   <Text style={ui.note}>Saisissez le capital réel à cette date, avant les mouvements que vous enregistrerez. Les capitaux initiaux des bandes ne sont pas ajoutés une seconde fois.</Text></>}
   {err}<Action disabled={busy} label="Enregistrer" onPress={()=>save(s=>editing?p.rename(s,o.id,account.id,name):p.create(s,o.id,{id:newId.current,name,opening,date}))}/></>;
 }
 if(route.name==='partners-correct-opening'){
  if(!manage||!account)return <Intro title="Action non autorisée"/>;
  return <><Intro title="Corriger le capital de départ" kicker={account.name} caption="Rectifiez une erreur de saisie. Cette opération n’est pas un nouvel apport."/>
   <Tile title="Capital actuellement enregistré" detail={money(account.opening)+' · '+account.openingDate}/>
   <Field label="Capital de départ corrigé (FCFA)" value={opening} onChangeText={setOpening} keyboardType="number-pad" maxLength={15}/>
   <Field label="Motif de la correction" value={note} onChangeText={setNote} maxLength={300} multiline/>
   <Text style={ui.note}>Les mouvements, retraits et capitaux historiques des bandes restent intacts. Le solde global est recalculé et la correction est conservée.</Text>
   {err}<Action disabled={busy} label="Enregistrer la correction" onPress={()=>save(s=>p.correctOpening(s,o.id,account.id,{id:newId.current,expected:account.opening,opening,note}))}/></>;
 }
 if(route.name==='partners-create-link'){
  if(!manage||!bandWrite||person.partnerLink)return <Intro title="Association indisponible"/>;
  return <><Intro title="Créer et associer ce compte" kicker={b.name+' / '+person.name} caption="Le compte sera immédiatement visible dans Paramètres → Comptes des partenaires."/>
   <Field label="Nom du partenaire" value={name} onChangeText={setName} maxLength={70}/>
   <Field label="Capital de départ (FCFA)" value={opening} onChangeText={setOpening} keyboardType="number-pad" maxLength={15}/>
   <Field label="Date du solde de départ (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
   <Toggle title="Inclure les retraits et mouvements déjà saisis" detail="Laissez activé si le capital correspond au début de la bande. Désactivez si ces mouvements sont déjà inclus dans le capital saisi." value={includePrevious} onChange={setIncludePrevious}/>
   <Text style={ui.note}>Le capital initial de la bande, s’il existe, est conservé. La création et l’association sont enregistrées ensemble.</Text>
   {err}<Action disabled={busy} label="Créer et associer" onPress={()=>save(s=>p.createAndLink(s,o.id,f.id,b.id,person.id,{id:newId.current,name,opening,openingDate:date,includePrevious}))}/></>;
 }
 if(route.name==='partners-detail'){
  if(!read||!account)return <Intro title="Compte indisponible"/>;
  let total;try{total=p.ledger(o,account.id);}catch(e){return <><Intro title={account.name}/><Text style={ui.error}>{e.message}</Text></>;}
  const reversals=new Map((account.movements??[]).filter(x=>x.reverses).map(x=>[x.reverses,x]));
  return <><Intro title={account.name} kicker={o.name+' / Compte partenaire'}/>
   <View style={[ui.box,{backgroundColor:colors.soft}]}><Text style={ui.muted}>Capital global actualisé</Text><Text style={[ui.title,total.balance<0&&{color:colors.red}]}>{money(total.balance)}</Text>
    <Value label="Capital de départ" amount={account.opening}/>{account.openingDate>today()&&<Text style={ui.note}>Ce solde de départ ne sera effectif que le {account.openingDate}.</Text>}<Value label="Total des entrées" amount={total.income}/><Value label="Total des sorties" amount={total.outgoing}/>{!!total.pending&&<><Value label="Dont résultat provisoire net" amount={total.provisionalResult}/><Value label="Capital hors résultats provisoires" amount={total.confirmedBalance}/></>}
    <Text style={ui.muted}>{total.linkedBands} bande(s) liée(s) · {total.pending} résultat(s) non définitif(s)</Text>
    {!!total.future&&<Text style={ui.note}>{total.future} mouvement(s) futur(s), non compris dans le solde actuel.</Text>}
   </View>
   {total.balance<0&&<Text style={ui.error}>Le solde est négatif : vérifiez les mouvements. Aucune déclaration n’a été rejetée.</Text>}
   <Text style={ui.note}>Le capital actualisé inclut les résultats provisoires des bandes liées. Ils sont recalculés à chaque saisie, puis deviennent définitifs à la clôture complète. Ce capital n’est pas nécessairement disponible en caisse.</Text>
   {manage&&<><View style={ui.pair}><View style={ui.fill}><Action label="＋ Entrée" onPress={()=>nav('partners-movement',{kind:'in'})}/></View><View style={ui.fill}><Action label="− Sortie" mode="outline" onPress={()=>nav('partners-movement',{kind:'out'})}/></View></View>
    <Action compact mode="outline" label="Corriger le capital de départ" onPress={()=>nav('partners-correct-opening')}/><Action compact mode="quiet" label="Modifier le nom" onPress={()=>nav('partners-rename')}/></>}
   {!!account.openingHistory?.length&&<><Section>Corrections du capital de départ</Section>{account.openingHistory.slice().reverse().map(row=><Tile key={row.id} title={money(row.before)+' → '+money(row.after)} detail={row.date+' · '+row.note}/>)}</>}
   <Section>Historique des mouvements</Section>
   {!total.rows.length&&<Text style={ui.muted}>Aucun mouvement enregistré.</Text>}
   {total.rows.map(row=><View key={row.key} style={ui.box}><View style={ui.moneyRow}><Text style={[ui.tileTitle,{flex:1}]}>{row.label}</Text><Text style={{fontWeight:'800',color:row.delta<0?colors.red:colors.green}}>{signed(row.delta)}</Text></View>
    <Text style={ui.muted}>{row.date} · {row.origin}{row.scheduled?' · À venir':''}</Text>{row.provisional&&<Text style={ui.muted}>{row.missingPrices?row.missingPrices+' prix manquant(s) · Estimation':'Estimation · non définitive'}</Text>}{!!row.note&&<Text style={ui.muted}>{row.note}</Text>}
    {manage&&row.editable&&!row.reverses&&!reversals.has(row.id)&&<Action compact mode="quiet" label="Annuler par contre-écriture" onPress={()=>nav('partners-movement',{rowId:row.id})}/>}
    {row.editable&&reversals.has(row.id)&&<Text style={ui.badge}>{reversals.get(row.id).date>today()?'Annulation prévue':'Annulé'}</Text>}
   </View>)}
   </>;
 }
 if(route.name==='partners-band-detail'){
  if(!bandRead)return <Intro title="Mouvements indisponibles"/>;
  const moves=person.capitalMovements??[],totals=m.totals(moves),reversals=new Map(moves.filter(x=>x.reverses).map(x=>[x.reverses,x]));
  const bandNav=(extra)=>go({name:'partners-band-movement',orgId:o.id,farmId:f.id,bandId:b.id,person:person.id,...extra});
  return <><Intro title="Mouvements du participant" kicker={b.name+' / '+person.name}/>
   <View style={[ui.box,{backgroundColor:colors.soft}]}><Value label="Apports complémentaires" amount={totals.in}/><Value label="Sorties complémentaires" amount={totals.out}/></View>
   {bandWrite&&<View style={ui.pair}><View style={ui.fill}><Action label="＋ Entrée" onPress={()=>bandNav({kind:'in'})}/></View><View style={ui.fill}><Action label="− Sortie" mode="outline" onPress={()=>bandNav({kind:'out'})}/></View></View>}
   <Section>Historique</Section>
   {!moves.length&&<Text style={ui.muted}>Aucun mouvement complémentaire.</Text>}
   {moves.slice().reverse().map(row=><View key={row.id} style={ui.box}><View style={ui.moneyRow}><Text style={[ui.tileTitle,{flex:1}]}>{row.label}</Text><Text style={{fontWeight:'800',color:row.direction==='out'?colors.red:colors.green}}>{signed(m.signed(row))}</Text></View><Text style={ui.muted}>{row.date}{row.date>today()?' · À venir':''}</Text>{!!row.note&&<Text style={ui.muted}>{row.note}</Text>}
    {bandWrite&&!row.reverses&&!reversals.has(row.id)&&<Action compact mode="quiet" label="Annuler par contre-écriture" onPress={()=>bandNav({rowId:row.id})}/>}
    {reversals.has(row.id)&&<Text style={ui.badge}>{reversals.get(row.id).date>today()?'Annulation prévue':'Annulé'}</Text>}
   </View>)}
   </>;
 }
 if(route.name==='partners-link'){
  if(!manage||!bandWrite||person.partnerLink)return <Intro title="Association indisponible"/>;
  const list=p.accounts(o).filter(a=>!b.participants.some(x=>x.id!==person.id&&x.partnerLink?.accountId===a.id));
  return <><Intro title="Associer un compte partenaire" kicker={b.name+' / '+person.name} caption="Associez une identité existante. Aucun rapprochement automatique par nom."/>
   {list.map(a=><Tile key={a.id} title={(chosen===a.id?'● ':'○ ')+a.name} detail={"Capital actualisé : "+money(p.ledger(o,a.id).balance)+" · hors provisoire : "+money(p.ledger(o,a.id).confirmedBalance)} onPress={()=>setChosen(a.id)}/>)}
   {!list.length&&<Text style={ui.note}>Aucun autre compte disponible. Vous pouvez créer le compte de ce participant ici.</Text>}
   <Action mode="outline" label="Créer un compte pour ce participant" onPress={()=>go({name:'partners-create-link',orgId:o.id,farmId:f.id,bandId:b.id,person:person.id},{replace:true})}/>
   <Toggle title="Inclure les retraits et mouvements déjà saisis" detail="Activez uniquement si ces montants ne sont pas déjà inclus dans le capital de départ. Les mouvements datés avant le départ restent exclus." value={includePrevious} onChange={setIncludePrevious}/>
   {p.canSnapshot(person)?<Toggle title="Reprendre le capital global comme capital initial" detail="Copie du capital hors résultats provisoires avant association, sans créer de nouvel apport." value={useBalance} onChange={setUseBalance}/>:<Text style={ui.note}>Le capital initial et les mouvements déjà saisis sont conservés. Le solde global ne les remplace pas.</Text>}
   {err}<Action disabled={busy||!chosen} label="Associer le compte" onPress={()=>save(s=>p.link(s,o.id,f.id,b.id,person.id,{accountId:chosen,date:today(),includePrevious,useBalance}))}/>
   </>;
 }
 if(route.name==='partners-band-movement'||route.name==='partners-movement'){
  const scoped=route.name==='partners-band-movement';
  if(scoped?!bandWrite:!manage||!account)return <Intro title="Action non autorisée"/>;
  const dir=direction,selected=label;
  const options=[...new Set([...(read?p.commonLabels(o,dir):m.labels[dir]),...rows.filter(x=>x.direction===dir&&!x.reverses).map(x=>x.label)])];
  const changeDirection=d=>{setDirection(d);setLabel(m.labels[d][0]);};
  const submit=()=>{const input={id:newId.current,date,amount,direction:dir,label:selected,note};save(s=>scoped?p.changeBand(s,o.id,f.id,b.id,person.id,input,previous?.id):p.changeGlobal(s,o.id,account.id,input,previous?.id));};
  return <><Intro title={previous?'Annuler un mouvement':scoped?'Mouvement du participant':dir==='in'?'Nouvelle entrée':'Nouvelle sortie'} kicker={scoped?b.name+' / '+person.name:account.name}/>
   {previous?<Tile title={previous.label} detail={money(previous.amount)}/>:<>
    {!route.kind&&<View style={ui.pair}><View style={ui.fill}><Action mode={dir==='in'?'primary':'outline'} label="Entrée" onPress={()=>changeDirection('in')}/></View><View style={ui.fill}><Action mode={dir==='out'?'primary':'outline'} label="Sortie" onPress={()=>changeDirection('out')}/></View></View>}
    <Tile title="Libellé" detail={selected||'Choisir ou ajouter un libellé'} onPress={()=>setLabelOpen(!labelOpen)}/>
    {labelOpen&&<View style={[ui.box,{backgroundColor:colors.soft}]}>{options.map(v=><Tile key={v} title={v} onPress={()=>{setLabel(v);setLabelOpen(false);}}/>)}<Field label="Nouveau libellé personnalisé" value={label} onChangeText={setLabel} maxLength={90}/><Action compact label="Utiliser ce libellé" onPress={()=>setLabelOpen(false)}/></View>}
    <Field label="Montant (FCFA)" value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={15}/>
   </>}
   <Field label="Date (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
   {date>today()&&<Text style={ui.note}>Ce mouvement est prévu pour plus tard : il ne sera pas inclus dans le solde avant cette date.</Text>}
   <Field label={previous?'Motif de l’annulation':'Commentaire (facultatif)'} value={note} onChangeText={setNote} maxLength={300} multiline/>
   {scoped&&<Text style={ui.note}>{person.partnerLink?'Ce mouvement sera aussi reporté une seule fois dans le compte global.':'Ce mouvement concerne uniquement cette bande. Associez un compte pour le retrouver dans les autres fermes.'} Il ne modifie ni les charges d’élevage ni la répartition du bénéfice.</Text>}
   {previous&&<Text style={ui.note}>L’annulation ajoute un mouvement inverse ; l’écriture originale reste visible dans l’historique.</Text>}
   {err}<Action disabled={busy} label={previous?'Confirmer l’annulation':'Enregistrer le mouvement'} onPress={submit}/>
   </>;
 }
 return <Intro title="Compte indisponible"/>;
}
