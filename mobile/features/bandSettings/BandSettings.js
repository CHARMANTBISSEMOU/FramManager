import React,{useState} from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../layout/AppText';
import {Action,Tile,Intro,Section,Field,ui,colors} from '../access/chrome';
const m=require('./model.cjs'), access=require('../access/model.cjs'), stock=require('../inventory/model.cjs');
const partners=require('../partners/model.cjs');
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const feedItems=(org,farm)=>stock.enabled(org,'feed')?farm?.inventory?.feed?.items??[]:[];
const formulaName=x=>x?.name??m.formulas[x?.formulaId]?.name??'Aucune formule';
const n=new Intl.NumberFormat('fr-FR');
const cash=x=>x==null?'Non valorisé':n.format(x)+' FCFA';
const identity=()=>({id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9),createdAt:new Date().toISOString()});
function Select({label,value,choices,onChange}) {
 const [expanded,set]=useState(false);
 return <View style={ui.field}><Text style={ui.fieldLabel}>{label}</Text>
  <Tile title={choices.find(([key])=>key===value)?.[1]??'Sélectionner'} onPress={()=>set(!expanded)}/>
  {expanded&&choices.map(([key,title])=><Tile key={key} title={title} detail={key===value?'Sélectionné':undefined} onPress={()=>{onChange(key);set(false);}}/>)}
 </View>;
}
function MoneyRows({rows}) {
 return <View style={ui.box}>{rows.map(([label,value],i)=><View key={label} style={[ui.moneyRow,i>0&&{borderTopWidth:1,borderTopColor:colors.line}]}><Text style={ui.muted}>{label}</Text><Text style={ui.metricVal}>{value}</Text></View>)}</View>;
}
const types=['Poulets de chair','Pondeuses','Poussins mixtes'];
export default function BandSettings({state,route,go,back,commit}){
 const o=access.orgOf(state,route.orgId),f=o?.farms.find(x=>x.id===route.farmId),b=f?.bands.find(x=>x.id===route.bandId);
 const edit=!!(b&&!b.archived&&access.can(o,state.session,'band.manage')&&access.canBand(o,state.session,f,b));
 const [error,setError]=useState(''),[preview,setPreview]=useState(null),[done,setDone]=useState(false);
 const [partnerPicker,setPartnerPicker]=useState(false);
 const mayLink=edit&&partners.canManage(o,state.session)&&access.can(o,state.session,'band.result')&&access.can(o,state.session,'band.result.finance');
 const [rows,setRows]=useState(()=>b?.participants?.map(x=>({...x,subjects:String(x.subjects)}))??[]);
 const [count,setCount]=useState(String(b?.received??'')),[type,setType]=useState(b?.type??types[0]);
 const [name,setName]=useState(''),[day,setDay]=useState('1');
 const [stages,setStages]=useState([{from:'1',itemId:'',override:''}]);
 const updateStage=(index,patch)=>setStages(old=>old.map((row,i)=>i===index?{...row,...patch}:row));
 const [target,setTarget]=useState('costs'),[direction,setDirection]=useState('add'),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
 if(!b||!access.can(o,state.session,'band.manage')||!access.canBand(o,state.session,f,b))return <Intro title="Paramètres indisponibles"/>;
 const navigate=name=>go({...route,name});
 const short=b.name+' / Paramètres';
 const lbl=target==='costs'?'charges':'ventes';
 const changeBand=async(transform,after)=>{
   setError('');
   try{await commit(s=>access.updateBand(s,route.orgId,route.farmId,route.bandId,transform));after?.();}
   catch(e){setError(e.message);}
 };
 const attached=m.sumParts(rows);
 const total=m.sumParts(b.participants??[]);
 const err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 const headers=<View style={ui.moneyRow}><Text style={[ui.muted,{flex:1}]}>Participant</Text><Text style={[ui.muted,{width:73,textAlign:'right'}]}>Sujets</Text><Text style={[ui.muted,{width:65,textAlign:'right'}]}>Part</Text></View>;
 if(route.name==='band-settings'){
  return <><Intro title="Paramètres de la bande" kicker={f.name+' / '+b.name} caption="Répartition, élevage et corrections."/>
   {b.archived&&<Text style={ui.note}>Bande archivée · lecture seule</Text>}
   <View style={ui.box}><View style={ui.topRow}><Text style={ui.tileTitle}>Participants</Text>{edit&&<Action compact mode="quiet" label="Modifier" onPress={()=>navigate('band-participants')}/>}</View>
    <Text style={ui.muted}>Ventes et charges toujours au prorata des sujets.</Text>{headers}
    {(b.participants??[]).map(p=><View key={p.id} style={[ui.moneyRow,{borderTopWidth:1,borderTopColor:colors.line}]}><Text style={{flex:1,color:colors.ink}}>{p.name}</Text><Text style={{width:73,textAlign:'right',color:colors.navy,fontWeight:'800'}}>{n.format(p.subjects)}</Text><Text style={{width:65,textAlign:'right',color:colors.navy,fontWeight:'800'}}>{m.percentage(p.subjects,b.received)}</Text></View>)}
    <Text style={ui.note}>{n.format(total)} / {n.format(b.received)} sujets attribués · {m.percentage(total,b.received)}</Text>
    {total!==b.received&&<Text accessibilityRole="alert" style={ui.error}>La répartition ne correspond pas à l’effectif initial.</Text>}
    {mayLink&&(b.participants??[]).map(p=><Tile key={'account/'+p.id} title={p.partnerLink?'Compte global · '+p.name:'Associer le compte · '+p.name} detail={p.partnerLink?'Voir ou corriger le capital global':'Choisir un compte ou le créer à partir de la bande'} onPress={()=>go(p.partnerLink?{name:'partners-detail',orgId:o.id,accountId:p.partnerLink.accountId}:{name:'partners-link',orgId:o.id,farmId:f.id,bandId:b.id,person:p.id})}/>)}
    <Text style={ui.muted}>Les PDF individuels et collectifs sont dans Résultat.</Text>
   </View>
   <Section>Autres réglages</Section>
   <Tile title="Formules et tarifs du Magasin" detail="Choisir ou mettre à jour le tarif de cette bande" onPress={()=>navigate('feed-store-link')}/>
   {!(b.datedFeedTariffs??[]).length&&<Tile title="Prix d’aliment sans Magasin" detail="Saisie manuelle par âge, facultative" onPress={()=>navigate('band-formula')}/>}
   <Tile title="Effectif initial et type de poussins" detail="Corriger le nombre reçu ou le type" onPress={()=>navigate('band-initial')}/>
   <Tile title="Ajustements financiers" detail={'Ajouter ou retrancher des ventes ou des charges\nMotif et historique conservés'} onPress={()=>navigate('band-adjustment')}/>
  </>;
 }
 if(route.name==='band-participants'){
  return <><Intro title="Modifier les participants" kicker={short} caption="Saisissez le nombre de sujets de chaque participant."/>
   <View style={ui.box}>{headers}{rows.map((row,i)=><View key={row.id} style={{borderTopWidth:1,borderTopColor:colors.line}}><View style={ui.moneyRow}>
    <TextInput accessibilityLabel={'Nom du participant '+(i+1)} placeholder="Nom du participant" maxLength={70} editable={edit&&!row.selectedAccountId} value={row.name} onChangeText={name=>setRows(old=>old.map(x=>x.id===row.id?{...x,name}:x))} style={{flex:1,color:colors.ink,paddingVertical:6}}/>
    <TextInput accessibilityLabel={'Sujets du participant '+(i+1)} keyboardType="number-pad" maxLength={9} editable={edit} value={row.subjects} onChangeText={v=>setRows(old=>old.map(x=>x.id===row.id?{...x,subjects:v.replace(/\D/g,'')}:x))} style={[ui.input,{width:70,minHeight:40,textAlign:'right',paddingHorizontal:8}]}/>
    <Text style={{width:55,textAlign:'right',fontWeight:'800',color:colors.navy}}>{m.percentage(Number(row.subjects),b.received)}</Text>
   </View>{edit&&!row.partnerLink&&!row.capitalMovements?.length&&<View style={{alignSelf:'flex-start'}}><Action compact label="Supprimer" mode="danger" onPress={()=>setRows(old=>old.filter(x=>x.id!==row.id))}/></View>}</View>)}{edit&&<Action label="＋ Ajouter un participant" mode="quiet" onPress={()=>setRows(old=>[...old,{...identity(),name:'',subjects:''}])}/>}</View>
   {mayLink&&<Action label="Choisir un partenaire existant" mode="outline" onPress={()=>setPartnerPicker(v=>!v)}/>}
   {mayLink&&partnerPicker&&<View style={[ui.box,{backgroundColor:colors.soft}]}>
    {partners.accounts(o).filter(a=>!rows.some(row=>row.partnerLink?.accountId===a.id||row.selectedAccountId===a.id)).map(a=><Tile key={a.id} title={a.name} detail={'Capital hors résultats provisoires : '+cash(partners.ledger(o,a.id).confirmedBalance)} onPress={()=>{setRows(old=>[...old,{...identity(),name:a.name,subjects:'',selectedAccountId:a.id}]);setPartnerPicker(false);}}/>)}
    {!partners.accounts(o).length&&<Text style={ui.muted}>Créez d’abord un compte partenaire dans les paramètres de l’entreprise.</Text>}
   </View>}
   <Text style={ui.note}>{n.format(attached)} / {n.format(b.received)} sujets attribués. La part se calcule automatiquement ; aucun pourcentage à saisir.</Text>
   {attached!==b.received&&<Text style={ui.error}>La répartition ne correspond pas à l’effectif initial.</Text>}{err}
   {edit&&<Action label="Enregistrer la répartition" onPress={async()=>{
    setError('');try{
     await commit(s=>{let next=access.updateBand(s,route.orgId,route.farmId,route.bandId,x=>m.changeParticipants(x,rows));
      for(const row of rows.filter(x=>x.selectedAccountId))next=partners.link(next,route.orgId,route.farmId,route.bandId,row.id,{accountId:row.selectedAccountId,date:today(),useBalance:true});
      return next;
     });back();
    }catch(e){setError(e.message);}
   }}/>}
  </>;
 }
 if(route.name==='band-initial'){
  return <><Intro title="Effectif initial" kicker={short} caption="Corrigez les données enregistrées à l’arrivée."/>
   {edit?<><Field label="Nombre de poussins reçus" value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={9}/>
   <Select label="Type de poussins" value={type} choices={[...new Set([...types,b.type])].map(t=>[t,t])} onChange={setType}/></>:<Tile title={n.format(b.received)+' poussins reçus'} detail={b.type}/>}
   <Text style={ui.note}>Répartition actuelle : {n.format(total)} sujets attribués. Si vous changez l’effectif, vérifiez la répartition des participants.</Text>{err}
   {edit&&<Action label="Enregistrer les corrections" onPress={()=>changeBand(x=>m.correctInitial(x,count,type),back)}/>}
  </>;
 }
 if(route.name==='band-formula'){
  const days=Math.max(1,Math.floor((Date.now()-Date.parse(b.arrivalDate+'T00:00:00Z'))/86400000)+1);
  const history=m.history(b), current=m.entryAt(history,days), catalog=feedItems(o,f);
  const choices=[['','Prix saisi pour cette bande'],...catalog.filter(x=>!x.archived).map(x=>[x.id,x.name])];
  if(preview&&!done)return <><Intro title="Vérifier l’impact" kicker={b.name+' / Formule alimentaire'} caption="Rien n’est modifié tant que vous ne confirmez pas."/>
   <Tile tint title={'Nouvelle formule : '+formulaName(preview.next)} detail={'Prise d’effet : jour '+preview.day+' · '+preview.date+'\nRapports concernés : '+(preview.reports.map(x=>x.day).join(', ')||'aucun')}/>
   <Section>Coût des aliments concernés</Section><MoneyRows rows={[[ 'Avant',cash(preview.before)],['Après',cash(preview.after)],['Écart de charges',preview.delta==null?'Non valorisé':(preview.delta>0?'+':'')+cash(preview.delta)]]}/>
   {preview.reports.map(x=><Tile key={x.date} title={'Jour '+x.day+' · '+x.date} detail={n.format(x.sacks)+' sacs · '+cash(x.before)+' → '+cash(x.after)}/>)}
   <Text style={[ui.note,{backgroundColor:'#F8F0DF',color:'#6C481F'}]}>Ce changement remplace les anciens réglages à partir du jour {preview.day}, même ceux prévus plus tard. Les quantités, le stock et les jours antérieurs ne changent pas. Les anciens réglages restent dans l’historique.</Text>{err}
   <Action label="Confirmer le changement" onPress={async()=>{setError('');try{
    await commit(s=>{
     const org=access.orgOf(s,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId);
     return access.updateBand(s,route.orgId,route.farmId,route.bandId,x=>m.confirmFormula(x,preview.next,feedItems(org,farm),preview));
    });setDone(true);
   }catch(e){setError(e.message);}}}/>
   <Action mode="outline" label="Revenir au formulaire" onPress={()=>{setPreview(null);setError('');}}/>
  </>;
  return <><Intro title="Formule alimentaire" kicker={short} caption="Choisissez la formule et le jour de prise d’effet."/>
   <Tile tint title="Formule actuellement appliquée" detail={formulaName(current)+(current?' · Depuis le jour '+current.day:'')}/>
   {done&&<Text style={ui.note}>Le changement a été enregistré.</Text>}
   {edit&&<><Field label="Nom de la formule" value={name} onChangeText={setName} maxLength={70}/>
   {catalog.length===0&&<Text style={ui.muted}>Sans aliment actif dans le Magasin, renseignez le prix du sac pour cette bande.</Text>}
   {stages.map((row,index)=><View key={index} style={ui.box}>
     <Text style={ui.tileTitle}>{index===0?'Premier stade · Jour 1':'Stade '+(index+1)}</Text>
     {index>0&&<Field label="Âge de début (jours)" value={row.from} onChangeText={from=>updateStage(index,{from})} keyboardType="number-pad" maxLength={4}/>}
     {!!catalog.length&&<Select label="Aliment de cette ferme" value={row.itemId} choices={choices} onChange={itemId=>updateStage(index,{itemId,override:''})}/>}
     <Field label={row.itemId?'Prix propre à la bande (FCFA / sac)':'Prix du sac (FCFA)'} value={row.override} onChangeText={override=>updateStage(index,{override})} placeholder={row.itemId?'Laisser vide pour utiliser le prix du Magasin':undefined} keyboardType="number-pad"/>
     {index>0&&<Action compact mode="quiet" label="Retirer le stade" onPress={()=>setStages(old=>old.filter((_,i)=>i!==index))}/>}
   </View>)}
   <Action compact mode="outline" label="＋ Ajouter un stade" onPress={()=>setStages(old=>[...old,{from:'',itemId:'',override:''}])}/>
   <Field label="Appliquer à partir de l’âge (jours)" value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={4}/>
   <Tile tint title={'Prise d’effet au jour '+day} detail="La date et les rapports touchés seront détaillés dans l’aperçu."/>
   {err}<Action label="Vérifier l’impact" onPress={()=>{try{setError('');const next=m.verifyFormula(b,{...identity(),day,name,stages},catalog);setDone(false);setPreview(next);}catch(e){setError(e.message);}}}/></>}
   <Section>Historique des formules</Section>{history.slice().reverse().map(x=><Tile key={x.id} title={formulaName(x)} detail={'Jour '+x.day+(x.createdAt?' · '+x.createdAt.slice(0,10):' · Réglage initial')}/>)}
  </>;
 }
 const start=m.effectiveAmount(b,target);
 const after=start+(direction==='subtract'?-1:1)*Number(amount.replace(/\s/g,''));
 return <><Intro title="Ajustement financier" kicker={short} caption="Corrigez un montant sans modifier l’écriture d’origine."/>
  {edit&&<><Select label="Type de montant" value={target} choices={ [['costs','Charges'],['sales','Ventes']] } onChange={setTarget}/>
   <Text style={ui.fieldLabel}>Sens de la correction</Text><View style={ui.pair}>{[['add','＋ Ajouter'],['subtract','− Retrancher']].map(([key,title])=><View key={key} style={ui.fill}><Action label={title} mode={key===direction?'quiet':'outline'} onPress={()=>setDirection(key)}/></View>)}</View>
   <Field label="Montant (FCFA)" value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={14}/>
   <Field label="Motif obligatoire" placeholder="Écart vérifié sur une dépense" value={reason} onChangeText={setReason} maxLength={300}/>
   <Tile tint title={'Aperçu des '+lbl+' : '+cash(start)+' → '+(Number.isSafeInteger(after)?cash(after):'—')} detail="Le montant initial et le motif restent dans l’historique."/>
   {err}<Action label="Enregistrer l’ajustement" onPress={()=>changeBand(x=>m.financial(x,{...identity(),target,direction,amount,reason}),()=>{setAmount('');setReason('');setDone(true);})}/>
   {done&&<Text style={ui.note}>L’ajustement est enregistré.</Text>}</>}
  <Section>Historique des ajustements</Section>
  {!m.adjustments(b).length&&<Text style={ui.muted}>Aucun ajustement enregistré.</Text>}
  {m.adjustments(b).slice().reverse().map(x=><Tile key={x.id} title={(x.target==='costs'?'Charges':'Ventes')+' · '+(x.amount>0?'+':'')+cash(x.amount)} detail={x.createdAt.slice(0,10)+' · '+x.reason+' · '+cash(x.before)+' → '+cash(x.after)}/>)}
 </>;
}
