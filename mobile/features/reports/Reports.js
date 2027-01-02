import React,{useEffect,useRef,useState} from 'react';
import {Alert,Image,Pressable,View} from 'react-native';
import {Text} from '../layout/AppText';
import * as Picker from 'expo-image-picker';
import {File,Paths} from 'expo-file-system';
import {Action,Tile,Intro,Section,Field,ui,colors} from '../access/chrome';
import {Choice,PeriodFields} from '../PeriodFields';
import VetProductFields from '../inventory/VetProductFields';
import {VetPhoto,VetPhotoPicker} from './VetPhoto';
import {cloudServices} from '../cloudBackup/services';
const vetPhoto=require('./vet-photo.cjs');
const vet=require('../inventory/conditionnement.cjs');
const m=require('./model.cjs'), a=require('../access/model.cjs'), pharmacy=require('./pharmacy.cjs'), stock=require('../inventory/model.cjs'), settings=require('../bandSettings/model.cjs');
// Keep inline forms visually distinct from the report and their white input fields.
const reportForm={backgroundColor:'#E3F2FD',borderColor:'#A5CBE8'};
const nestedReportForm={backgroundColor:'#D6EBFA',borderColor:'#A5CBE8'};
const n=new Intl.NumberFormat('fr-FR');
function ReportCumulative({value,unit}){
 const status=value.invalid?'Partiel · à vérifier':value.provisional?'Provisoire':null;
 return <View style={{flex:1,minWidth:0,marginTop:7,gap:4,justifyContent:'center',paddingHorizontal:10,paddingVertical:6,borderRadius:12,borderWidth:1,borderColor:'#A5CBE8',backgroundColor:'#E3F2FD'}}>
  <Text style={ui.muted}>Cumul jusqu’à ce jour</Text>
  <Text style={ui.metricVal} accessibilityLiveRegion="polite">{n.format(value.total)+' '+(value.total===1?unit.slice(0,-1):unit)}</Text>
  {!!status&&<Text style={ui.muted}>{status}</Text>}
 </View>;
}

const cash=x=>x==null?'Non valorisé':n.format(x)+' FCFA';
const key=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const fr=(d,options={dateStyle:'long'})=>new Intl.DateTimeFormat('fr-FR',{...options,timeZone:'UTC'}).format(new Date(m.stamp(d)));
export default function Reports({state,route,go,back,commit}){
 const org=a.orgOf(state,route.orgId),farm=org?.farms.find(x=>x.id===route.farmId),b=farm?.bands.find(x=>x.id===route.bandId);
 const right=route.name.startsWith('expense')?'band.expenses':'band.reports';
 const allowed=a.can(org,state.session,right)&&a.canBand(org,state.session,farm,b);
 const canReadReport=a.can(org,state.session,'band.reports');
 const writeRight=right+'.write';
 const edit=allowed&&!b?.archived&&a.can(org,state.session,writeRight);
 const [error,setError]=useState('');
 const todayLocal=new Date();
 const today=[todayLocal.getFullYear(),String(todayLocal.getMonth()+1).padStart(2,'0'),String(todayLocal.getDate()).padStart(2,'0')].join('-');
 const defaultEnd=b?[b.arrivalDate,[today,m.addDays(b.arrivalDate,6)].sort()[0]].sort()[1]:null;
 const directPeriod=b&&route.name==='report-day'&&route.date&&!route.period?m.period(b,route.date,'days',1):null;
 const prior=b?.reportPeriod??(b?m.period(b,b.arrivalDate,'end',defaultEnd):null);
 const [start,setStart]=useState(prior?.start??''),[end,setEnd]=useState(prior?.end??'');
 const [heatingOpen,setHeatingOpen]=useState(false);
 const [heatingEdit,setHeatingEdit]=useState(()=>route.name==='expense-heating-day'&&b?m.draftShape({...b,reportDrafts:{}},route.date):null);
 const [heatingRevision]=useState(()=>route.name==='expense-heating-day'&&b?m.records(b)[route.date]?.rev:undefined);
 const [heatSaving,setHeatSaving]=useState(false),heatBusy=useRef(false);
 const [addingVet,setAddingVet]=useState(null);
 const [vetForm,setVetForm]=useState(vet.blankForm),[vetBoughtOn,setVetBoughtOn]=useState(''),[vetBusy,setVetBusy]=useState(false),vetSaving=useRef(false);
 const vetChoices=pharmacy.choices(state,route),vetData=farm?.inventory?.vet,miscChoices=farm?.preferences?.miscLabels??[];
 const entryDate=route.date??prior?.start;
 const [draft,draw]=useState(()=>b&&entryDate?m.draftShape(b,entryDate):{products:[]});
 const [photoBusy,setPhotoBusy]=useState(false),photoLock=useRef(false);
 const beginPhoto=busy=>{if(busy&&photoLock.current)return false;photoLock.current=busy;setPhotoBusy(busy);return true;};
 const latest=useRef(draft),reportDirty=useRef(false),chatOpening=useRef(false),reportSaving=useRef(false);
 const sourceSignature=JSON.stringify([b?.reports?.[entryDate]??null,b?.reportDrafts?.[entryDate]??null]);
 useEffect(()=>{
  if(!b||route.name!=='report-day'||!entryDate||reportDirty.current||reportSaving.current||vetSaving.current)return;
  const restored=m.draftShape(b,entryDate);
  latest.current=restored;draw(restored);
 },[sourceSignature,entryDate,route.name]);
 const manualEdit=route.name==='expense-edit'?(b?.manualExpenses??[]).find(x=>x.id===route.rowId):null;
 const [manualOriginal]=useState(()=>manualEdit?{...manualEdit}:null);
 const originalCharge=route.name==='expense-quantity'?m.journal(b??{reports:{},manualExpenses:[]}).find(x=>x.id===route.rowId):null;
 const [chargeRevision]=useState(()=>originalCharge?m.records(b)[originalCharge.date]?.rev:undefined);
 const [category,choose]=useState(manualEdit?.category??route.category??'heating'),[inputDate,changeDate]=useState(()=>manualEdit?.date??route.date??b?.arrivalDate??''),[label,changeLabel]=useState(manualEdit?.label??(route.category==='feedManual'?'Aliment':'')),[amount,changeAmount]=useState(manualEdit?String(manualEdit.amount):originalCharge?String(originalCharge.quantity??''):'');
 const [photo,setPhoto]=useState(manualEdit?.attachment??null);
 const [notice,setNotice]=useState('');
 const [ageStart,setAgeStart]=useState('1'),[ageEnd,setAgeEnd]=useState(''),[bandPrice,setBandPrice]=useState(''),[useStore,setUseStore]=useState(false),[feedPreview,setFeedPreview]=useState(null);
 const [sourceId]=useState(key);
 const repairStamp=useRef(null);
 const repairable=edit&&route.name.startsWith('expense')&&stock.hasRepairableVetPrices(state,route.orgId,route.farmId);
 useEffect(()=>{
  if(!repairable||repairStamp.current===route.farmId)return;
  repairStamp.current=route.farmId;
  commit(s=>a.can(a.orgOf(s,route.orgId),s.session,'band.expenses.write')&&stock.hasRepairableVetPrices(s,route.orgId,route.farmId)?stock.refreshVetPrices(s,route.orgId,route.farmId,key()):s).catch(e=>setError(e.message));
 },[repairable,route.farmId]);
 if(!allowed)return <Intro title="Activité indisponible" caption="Ce compte n’a pas l’autorisation d’accéder à cette activité."/>;
 const nav=(name,params={},opts={})=>go({orgId:route.orgId,farmId:route.farmId,bandId:route.bandId,name,...params},opts);
 const fix=(transform,after,override=writeRight)=>{setError('');return commit(s=>a.updateBand(s,route.orgId,route.farmId,route.bandId,transform,override)).then(()=>after?.(),e=>setError(e.message));};
 const Err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 const vetEnabled=stock.enabled(org,'vet'),canAddVet=vetEnabled&&stock.canEdit(state,route.orgId,route.farmId,'vet');
 const costFor=(row,day,record)=>{try{
  const priced=pharmacy.priceDraft({products:[row]},record,vetEnabled?vetData:null,day,false).products[0];
  return m.vetPreview(priced);
 }catch{return null;}};
 const vetPatch=(id,fn)=>update('products',latest.current.products.map(row=>row.id===id?fn(row):row));
 const capturePhoto=async(id,fields)=>{
  const current=latest.current;
  if(!edit||!current.products.some(row=>row.id===id))throw Error('La ligne de saisie ne se trouve plus dans ce rapport.');
  const next={...current,products:current.products.map(row=>row.id===id?{...row,...fields}:row)};
  reportDirty.current=true;latest.current=next;draw(next);
  await commit(s=>a.updateBand(s,route.orgId,route.farmId,route.bandId,x=>m.saveDraft(x,entryDate,next),writeRight));
 };
 async function addVet(){
  if(vetSaving.current||!addingVet)return;
  vetSaving.current=true;setError('');setVetBusy(true);
  const id=key();let selected;
  const target=addingVet;
  try{
   await commit(s=>{
    const result=pharmacy.createAndSelect(s,route,entryDate,vetBoughtOn||entryDate,vetForm,id,latest.current,target);
    selected=result.draft;
    return result.state;
   });
   reportDirty.current=true;latest.current=selected;draw(selected);setAddingVet(null);
  }catch(e){setError(e.message);}finally{vetSaving.current=false;setVetBusy(false);}
 }
 const K=b.name+' / '+(right==='band.expenses'?'Dépenses':'Rapports');
 const summary=m.reportSummary(b,prior);
 const journal=m.journal(b);
 const getRows=kind=>journal.filter(e=>e.category===kind);
 const canChange=row=>!!row&&edit&&(row.source==='manual'||row.category==='heating'||a.can(org,state.session,'band.reports.write'));
 const editCharge=row=>row.source==='manual'?nav('expense-edit',{rowId:row.id}):row.category==='heating'?nav('expense-heating-day',{date:row.date}):nav('expense-quantity',{rowId:row.id});
 const removeCharge=row=>{
  if(!canChange(row))return;
  const previous=row.source==='manual'?(b.manualExpenses??[]).find(x=>x.id===row.id):null;
  const rev=row.source==='report'?m.records(b)[row.date]?.rev:undefined;
  Alert.alert('Supprimer cette dépense ?',row.label+' · '+fr(row.date)+' · '+cash(row.amount)+'\nSeule cette ligne sera retirée. Les autres saisies restent intactes.',[
   {text:'Annuler',style:'cancel'},{text:'Supprimer',style:'destructive',onPress:()=>{
    setError('');
    commit(s=>row.source==='manual'?a.updateBand(s,route.orgId,route.farmId,route.bandId,x=>m.changeManualExpense(x,row.id,null,key(),previous),writeRight):pharmacy.changeReportCharge(s,route,row,null,key(),rev)).catch(e=>setError(e.message));
   }}]);
 };
 const chargeMenu=(title,rows)=>{
  const eligible=rows.filter(canChange);if(!eligible.length)return;
  const act=intent=>eligible.length===1?(intent==='modify'?editCharge(eligible[0]):removeCharge(eligible[0])):nav('expense-rows',{rowIds:eligible.map(x=>x.id),intent,title});
  Alert.alert(title,eligible.length>1?'Choisissez ensuite la journée à corriger.':'Choisissez une action.',[
   {text:'Annuler',style:'cancel'},{text:'Modifier',onPress:()=>act('modify')},{text:'Supprimer',style:'destructive',onPress:()=>act('delete')}]);
 };
 const longCharge=row=>canChange(row)?()=>chargeMenu(row.label,[row]):undefined;
 const gestureHint=edit?<Text style={ui.muted}>Appui long sur une dépense : modifier ou supprimer.</Text>:null;
 const canConfigureFarm=a.can(org,state.session,'farm.settings');
 const newCatalogItem=catalog=>canConfigureFarm?async value=>{let option;await commit(s=>{const result=a.addFarmCatalogItem(s,route.orgId,route.farmId,catalog,value);option=result.name;return result.state;});return option;}:undefined;
 const reportTo=(d,p=prior,opts={})=>nav('report-day',{date:d,period:m.scopeReportDay(b,p,d)},opts);
 function update(field,value){
  const next={...latest.current,[field]:value};latest.current=next;draw(next);
  if(edit){reportDirty.current=true;fix(x=>m.saveDraft(x,entryDate,next));}
 }
 function openPeriod(){
  try{
   const p=m.period(b,start,'end',end);
   const draftDate=m.reportSummary(b,p).draft;
   const first=Array.from({length:p.count},(_,i)=>m.addDays(p.start,i)).find(day=>!m.records(b)[day]);
   const open=()=>reportTo(draftDate??first??p.start,p);
   if(edit)fix(x=>({...x,reportPeriod:p}),open);else open();
  }catch(e){setError(e.message);}
 }
 if(route.name==='reports'){
  const max=Math.max(1,...summary.days.map(x=>x.deaths??0));
  return <><Intro title="Rapports de la bande" kicker={K} caption="Reprenez vos saisies sans perdre votre place."/>
  <Tile tint title={summary.progress+' / '+prior.count+' jours saisis'} detail={'Période du '+fr(prior.start)+' au '+fr(prior.end)}/>
  {edit&&summary.draft&&<Action label={'Reprendre le rapport du jour '+m.bandDay(b,summary.draft)} onPress={()=>reportTo(summary.draft)}/>}
  <Action label={edit?"Saisir des rapports":"Choisir une période"} mode={edit&&summary.draft?"outline":"primary"} onPress={()=>nav('report-period')}/>
  <View style={ui.box}><Text style={ui.tileTitle}>Mortalité par jour</Text><Text style={ui.muted}>Sept derniers jours · Nombre de morts</Text>
   <View style={{flexDirection:'row',alignItems:'flex-end',justifyContent:'space-around',minHeight:100}}>
    {summary.days.map(row=><Pressable key={row.date} accessibilityRole="button" accessibilityLabel={fr(row.date)+', jour '+row.day+', '+(row.deaths===null?'non saisi':row.deaths+' morts')} onPress={()=>reportTo(row.date)} style={{alignItems:'center',flex:1,gap:3}}>
     <Text style={ui.muted}>{row.deaths===null?'–':row.deaths}</Text><View style={{width:20,height:row.deaths===null?4:Math.max(3,Math.round(row.deaths/max*55)),backgroundColor:row.deaths===null?'transparent':colors.navy,borderColor:colors.navy,borderWidth:row.deaths===null?1:0,borderStyle:row.deaths===null?'dashed':'solid',borderRadius:3}}/>
     <Text style={ui.muted}>{row.day}</Text>
    </Pressable>)}
   </View><Text style={ui.muted}>Tiret : non saisi. Touchez une barre pour ouvrir le rapport.</Text>
  </View></>;
 }
 if(route.name==='report-period'){
   let p;try{p=m.period(b,start,'end',end);}catch{}
   return <><Intro title="Choisir une période" kicker={K}/>
    <PeriodFields b={b} start={start} end={end} setStart={setStart} setEnd={setEnd} existing={m.records(b)}/>
    {Err}<Action label={p?'Ouvrir les '+p.count+' jour'+(p.count===1?'':'s'):'Ouvrir la période'} onPress={openPeriod}/>
   </>;
 }
 if(route.name==='report-day'){
   const p=route.period??directPeriod??prior, d=entryDate, age=m.bandDay(b,d), prev=m.addDays(d,-1), next=m.addDays(d,1), hasNext=next<=p.end;
   const nextTo=()=>reportTo(next,p,{replace:true});
   const feedCatalog=stock.enabled(org,'feed')?farm.inventory?.feed?.items??[]:[];
   const recorded=m.records(b)[d];
   const cumulative=m.cumulativeThroughDay(b,d,draft);
   const rate=recorded?.sacks>0?recorded.feedRate:settings.bandReference(state,b,age,d,feedCatalog);
   const feedItem=feedCatalog.find(x=>x.id===(recorded?.sacks>0?recorded.feedStockId:rate?.itemId));
   const save=(advance)=>{
    if(reportSaving.current||chatOpening.current||photoLock.current)return;reportSaving.current=true;
    let saved=0,empty=0;
    setError('');
    commit(s=>{
     const x=a.orgOf(s,route.orgId)?.farms.find(f=>f.id===route.farmId)?.bands.find(item=>item.id===route.bandId);
     if(!x)throw new Error('Bande indisponible.');
     const drafts=m.reportDrafts(x),records=m.records(x);
     const selected=Object.keys(drafts).filter(date=>(advance?date===d:date>=p.start&&date<=p.end)&&(records[date]||m.reportEntered(drafts[date])));
     saved=selected.length;
     empty=advance?0:p.count-new Set([...Object.keys(records).filter(date=>date>=p.start&&date<=p.end),...selected]).size;
     return pharmacy.save(s,route,advance?d:p,key,true);
    }).then(()=>{reportSaving.current=false;reportDirty.current=false;if(advance&&hasNext){nextTo();return;}setNotice(saved?(saved===1?'1 rapport enregistré.':saved+' rapports enregistrés.')+(empty>0?' '+empty+' jour'+(empty===1?' vide ignoré.':'s vides ignorés.'):''):'Aucune nouvelle saisie à enregistrer.');},e=>{reportSaving.current=false;setError(e.message);});
   };
   const openChat=async()=>{if(chatOpening.current||vetSaving.current||reportSaving.current||photoLock.current)return;chatOpening.current=true;setError('');try{if(edit&&reportDirty.current)await commit(s=>a.updateBand(s,route.orgId,route.farmId,route.bandId,x=>m.saveDraft(x,d,latest.current),'band.reports.write'));go({name:'company-chat-context',orgId:route.orgId,farmId:route.farmId,bandId:route.bandId,kind:'report',date:d});}catch(e){setError(e.message);}finally{chatOpening.current=false;}};
   return <><Intro title={edit?'Saisir le rapport':'Consulter le rapport'} kicker={K} caption={fr(d)+(p.count>1?' · '+(m.bandDay(b,d)-m.bandDay(b,p.start)+1)+' sur '+p.count+' jours':'')}/>
    <View style={{alignSelf:'flex-end'}}><Action compact mode="quiet" label="Chat de cette journée" disabled={vetBusy||photoBusy} onPress={openChat}/></View>
    <View style={ui.pair}><View style={ui.fill}><Action compact label={'‹ Jour '+(age-1)} mode="quiet" disabled={photoBusy||prev<p.start||age<=1} onPress={()=>reportTo(prev,p,{replace:true})}/></View><View style={ui.fill}><Text style={[ui.note,{textAlign:'center'}]}>Jour {age}</Text></View><View style={ui.fill}><Action compact label={'Jour '+(age+1)+' ›'} mode="quiet" disabled={photoBusy||!hasNext} onPress={nextTo}/></View></View>
    {!edit?<><View style={ui.pair}><View style={[ui.fill,{minWidth:0}]}><Tile title="Mortalité" detail={draft.deaths||'Non saisi'}/></View><ReportCumulative value={cumulative.deaths} unit="morts"/></View><Tile title="Ration (poulets consommés)" detail={draft.consumed||'Non saisi'}/><View style={ui.pair}><View style={[ui.fill,{minWidth:0}]}><Tile title="Aliment consommé en sacs" detail={draft.sacks||'Non saisi'}/></View><ReportCumulative value={cumulative.sacks} unit="sacs"/></View>{[['Chauffage',draft.fuel?.type?draft.fuel.type+' · '+draft.fuel.quantity+' × '+draft.fuel.price+' · '+cash(m.heatingTotal(draft)):draft.heating],['Observations',draft.observations]].map(([t,v])=><Tile key={t} title={t} detail={v||'Non saisi'}/>)}<Section>Produits vétérinaires</Section>{draft.products.map(x=><View key={x.id}><Tile title={vetPhoto.label(x)} detail={vetPhoto.quantityLabel(x)+' · '+(m.vetPreview(x)===null?'Prix à compléter':cash(m.vetPreview(x)))}/><VetPhoto scope={route} date={d} row={x} uid={cloudServices?.auth.getCurrentUser()?.uid}/></View>)}</>:
    <><View style={ui.pair}><View style={[ui.fill,{minWidth:0}]}><Field label="Mortalité" value={draft.deaths} onChangeText={v=>update('deaths',v)} keyboardType="number-pad"/></View><ReportCumulative value={cumulative.deaths} unit="morts"/></View>
     <Field label="Ration (poulets consommés)" value={draft.consumed} onChangeText={v=>update('consumed',v)} keyboardType="number-pad"/>
     <View style={ui.pair}><View style={[ui.fill,{minWidth:0}]}><Field label="Aliment consommé (sacs)" value={draft.sacks} onChangeText={v=>update('sacks',v)} keyboardType="decimal-pad"/></View><ReportCumulative value={cumulative.sacks} unit="sacs"/></View>
     {!!draft.sacks&&<Text style={ui.muted}>{(feedItem?feedItem.name+' · ':'')+(rate?.price!=null?cash(rate.price)+' / sac':'Prix à compléter dans les paramètres de la bande')}</Text>}
     <Tile title="Chauffage" detail={[draft.fuel?.type,m.heatingTotal(draft)!==null?cash(m.heatingTotal(draft)):null].filter(Boolean).join(' · ')} onPress={()=>setHeatingOpen(!heatingOpen)}/>
     {heatingOpen&&<View style={[ui.box,reportForm]}><Choice label="Type de chauffage" value={draft.fuel?.type} items={['Bois','Charbon','Gaz']} onChange={type=>update('fuel',{...latest.current.fuel,type})}/>
      <Field label="Quantité" value={draft.fuel?.quantity??''} onChangeText={quantity=>update('fuel',{...latest.current.fuel,quantity})} keyboardType="decimal-pad"/>
      <Field label="Prix unitaire" value={draft.fuel?.price??''} onChangeText={price=>update('fuel',{...latest.current.fuel,price})} keyboardType="number-pad"/>
      <Text accessibilityLiveRegion="polite" style={ui.tileTitle}>Total chauffage du jour : {m.heatingTotal(draft)===null?'À calculer':cash(m.heatingTotal(draft))}</Text>
      <Action compact mode="quiet" label="Effacer le chauffage" onPress={()=>{const next={...latest.current,heating:'',fuel:null};reportDirty.current=true;latest.current=next;draw(next);fix(x=>m.saveDraft(x,entryDate,next));}}/>
     </View>}
     <View style={ui.box}><Text style={ui.tileTitle}>Produits vétérinaires</Text>
      {draft.products.map((row,i)=><View key={row.id} style={[ui.box,reportForm]}>
       <Choice label={'Produit '+(i+1)} value={row.name} items={vetChoices.map(x=>x.name)}
        onCreate={!vetEnabled?newCatalogItem('vetProducts'):undefined} inlineFormStyle={nestedReportForm} createLabel="Créer un produit vétérinaire"
        onChange={name=>vetPatch(row.id,x=>pharmacy.select(x,vetChoices.find(v=>v.name===name)??{name},d))}/>
       {row.catalogId?<Text style={ui.muted}>{vetEnabled?'Catalogue de cette ferme · '+row.unit:'Catalogue désactivé · aucun mouvement de stock'}</Text>:
        <Field label="Nom du produit (saisie ponctuelle)" value={row.name} maxLength={90} onChangeText={name=>vetPatch(row.id,x=>({...x,name}))}/>}
       <VetPhotoPicker scope={route} date={d} row={row} uid={cloudServices?.auth.getCurrentUser()?.uid} ownerSession={state.session} disabled={vetBusy||photoBusy} onBusy={beginPhoto} onChange={fields=>capturePhoto(row.id,fields)}/>
       {canAddVet&&addingVet!==row.id&&<Action compact mode="quiet" label="Créer dans la pharmacie" onPress={()=>{setAddingVet(row.id);setVetForm({...vet.blankForm,name:row.name});setVetBoughtOn(entryDate);}}/>}
       {canAddVet&&addingVet===row.id&&<View style={[ui.box,nestedReportForm]}>
        <VetProductFields value={vetForm} onChange={setVetForm} categoryItems={vetData?.items??[]} inlineFormStyle={reportForm}/>
        <Field label="Date d’achat (AAAA-MM-JJ)" value={vetBoughtOn} onChangeText={setVetBoughtOn} maxLength={10}/>
        <Text style={ui.muted}>Indiquez la date réelle de l’achat. Si le prix manque, complétez-le plus tard dans la Pharmacie.</Text>
        <Action compact label="Créer et utiliser" disabled={vetBusy} onPress={addVet}/>
        <Action compact mode="quiet" label="Annuler" disabled={vetBusy} onPress={()=>setAddingVet(null)}/>
       </View>}
       {!row.catalogId&&<Choice label="Unité de consommation" value={row.unit} items={vet.measures} onChange={unit=>vetPatch(row.id,x=>({...x,unit,quantity:x.unit&&x.unit!==unit?'':x.quantity,price:'',priceBasis:undefined}))}/>}
       {row.catalogId&&!vet.measures.includes(row.unit)&&<Text style={ui.note}>Ancienne unité : créez un article en g ou ml pour une nouvelle consommation. L’historique reste conservé.</Text>}
       <Field label={'Quantité consommée '+(row.unit?'('+row.unit+')':'(g ou ml)')} value={row.quantity} onChangeText={quantity=>vetPatch(row.id,x=>({...x,quantity}))} keyboardType="decimal-pad"/>
       {row.photoId&&!row.name?.trim()?<Text style={ui.note}>Produit à identifier. Le rapport peut être enregistré sans nom ni quantité ; aucun coût ni stock n’est inventé.</Text>:null}
       {!!row.name&&<Text accessibilityLiveRegion="polite" style={ui.muted}>{costFor(row,d,recorded)===null?'Montant : prix à compléter dans la Pharmacie':'Montant calculé : '+cash(costFor(row,d,recorded))}</Text>}
       <Action compact mode="quiet" label="Retirer la ligne" onPress={()=>{if(addingVet===row.id)setAddingVet(null);update('products',latest.current.products.filter(x=>x.id!==row.id));}}/>
      </View>)}
      <Action mode="quiet" label="＋ Ajouter une ligne" onPress={()=>update('products',[...latest.current.products,{id:key(),name:'',quantity:'',unit:'',price:''}])}/>
     </View>
     <Field label="Observations" value={draft.observations} onChangeText={v=>update('observations',v)} placeholder="Ajouter une note" multiline maxLength={500}/>
     {b.live<0&&<Text style={ui.note}>Écart de stock : {n.format(-b.live)} sujet(s) à vérifier. Déclarations conservées.</Text>}{Err}{!!notice&&<Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>}{hasNext&&<Action label={'Enregistrer et passer au jour '+(age+1)} disabled={photoBusy} onPress={()=>save(true)}/>}
     <Action mode={hasNext?'outline':'primary'} label="Enregistrer" disabled={photoBusy} onPress={()=>save(false)}/>{!!notice&&<Action label="Fermer la saisie" mode="quiet" onPress={back}/> }
    </>}
   </>;
 }
 if(route.name==='expenses'){
  const unpriced=journal.filter(x=>x.amount===null).length;
  const feed=getRows('feed'),vet=getRows('vet');
  return <><Intro kicker={K} title="Dépenses" caption="Un total commun, deux façons de le composer."/>
   <Tile tint title={cash(m.totalCharges(b))} detail={'Charges confirmées'+(unpriced?' · '+unpriced+' ligne(s) à valoriser':'')}/>
   <Section>À saisir et à corriger</Section>
   <Tile title="Chauffage" detail={m.heatingDays(b).length+' jour(s) saisi(s) dans les rapports'} onPress={()=>nav('expense-heating')}/>
   <Tile title="Dépenses diverses" detail="Saisies manuelles" onPress={()=>nav('expense-manual')}/>
   <Section>Calculées depuis les rapports</Section>
   <Tile title="Aliment" detail={cash(feed.reduce((n,x)=>n+(x.amount??0),0))+' · '+n.format(feed.reduce((n,x)=>n+(x.quantity??0),0))+' sacs des rapports saisis'} onPress={()=>nav('expense-feed')}/>
   <Tile title="Produits vétérinaires" detail={cash(vet.reduce((n,x)=>n+(x.amount??0),0))+' · '+vet.filter(x=>x.amount===null).length+' prix manquant(s)'} onPress={()=>nav('expense-vet')}/>
   {edit&&<Action label="Ajouter une dépense" onPress={()=>nav('expense-add')}/>}
   <Action label="Voir le journal des charges" mode="outline" onPress={()=>nav('expense-journal')}/>
  </>;
 }
 if(route.name==='expense-rows'){
  const rows=journal.filter(row=>route.rowIds?.includes(row.id)&&canChange(row));
  return <><Intro kicker={K} title={route.intent==='delete'?'Choisir la dépense à supprimer':'Choisir la dépense à modifier'} caption={route.title}/>
   {rows.length?rows.map(row=><Tile key={row.id} title={fr(row.date)} detail={row.label+' · '+cash(row.amount)+(row.quantity!=null?' · '+n.format(row.quantity)+(row.unit?' '+row.unit:''):'')} onPress={()=>route.intent==='delete'?removeCharge(row):editCharge(row)} onLongPress={longCharge(row)}/>):<Text style={ui.muted}>Aucune autre dépense à corriger.</Text>}{Err}
  </>;
 }
 if(route.name==='expense-quantity'){
  if(!originalCharge||!canChange(originalCharge))return <Intro title="Dépense indisponible"/>;
  const row=originalCharge;
  return <><Intro kicker={K} title="Modifier la consommation" caption={row.label+' · '+fr(row.date)}/>
   <Field label={row.category==='feed'?'Quantité consommée (sacs)':'Quantité consommée ('+(row.unit??'g ou ml')+')'} value={amount} onChangeText={changeAmount} keyboardType="decimal-pad"/>
   <Tile title="Montant actuel" detail={cash(row.amount)}/>
   <Text style={ui.note}>Le prix confirmé reste inchangé ; le montant et le stock lié seront recalculés. Pour modifier un prix, utilisez le tarif ou la Pharmacie.</Text>
   {Err}<Action label="Enregistrer la correction" onPress={()=>commit(s=>pharmacy.changeReportCharge(s,route,row,{quantity:amount},sourceId,chargeRevision)).then(back,e=>setError(e.message))}/>
  </>;
 }
 if(route.name==='expense-vet'){
  const groups=m.vetExpenses(b,true),missing=groups.reduce((sum,x)=>sum+x.missingCount,0);
  return <><Intro kicker={K} title="Produits vétérinaires" caption="Coût cumulé par produit pour cette bande."/>
   {gestureHint}<Tile tint title={cash(groups.reduce((sum,x)=>sum+x.amount,0))} detail={'Charges confirmées'+(missing?' · '+missing+' prix à compléter':'')}/>
   {groups.length?groups.map(x=><Tile key={x.id} title={x.label}
    detail={(x.pricedCount?cash(x.amount)+(x.missingCount?' confirmés':''):'Non valorisé')+(x.missingCount?' · '+x.missingCount+' prix à compléter':'')}
    onPress={x.missingRowId?()=>nav('expense-price',{rowId:x.missingRowId}):undefined} onLongPress={x.rows.some(canChange)?()=>chargeMenu(x.label,x.rows):undefined}/>):<Text style={ui.muted}>Aucun produit vétérinaire utilisé.</Text>}
   {Err}{!!missing&&<Action mode="outline" label="Prix à compléter" onPress={()=>nav('expense-pending')}/>}
  </>;
 }
 if(route.name==='expense-heating'){
  const days=m.heatingDays(b),manual=getRows('heating').filter(x=>x.source==='manual');
  return <><Intro kicker={K} title="Chauffage" caption="Choisissez le jour à corriger."/>{gestureHint}
   {days.length?days.map(date=>{
    const row=m.records(b)[date];
    return <Tile key={date} title={fr(date)} detail={(row.fuel?.type?row.fuel.type+' · ':'')+cash(row.heating)} onPress={()=>nav('expense-heating-day',{date})} onLongPress={longCharge(getRows('heating').find(x=>x.date===date&&x.source==='report'))}/>;
   }):<Text style={ui.muted}>Aucun chauffage renseigné dans les rapports.</Text>}
   {!!manual.length&&<><Section>Dépenses saisies séparément</Section>{manual.map(x=><Tile key={x.id} title={x.label} detail={fr(x.date)+' · '+cash(x.amount)} onLongPress={longCharge(x)}/>)}</>}{Err}
  </>;
 }
 if(route.name==='expense-heating-day'){
  const current=m.records(b)[route.date],pos=m.heatingPosition(b,route.date);
  if(!pos||!heatingEdit)return <Intro title="Chauffage indisponible"/>;
  const move=date=>nav('expense-heating-day',{date},{replace:true});
  const updateFuel=(field,value)=>setHeatingEdit(x=>({...x,fuel:{...x.fuel,[field]:value}}));
  const save=async date=>{
   if(heatBusy.current)return;
   heatBusy.current=true;setHeatSaving(true);setError('');
   try{
    await commit(s=>a.updateBand(s,route.orgId,route.farmId,route.bandId,
     x=>m.editHeating(x,route.date,{fuel:heatingEdit.fuel,legacyAmount:heatingEdit.heating},sourceId,heatingRevision),writeRight));
    if(date)move(date);else back();
   }catch(e){setError(e.message);}finally{heatBusy.current=false;setHeatSaving(false);}
  };
  return <><Intro kicker={K} title="Chauffage" caption={fr(route.date)+' · '+pos.position+' sur '+pos.total+' jours saisis'}/>
   {edit?<><Choice label="Type de chauffage" value={heatingEdit.fuel?.type} items={['Bois','Charbon','Gaz']} onChange={value=>updateFuel('type',value)}/>
    {heatingEdit.fuel?.type?<><Field label="Quantité" value={heatingEdit.fuel?.quantity??''} onChangeText={value=>updateFuel('quantity',value)} keyboardType="decimal-pad"/>
      <Field label="Prix unitaire (FCFA)" value={heatingEdit.fuel?.price??''} onChangeText={value=>updateFuel('price',value)} keyboardType="number-pad"/></>:
      <Field label="Ancien montant global (FCFA)" value={heatingEdit.heating??''} onChangeText={heating=>setHeatingEdit(x=>({...x,heating}))} keyboardType="number-pad"/>}
    <Text accessibilityLiveRegion="polite" style={ui.tileTitle}>Total du jour : {m.heatingTotal(heatingEdit)===null?'À calculer':cash(m.heatingTotal(heatingEdit))}</Text>
    {Err}{pos.next&&<Action label="Enregistrer et suivant" disabled={heatSaving} onPress={()=>save(pos.next)}/>}
    <Action mode={pos.next?'outline':'primary'} label="Enregistrer" disabled={heatSaving} onPress={()=>save(null)}/>
    {pos.previous&&<Action mode="quiet" label="Enregistrer et précédent" disabled={heatSaving} onPress={()=>save(pos.previous)}/>}
   </>:<><Tile title={current.fuel?.type??'Chauffage'} detail={(current.fuel?n.format(current.fuel.quantity)+' × '+cash(current.fuel.price)+' · ':'')+cash(current.heating)}/>
    {pos.next&&<Action label="Suivant" onPress={()=>move(pos.next)}/>}
    {pos.previous&&<Action mode="quiet" label="Précédent" onPress={()=>move(pos.previous)}/>}
   </>}
  </>;
 }
 if(route.name==='expense-pending'){
   const missing=journal.filter(x=>x.amount===null);
   return <><Intro kicker={K} title="Prix à compléter" caption="Ces dépenses ne sont pas encore comprises dans le résultat."/>{gestureHint}
    {missing.length?missing.map(x=><Tile key={x.id} title={x.label} detail={fr(x.date)+' · Prix manquant'} onPress={x.category==='vet'?()=>nav('expense-price',{rowId:x.id}):x.category==='feed'&&edit?()=>nav(a.can(org,state.session,'band.manage')?'feed-store-link':'expense-feed-price',{date:x.date}):undefined} onLongPress={longCharge(x)}/>):<Text style={ui.muted}>Tous les prix sont renseignés.</Text>}{Err}
   </>;
 }
 if(route.name==='expense-add'||route.name==='expense-edit'){
   async function pick(){
     try{
      const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.82});
      if(result.canceled)return;
      const uri=result.assets[0].uri;
      const ext=result.assets[0].mimeType==='image/png'?'png':'jpg';
      const dst=new File(Paths.document,'fram-justificatif-'+key()+'.'+ext);
      new File(uri).copy(dst);setPhoto(dst.uri);
     }catch{setError('Impossible de conserver ce justificatif sur le téléphone.');}
   }
   if(!edit||route.name==='expense-edit'&&!manualOriginal)return <Intro title="Dépense indisponible"/>;
   return <><Intro kicker={K} title={manualOriginal?"Modifier la dépense":"Ajouter une dépense"} caption={manualOriginal?manualOriginal.label:"Chauffage ou charge absente des rapports."}/>
    {!manualOriginal&&<><Text style={ui.fieldLabel}>Catégorie</Text><View style={ui.pair}>{[['heating','Chauffage'],['misc','Dépenses diverses'],...(b.feedCostMode==='manual'?[['feedManual','Aliment']]:[])].map(([k,t])=><View key={k} style={ui.fill}><Action mode={k===category?'quiet':'outline'} label={t} onPress={()=>{choose(k);changeLabel(k==='feedManual'?'Aliment':'');}}/></View>)}</View></>}
    <Field label="Date" value={inputDate} onChangeText={changeDate} placeholder="AAAA-MM-JJ" maxLength={10}/>{category==='misc'&&!manualOriginal?<Choice label="Libellé" value={label} items={miscChoices} onCreate={newCatalogItem('miscLabels')} createLabel="Créer un libellé" onChange={changeLabel}/>:<Field label="Libellé" value={label} onChangeText={changeLabel} maxLength={120}/>}<Field label="Montant en FCFA" value={amount} onChangeText={changeAmount} keyboardType="number-pad" maxLength={13}/>
    <Text style={ui.fieldLabel}>Justificatif facultatif</Text><Action label={photo?'Changer la photo':'＋ Ajouter une photo'} mode="outline" onPress={pick}/>
    {photo&&<Image accessibilityLabel="Justificatif sélectionné" source={{uri:photo}} style={{width:80,height:64,borderRadius:6}}/>}
    <Tile tint title="Pas de double saisie" detail="Pour l’aliment et les produits déjà déclarés, ouvrez les charges calculées."/>
    {Err}<Action label={manualOriginal?"Enregistrer la modification":"Enregistrer la dépense"} onPress={()=>fix(x=>manualOriginal?m.changeManualExpense(x,manualOriginal.id,{date:inputDate,label,amount,attachment:photo},sourceId,manualOriginal):m.addExpense(x,{id:sourceId,category,date:inputDate,label,amount,attachment:photo}),back)}/>
   </>;
 }
 if(route.name==='expense-price'){
   const row=journal.find(x=>x.id===route.rowId&&x.category==='vet');
   if(!row)return <Intro title="Produit indisponible"/>;
   if(row.photoId&&(row.unidentified||row.quantity==null))return <><Intro kicker={K} title="Produit à compléter" caption="Identifiez le produit et sa quantité avant de valoriser la consommation."/><VetPhoto scope={route} date={row.date} row={m.records(b)[row.date]?.products.find(x=>x.id===row.productId)} uid={cloudServices?.auth.getCurrentUser()?.uid}/>{canReadReport?<Action label="Ouvrir le rapport d’origine" onPress={()=>reportTo(row.date)}/>:<Text style={ui.note}>Demandez au responsable du rapport de compléter la ligne.</Text>}</>;
   const linked=stock.matchVetItem(vetEnabled?vetData:null,{catalogId:row.catalogId,name:row.label,unit:row.unit});
   if(linked&&row.amount===null){
    const quote=stock.vetReference(vetData,linked,row.date),later=quote?null:stock.vetReference(vetData,linked,today);
    const useQuote=q=>{setError('');return commit(s=>pharmacy.applyKnownPrice(s,route,row.date,row.productId,q,q===later?today:row.date,sourceId)).then(back,e=>setError(e.message));};
    return <><Intro kicker={K} title="Prix à compléter dans la Pharmacie" caption={row.label}/>
    <Tile title={row.label} detail={fr(row.date)+' · Quantité : '+n.format(row.quantity)+' '+(row.unit??'')}/>
    {stock.canRead(state,route.orgId,route.farmId,'vet')?<Action label="Ouvrir le produit en pharmacie" onPress={()=>go({name:'inventory-item',orgId:route.orgId,farmId:route.farmId,kind:'vet',itemId:linked.id})}/>:<Text style={ui.note}>Demandez au responsable de la pharmacie de compléter le prix de l’achat ou son tarif applicable.</Text>}
    {quote&&edit&&<Action label="Appliquer le prix de la date de consommation" onPress={()=>useQuote(quote)}/>}
    {!quote&&<Text style={ui.note}>Aucun prix d’achat ou tarif applicable à la date de cette consommation.</Text>}
    {later&&edit&&<Action mode="outline" label="Appliquer le prix ultérieur à cette consommation" onPress={()=>Alert.alert('Prix postérieur à la consommation', 'Ce prix est daté du '+(later.date??later.effectiveDate)+'. Confirmez que vous souhaitez l’utiliser pour la consommation du '+row.date+'.',[{text:'Annuler',style:'cancel'},{text:'Confirmer',onPress:()=>useQuote(later)}])}/>}
    {Err}</>;}
   return <><Intro kicker={K} title="Prix à renseigner" caption="Complétez le rapport d’origine sans créer une deuxième dépense."/>
    <Tile tint title={row.label} detail={fr(row.date)+' · Quantité : '+n.format(row.quantity)}/>{edit&&row.amount===null&&<Field label={row.unit?'Prix en FCFA par '+row.unit:'Prix unitaire en FCFA'} value={amount} onChangeText={changeAmount} keyboardType="decimal-pad" maxLength={29}/>}
    {row.amount!==null&&<Tile title="Montant confirmé" detail={cash(row.amount)}/>}
    {Err}{edit&&row.amount===null&&<Action label="Enregistrer le prix" onPress={()=>fix(x=>m.priceProduct(x,row.date,row.productId,amount,sourceId),back)}/>}
   </>;
 }
 if(route.name==='expense-feed-price'){
  if(!edit)return <Intro title="Modification non autorisée"/>;
  const catalog=(o,f)=>stock.enabled(o,'feed')?f?.inventory?.feed?.items??[]:[];
  const input=()=>({id:sourceId,from:ageStart,to:ageEnd,price:bandPrice,useStore});
  const verify=()=>{try{setError('');setFeedPreview(settings.previewOverride(state,b,input(),catalog(org,farm)).rows);}catch(e){setError(e.message);}};
  const apply=()=>commit(s=>{
   const o=a.orgOf(s,route.orgId),f=o?.farms.find(x=>x.id===route.farmId);
   return a.updateBand(s,route.orgId,route.farmId,route.bandId,x=>{
    const p=settings.previewOverride(s,x,input(),catalog(o,f));
    if(JSON.stringify(p.rows)!==JSON.stringify(feedPreview))throw new Error('Les prix ou rapports ont changé. Vérifiez à nouveau l’impact.');
    return p.band;
   },writeRight);
  }).then(back,e=>setError(e.message));
  return <><Intro title="Prix d’aliment de cette bande" kicker={K} caption="Le changement s’applique seulement aux âges sélectionnés. Il ne change pas le stock."/>
   <Field label="À partir de l’âge (jours)" value={ageStart} onChangeText={v=>{setAgeStart(v);setFeedPreview(null);}} keyboardType="number-pad"/>
   <Field label="Jusqu’à l’âge (vide : jusqu’à la fin)" value={ageEnd} onChangeText={v=>{setAgeEnd(v);setFeedPreview(null);}} keyboardType="number-pad"/>
   <Action mode="outline" label={useStore?'Reprendre le prix du Magasin : oui':'Reprendre le prix du Magasin'} onPress={()=>{setUseStore(!useStore);setFeedPreview(null);}}/>
   {!useStore&&<Field label="Votre prix par sac (FCFA)" value={bandPrice} onChangeText={v=>{setBandPrice(v);setFeedPreview(null);}} keyboardType="number-pad"/>}
   {Err}<Action label="Vérifier l’impact" onPress={verify}/>
   {feedPreview&&<>{feedPreview.length?feedPreview.map(x=><Tile key={x.date} title={'Jour '+x.day+' · '+fr(x.date)} detail={cash(x.before)+' → '+cash(x.after)}/>):<Text style={ui.muted}>Aucun rapport existant concerné.</Text>}
    <Action label="Confirmer le prix de cette bande" onPress={apply}/></>}
  </>;
 }
 const kind=route.name==='expense-feed'?'feed':route.name==='expense-vet'?'vet':null;
 const list=kind?getRows(kind):route.name==='expense-manual'?getRows('misc'):journal;
 const title=kind==='feed'?'Coût de l’aliment':kind==='vet'?'Produits vétérinaires':route.name==='expense-manual'?'Dépenses diverses':'Journal des charges';
 return <><Intro kicker={K} title={title} caption={kind==='feed'?'Les quantités viennent des rapports de la bande.':undefined}/>{gestureHint}
  {!kind&&route.name==='expense-journal'&&<Tile tint title="Montant de départ" detail={cash(b.costs)+' · Valeur initiale de la bande'}/>}
  {kind==='feed'&&<Tile tint title={cash(list.reduce((sum,x)=>sum+(x.amount??0),0))} detail={b.feedCostMode==='manual'?'Achats saisis dans les dépenses':n.format(list.filter(x=>x.amount!==null).reduce((sum,x)=>sum+(x.quantity??0),0))+' sacs valorisés'}/>}
  {kind==='feed'&&<>
   {edit&&<>{a.can(org,state.session,'band.manage')&&<Action label="Associer un tarif" onPress={()=>nav('feed-store-link')}/>}
    <Action mode="quiet" label="Prix manuel de cette bande (facultatif)" onPress={()=>nav('expense-feed-price')}/>
    <Tile title={b.feedCostMode==='manual'?'Mode : achats saisis':'Mode : consommation valorisée'} detail="Une seule méthode entre dans le bilan. Les données de l’autre restent conservées."/>
    <Action mode="quiet" label={b.feedCostMode==='manual'?'Utiliser les quantités des rapports':'Utiliser les achats saisis dans les dépenses'} onPress={()=>fix(x=>({...x,feedCostMode:x.feedCostMode==='manual'?'computed':'manual'}))}/>
    {b.feedCostMode==='manual'&&<Action mode="outline" label="Ajouter un achat d’aliment" onPress={()=>nav('expense-add',{category:'feedManual'})}/>}</>}
   {Err}<Section>{b.feedCostMode==='manual'?'Achats saisis':'Consommation par âge et tarif'}</Section></>}
  {kind==='feed'&&b.feedCostMode!=='manual'?(m.feedPeriods(b).length?m.feedPeriods(b).map((p,i)=>{const rows=list.filter(x=>x.source==='report'&&x.date>=p.from&&x.date<=p.to);const menu=rows.some(canChange)?()=>chargeMenu(p.age+' · '+p.formula,rows):undefined;return <Tile key={p.from+'/'+i} title={p.age+' · '+p.formula} onLongPress={menu}>
   <Text style={ui.muted}>{'J'+p.firstDay+' à J'+p.lastDay+' · '+p.days+' jour(s) · '+fr(p.from)+' au '+fr(p.to)}</Text>
   <Text style={ui.muted}>{p.code?'Tarif '+p.code+' · '+(p.storeName??'Magasin'):'Prix de bande'} · {cash(p.price)} / sac</Text>
   <View style={ui.moneyRow}><Text style={ui.fieldLabel}>{n.format(p.quantity)} sacs</Text><Text style={ui.metricVal}>{cash(p.amount)}</Text></View>
   {p.missingQuantity>0&&<Text style={ui.error}>{n.format(p.missingQuantity)} sacs non valorisés</Text>}
   {p.recordedDays<p.days&&<Text style={ui.muted}>{p.recordedDays} jours renseignés sur {p.days}</Text>}
  </Tile>}):<Text style={ui.muted}>Aucune consommation enregistrée.</Text>):list.length?list.map(x=><View key={x.id} style={{gap:5}}><Tile title={x.label} detail={fr(x.date)+' · '+cash(x.amount)+(x.feedRate?.tariffCode?' · '+cash(x.feedRate.price)+' / sac · Tarif '+x.feedRate.tariffCode+' · '+x.feedRate.storeName:x.source==='report'?' · Rapport d’origine':' · Saisie manuelle')} onPress={x.category==='vet'?()=>nav('expense-price',{rowId:x.id}):x.category==='heating'&&x.source==='report'?()=>nav('expense-heating-day',{date:x.date}):x.source==='report'&&canReadReport?()=>reportTo(x.date):undefined} onLongPress={longCharge(x)}/>
   {x.attachment&&<Image accessibilityLabel={'Justificatif : '+x.label} source={{uri:x.attachment}} style={{width:92,height:76,borderRadius:7}}/>}</View>):<Text style={ui.muted}>Aucune ligne enregistrée ici.</Text>}
  {kind==='feed'&&<><Tile tint title="Corriger à la source" detail={'Quantités : rapport d’origine.\nPrix : choisir un tarif du Magasin ou un prix manuel facultatif.'}/>{canReadReport&&<Action mode="outline" label="Ouvrir les rapports d’origine" onPress={()=>nav('report-period')}/>}</>}
  {Err}{route.name==='expense-manual'&&edit&&<Action label="Ajouter une dépense" onPress={()=>nav('expense-add')}/>}
 </>;
}
