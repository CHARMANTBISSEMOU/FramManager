import React,{useRef,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Section,Tile,Toggle,colors,ui} from '../access/chrome';
const access=require('../access/model.cjs'),p=require('./model.cjs'),m=require('./movements.cjs');
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,11);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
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
 const [name,setName]=useState(account?.name??''),[opening,setOpening]=useState('0');
 const [date,setDate]=useState(today),[amount,setAmount]=useState(''),[direction,setDirection]=useState(route.kind==='out'?'out':'in'),[label,setLabel]=useState(m.labels[route.kind==='out'?'out':'in'][0]),[note,setNote]=useState('');
 const [labelOpen,setLabelOpen]=useState(false),[chosen,setChosen]=useState(null),[includePrevious,setIncludePrevious]=useState(false),[useBalance,setUseBalance]=useState(person?.capital==null);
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
 if(route.name==='partners-detail'){
  if(!read||!account)return <Intro title="Compte indisponible"/>;
  let total;try{total=p.ledger(o,account.id);}catch(e){return <><Intro title={account.name}/><Text style={ui.error}>{e.message}</Text></>;}
  const cancelled=new Set((account.movements??[]).filter(x=>x.reverses).map(x=>x.reverses));
  return <><Intro title={account.name} kicker={o.name+' / Compte partenaire'}/>
   <View style={[ui.box,{backgroundColor:colors.soft}]}><Text style={ui.muted}>Capital global actualisé</Text><Text style={[ui.title,total.balance<0&&{color:colors.red}]}>{money(total.balance)}</Text>
    <Value label="Capital de départ" amount={account.opening}/><Value label="Total des entrées" amount={total.income}/><Value label="Total des sorties" amount={total.outgoing}/>
    <Text style={ui.muted}>{total.linkedBands} bande(s) liée(s) · {total.pending} résultat(s) non définitif(s)</Text>
   </View>
   {total.balance<0&&<Text style={ui.error}>Le solde est négatif : vérifiez les mouvements. Aucune déclaration n’a été rejetée.</Text>}
   <Text style={ui.note}>Les bénéfices et pertes des bandes liées sont repris seulement quand la bande est archivée, sans sujets restants, avec ses prix et sa répartition complets. Ce capital comptable n'est pas nécessairement de l'argent disponible en caisse.</Text>
   {manage&&<><View style={ui.pair}><View style={ui.fill}><Action label="＋ Entrée" onPress={()=>nav('partners-movement',{kind:'in'})}/></View><View style={ui.fill}><Action label="− Sortie" mode="outline" onPress={()=>nav('partners-movement',{kind:'out'})}/></View></View>
    <Action compact mode="quiet" label="Modifier le nom" onPress={()=>nav('partners-rename')}/></>}
   <Section>Historique des mouvements</Section>
   {!total.rows.length&&<Text style={ui.muted}>Aucun mouvement enregistré.</Text>}
   {total.rows.map(row=><View key={row.key} style={ui.box}><View style={ui.moneyRow}><Text style={[ui.tileTitle,{flex:1}]}>{row.label}</Text><Text style={{fontWeight:'800',color:row.delta<0?colors.red:colors.green}}>{signed(row.delta)}</Text></View>
    <Text style={ui.muted}>{row.date} · {row.origin}</Text>{!!row.note&&<Text style={ui.muted}>{row.note}</Text>}
    {manage&&row.editable&&!row.reverses&&!cancelled.has(row.id)&&<Action compact mode="quiet" label="Annuler par contre-écriture" onPress={()=>nav('partners-movement',{rowId:row.id})}/>}
    {row.editable&&cancelled.has(row.id)&&<Text style={ui.badge}>Annulé</Text>}
   </View>)}
   </>;
 }
 if(route.name==='partners-band-detail'){
  if(!bandRead)return <Intro title="Mouvements indisponibles"/>;
  const moves=person.capitalMovements??[],totals=m.totals(moves),cancelled=new Set(moves.filter(x=>x.reverses).map(x=>x.reverses));
  const bandNav=(extra)=>go({name:'partners-band-movement',orgId:o.id,farmId:f.id,bandId:b.id,person:person.id,...extra});
  return <><Intro title="Mouvements du participant" kicker={b.name+' / '+person.name}/>
   <View style={[ui.box,{backgroundColor:colors.soft}]}><Value label="Apports complémentaires" amount={totals.in}/><Value label="Sorties complémentaires" amount={totals.out}/></View>
   {bandWrite&&<View style={ui.pair}><View style={ui.fill}><Action label="＋ Entrée" onPress={()=>bandNav({kind:'in'})}/></View><View style={ui.fill}><Action label="− Sortie" mode="outline" onPress={()=>bandNav({kind:'out'})}/></View></View>}
   <Section>Historique</Section>
   {!moves.length&&<Text style={ui.muted}>Aucun mouvement complémentaire.</Text>}
   {moves.slice().reverse().map(row=><View key={row.id} style={ui.box}><View style={ui.moneyRow}><Text style={[ui.tileTitle,{flex:1}]}>{row.label}</Text><Text style={{fontWeight:'800',color:row.direction==='out'?colors.red:colors.green}}>{signed(m.signed(row))}</Text></View><Text style={ui.muted}>{row.date}</Text>{!!row.note&&<Text style={ui.muted}>{row.note}</Text>}
    {bandWrite&&!row.reverses&&!cancelled.has(row.id)&&<Action compact mode="quiet" label="Annuler par contre-écriture" onPress={()=>bandNav({rowId:row.id})}/>}
    {cancelled.has(row.id)&&<Text style={ui.badge}>Annulé</Text>}
   </View>)}
   </>;
 }
 if(route.name==='partners-link'){
  if(!manage||!bandWrite||person.partnerLink)return <Intro title="Association indisponible"/>;
  const list=p.accounts(o).filter(a=>!b.participants.some(x=>x.id!==person.id&&x.partnerLink?.accountId===a.id));
  return <><Intro title="Associer un compte partenaire" kicker={b.name+' / '+person.name} caption="Associez une identité existante. Aucun rapprochement automatique par nom."/>
   {list.map(a=><Tile key={a.id} title={(chosen===a.id?'● ':'○ ')+a.name} detail={money(p.ledger(o,a.id).balance)} onPress={()=>setChosen(a.id)}/>)}
   {!list.length&&<Text style={ui.note}>Créez un compte depuis les paramètres de l’entreprise, puis revenez ici.</Text>}
   <Action compact mode="quiet" label="Gérer les comptes" onPress={()=>nav('partners-home')}/>
   <Toggle title="Inclure les retraits et mouvements déjà saisis" detail="Activez uniquement si ces montants ne sont pas déjà inclus dans le capital de départ. Les mouvements datés avant le départ restent exclus." value={includePrevious} onChange={setIncludePrevious}/>
   <Toggle title="Reprendre le capital global comme capital initial" detail="Copie du solde actuel avant association, sans créer de nouvel apport. Vous pouvez conserver le capital initial déjà saisi." value={useBalance} onChange={setUseBalance}/>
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
   <Field label={previous?'Motif de l’annulation':'Commentaire (facultatif)'} value={note} onChangeText={setNote} maxLength={300} multiline/>
   {scoped&&<Text style={ui.note}>{person.partnerLink?'Ce mouvement sera aussi reporté une seule fois dans le compte global.':'Ce mouvement concerne uniquement cette bande. Associez un compte pour le retrouver dans les autres fermes.'} Il ne modifie ni les charges d’élevage ni la répartition du bénéfice.</Text>}
   {previous&&<Text style={ui.note}>L’annulation ajoute un mouvement inverse ; l’écriture originale reste visible dans l’historique.</Text>}
   {err}<Action disabled={busy} label={previous?'Confirmer l’annulation':'Enregistrer le mouvement'} onPress={submit}/>
   </>;
 }
 return <Intro title="Compte indisponible"/>;
}
