import React,{useRef,useState} from 'react';
import {Alert,Image,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Tile,Intro,Field,Section,ui} from '../access/chrome';
import * as Picker from 'expo-image-picker';
import { File,Paths } from 'expo-file-system';
import VetProductFields,{measureName,priceFormat} from './VetProductFields';
import {StockHistory} from '../sharedWorkspace/Screens';
import {cloudServices} from '../cloudBackup/services';
const vet=require('./conditionnement.cjs');
const stock=require('./model.cjs');
const {pharmacyActions}=require('../navigation/modules.cjs');

const n=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const money=value=>value===undefined?'Prix à compléter':n.format(value)+' FCFA';
const day=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const makeId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const flow=({orgId,farmId,kind})=>({orgId,farmId,kind});

export default function Inventory({state,route,go,back,commit}){
 const {orgId,farmId,kind,itemId,name,subject}=route;
 const [search,setSearch]=useState(''),[archived,toggleArchived]=useState(false);
 const [article,setArticle]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
 const [error,showError]=useState(''),[busy,setBusy]=useState(false);
 const actionId=useRef(makeId()),pending=useRef(false);
 const data=stock.canRead(state,orgId,farmId,kind)?stock.list(state,orgId,farmId,kind):null;
 const current=data?.items.find(i=>i.id===itemId),today=day();
 const target=name==='inventory-reverse'?data?.movements.find(m=>m.id===subject&&m.itemId===itemId):null;
 const rectify=kind==='vet'&&name==='inventory-reverse';
 const [date,setDate]=useState(()=>rectify&&target?target.date:today);
 const [quantity,setQuantity]=useState(()=>rectify&&target?String((target.countedMilli??Math.abs(target.deltaMilli))/1000):'');
 const [purchase,setPurchase]=useState(()=>rectify&&current&&stock.correctAsPurchase(target,current)?stock.correctionPurchaseForm(target,current):{quantity:'',measure:'',count:'',capacity:'',capacityUnit:'',total:'',unitPrice:''});
 const expectedTarget=useRef(target?JSON.stringify(target):null);
 const [vetForm,setVetForm]=useState(()=>current?{
  ...vet.blankForm,...current.packaging,name:current.name,category:current.category??'',
  measure:current.packaging?.measure??(vet.measures.includes(current.unit)?current.unit:'g'),
  capacity:current.packaging?String(current.packaging.capacity):'',
 }:{...vet.blankForm,name:route.declaredName??'',measure:route.declaredUnit??'g'});
 const [legacy,setLegacy]=useState(()=>!!current&&!current.packaging);

 if(!data)return <Intro title="Stock indisponible" caption="Le module est désactivé ou vous n’avez pas accès à cette ferme."/>;
 const canWrite=stock.canEdit(state,orgId,farmId,kind);
 const company=state.organisations.find(o=>o.id===orgId),farm=company.farms.find(x=>x.id===farmId);
 const moduleTitle=stock.kinds[kind],noun=kind==='feed'?'aliment':'produit vétérinaire';
 const path={...flow(route),itemId};
 const goTo=(target,extra={},options={})=>go({name:target,...path,...extra},options);
 const save=async(work,after)=>{
  if(pending.current)return;
  pending.current=true;setBusy(true);showError('');
  try{await commit(work);after?.();}catch(e){showError(e.message);}finally{pending.current=false;setBusy(false);}
 };
 const err=error?<Text style={ui.error} accessibilityRole="alert">{error}</Text>:null;
 const quote=item=>kind==='vet'?stock.vetReference(data,item,today):stock.priceAt(item,today);
 const priceLabel=(item,price=quote(item))=>price?
  priceFormat.format(vet.unitRate(price.amount,price.packaging))+' FCFA / '+item.unit:'Prix à compléter';
 const packageLabel=pack=>pack?pack.type+' de '+n.format(pack.capacity)+' '+pack.measure:'';

 const caption=farm.name+' · '+moduleTitle;
 const onlineUid=cloudServices?.auth.getCurrentUser()?.uid;
 const onlineOwner=!!(onlineUid&&company.owner===state.session&&company.directoryOnlineUid===onlineUid);
 if(name==='inventory-remote-movements')return onlineOwner?<StockHistory uid={onlineUid} route={{...route,stockKind:route.allStock?null:kind}} title={farm.name}/>:<Intro title="Déclarations distantes non autorisées"/>;
 if(name==='inventory-actions'&&kind==='vet')return <><Intro title="Actions de la pharmacie" kicker={farm.name}/>
  {pharmacyActions.filter(a=>a.id==='forecast'||canWrite).map(a=><Tile key={a.id} title={a.label} onPress={()=>goTo(a.route,{subject:a.subject})}/>)}
  {canWrite?<Tile title="Actualiser les prix manquants des bandes" detail="Conserve les prix déjà confirmés" onPress={()=>{if(!busy)save(s=>stock.refreshVetPrices(s,orgId,farmId,makeId()),()=>Alert.alert('Prix actualisés','Les prix déjà confirmés sont conservés. Les dates sans prix applicable restent à compléter.'));}}/>:null}
  {onlineOwner?<Tile title="Déclarations distantes" detail="Mouvements transmis et état de traitement" onPress={()=>goTo('inventory-remote-movements')}/>:null}
  {canWrite?<Tile title="Lier la pharmacie" detail="Demander l’accord du PDG de l’entreprise destinataire" onPress={()=>goTo('module-link-create')}/>:null}
  {err}
 </>;
 if(name==='inventory-list'){
  const declared=kind==='vet'&&!archived?stock.declaredVetProducts(farm,data,company,state.session):[];
  const selected=data.items.filter(i=>i.archived===archived&&i.name.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr')));
  return <><Intro title={moduleTitle} kicker={farm.name} caption={kind==='feed'?'Aliments, prix et stock de cette ferme.':'Produits vétérinaires, prix et stock de cette ferme.'}/>
   {canWrite&&!archived&&<Action label={'Ajouter un '+noun} onPress={()=>goTo('inventory-add')}/>}
   {kind==='vet'&&!archived&&<Tile title="Actions de la pharmacie" detail="Achats, inventaire, prévisions et gestion des prix" onPress={()=>goTo('inventory-actions')}/>}
   {kind!=='vet'&&onlineOwner?<Tile title="Déclarations distantes" detail="Mouvements transmis et état de traitement" onPress={()=>goTo('inventory-remote-movements')}/>:null}
   <Field label="Rechercher" value={search} onChangeText={setSearch} placeholder={'Nom de l’'+(kind==='feed'?'aliment':'article')}/>
   <View style={ui.row}><Action compact mode={archived?'outline':'primary'} label="En service" onPress={()=>toggleArchived(false)}/><Action compact mode={archived?'primary':'outline'} label="Archivés" onPress={()=>toggleArchived(true)}/></View>
   {selected.length?selected.map(i=><Tile key={i.id} title={i.name} detail={n.format(stock.availableMilli(data,i.id)/1000)+' '+i.unit+' en stock · '+(kind==='vet'&&i.category?i.category+' · ':'')+priceLabel(i)} onPress={()=>goTo('inventory-item',{itemId:i.id})}/>):<Text style={ui.muted}>{search?'Aucun résultat.':archived?'Aucun article archivé.':'Aucun article enregistré dans cette ferme.'}</Text>}
   {declared.length>0&&<><Section>Produits déclarés dans les bandes, à rattacher</Section>{declared.filter(i=>i.name.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr'))).map(i=><Tile key={JSON.stringify(i)} title={i.name} detail={(i.unit??'Unité à vérifier')+' · Fiche pharmacie à créer ou vérifier'} onPress={canWrite?()=>goTo('inventory-add',{declaredName:i.name,declaredUnit:i.unit}):undefined}/>)}</>}
   {err}
  </>;
 }
 if(name==='inventory-choose'&&kind==='vet'){
  const buying=subject==='purchase';
  if(!canWrite||(!buying&&subject!=='count'))return <Intro title="Action non autorisée"/>;
  const items=data.items.filter(i=>!i.archived);
  const selected=items.filter(i=>i.name.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr')));
  return <><Intro title={buying?'Nouvel achat':'Faire un inventaire'} kicker={caption}
    caption={buying?'Choisissez le produit acheté ou créez sa fiche.':'Choisissez le produit dont vous avez compté le stock.'}/>
   {buying&&<Action label="Nouveau produit" mode={items.length?'outline':'primary'} onPress={()=>goTo('inventory-add',{subject:'purchase'})}/>}
   {items.length>0&&<Field label="Rechercher un produit" value={search} onChangeText={setSearch}/>}
   {selected.map(i=><Tile key={i.id} title={i.name} detail={n.format(stock.availableMilli(data,i.id)/1000)+' '+i.unit+' en stock'}
     onPress={()=>goTo(buying?(vet.measures.includes(i.unit)?'inventory-purchase':'inventory-purchase-legacy'):'inventory-count',{itemId:i.id})}/>)}
   {!selected.length&&<Text style={ui.muted}>{search?'Aucun produit ne correspond.':'Aucun produit actif dans cette pharmacie.'}</Text>}
  </>;
 }
 if(name==='inventory-add'&&kind==='vet'&&subject==='purchase'){
  if(!canWrite)return <Intro title="Ajout non autorisé"/>;
  return <><Intro title="Nouveau produit pour l’achat" kicker={caption} caption="Créez sa fiche, puis renseignez l’achat."/>
   <VetProductFields value={vetForm} onChange={setVetForm} categoryItems={data.items} profileOnly/>
   {err}<Action label="Créer et saisir l’achat" disabled={busy} onPress={()=>save(s=>stock.createVetProduct(s,orgId,farmId,{
    ...vetForm,quantity:'',count:'',unitPrice:'',total:'',id:actionId.current,effectiveDate:today,boughtOn:today
   }),()=>goTo('inventory-purchase',{itemId:actionId.current},{replace:true}))}/>
  </>;
 }
 if(name==='inventory-add'){
  if(!canWrite)return <Intro title="Ajout non autorisé"/>;
  return <><Intro title={'Ajouter un '+noun} kicker={caption}/>
   {kind==='vet'?<VetProductFields value={vetForm} onChange={setVetForm} categoryItems={data.items}/>:<>
    <Field label="Nom" value={article} onChangeText={setArticle} maxLength={90}/>
    <Tile title="Unité" detail="Sac et fractions de sac"/>
    <Text style={ui.muted}>Vous pourrez ajouter le prix et le stock depuis la fiche.</Text>
   </>}
   {err}<Action label={kind==='vet'?'Créer le produit':'Créer l’article'} disabled={busy} onPress={()=>save(s=>kind==='vet'?
    stock.createVetProduct(s,orgId,farmId,{...vetForm,id:actionId.current,effectiveDate:today,boughtOn:today}):
    stock.addItem(s,orgId,farmId,kind,{id:actionId.current,name:article,unit:'sac'}),
    ()=>goTo('inventory-item',{itemId:actionId.current},{replace:true}))}/>
  </>;
 }
 if(!current)return <Intro title="Article indisponible"/>;
 if(name==='inventory-item'){
  const movements=stock.timeline(data,current.id).slice().reverse();
  const prices=current.prices.slice().reverse();
  const choosePhoto=async()=>{
   if(pending.current)return;
   pending.current=true;setBusy(true);showError('');
   try {
    const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.78});
    if(result.canceled)return;
    const asset=result.assets[0],src=new File(asset.uri), ext=asset.mimeType==='image/png'?'png':asset.mimeType==='image/webp'?'webp':'jpg';
    const dst=new File(Paths.document,'farem-produit-'+makeId()+'.'+ext);
    src.copy(dst);
    try {await commit(s=>stock.vetPhoto(s,orgId,farmId,current.id,dst.uri));}
    catch(e){dst.delete();throw e;}
   } catch(e){showError(e.message);} finally {pending.current=false;setBusy(false);}
  };
  const changeStatus=()=>save(s=>stock.setArchived(s,orgId,farmId,kind,current.id,!current.archived));
  return <><Intro title={current.name} kicker={caption} caption={current.archived?'Article archivé · historique conservé':undefined}/>
   {current.photo&&<Image source={{uri:current.photo}} accessibilityLabel={'Photo de '+current.name} style={{width:'100%',height:180,borderRadius:14}} resizeMode="contain"/>}
   <Tile tint title={n.format(stock.availableMilli(data,current.id)/1000)+' '+current.unit+' en stock'} detail={[current.category,packageLabel(current.packaging),priceLabel(current)].filter(Boolean).join(' · ')}/>
   {stock.availableMilli(data,current.id)<0&&<Text style={ui.note}>Écart de stock : {n.format(-stock.availableMilli(data,current.id)/1000)} {current.unit} à vérifier. Mouvements conservés.</Text>}{canWrite&&!current.archived&&<><View style={ui.row}><Action compact label="Entrée de stock" onPress={()=>goTo('inventory-move',{subject:'in'})}/><Action compact mode="outline" label="Sortie de stock" onPress={()=>goTo('inventory-move',{subject:'out'})}/></View>
    {kind==='vet'&&<>
     {vet.measures.includes(current.unit)&&<Action mode="outline" label="Enregistrer un achat" onPress={()=>goTo('inventory-purchase')}/>}
     <Action mode="outline" label="Compter le stock" onPress={()=>goTo('inventory-count')}/>
     <Action mode="outline" label="Modifier le produit" onPress={()=>goTo('inventory-edit')}/>
     <Action mode="outline" label={current.photo?'Remplacer la photo':'Ajouter une photo (facultatif)'} disabled={busy} onPress={choosePhoto}/>
     {current.photo&&<Action mode="quiet" label="Retirer la photo" disabled={busy} onPress={()=>save(s=>stock.vetPhoto(s,orgId,farmId,current.id,null))}/>}
    </>}
    <Action mode="outline" label="Mettre à jour le prix" onPress={()=>goTo('inventory-price')}/></>}
   <Section>Historique des mouvements</Section>
   {movements.length?movements.map(m=><View key={m.id} style={ui.box}>
    <Text style={ui.tileTitle}>{m.deltaMilli>0?'+':m.deltaMilli<0?'−':''}{n.format(Math.abs(m.deltaMilli)/1000)} {current.unit}</Text>
    <Text style={ui.muted}>{m.date+' · '+(m.reverses?'Annulation : ':m.corrects?'Rectifié : ':'')+m.reason+(m.sharedCommandId?' · Déclaration distante':'')}</Text>
    {m.countedMilli!=null&&<Text style={ui.muted}>Comptage physique : {n.format(m.countedMilli/1000)} {current.unit}</Text>}
    {movements.some(x=>x.reverses===m.id)&&<Text style={ui.muted}>Mouvement remplacé ou annulé</Text>}
    {m.receipt&&<Text style={ui.muted}>{m.receipt.count!=null?m.receipt.count+' × '+m.receipt.capacity+' '+m.receipt.measure+' · ':''}{m.receipt.amountTotal==null?'Prix non renseigné':money(m.receipt.amountTotal)+' · '+money(m.receipt.rate)+' / '+m.receipt.rateUnit}</Text>}
    {kind==='vet'&&canWrite&&!current.archived&&m.receipt?.amountTotal===null&&!m.reverses&&!movements.some(x=>x.reverses===m.id)&&<Action compact mode="outline" label="Renseigner le prix de cet achat" onPress={()=>goTo('inventory-purchase-price',{subject:m.id})}/>}
    {m.purchase&&<Text style={ui.muted}>{m.purchase.count+' × '+packageLabel(m.purchase.packaging)+(m.purchase.amount==null?'':' · '+money(m.purchase.amount)+' par contenant')}</Text>}
    {canWrite&&!current.archived&&!m.reverses&&!m.source&&!movements.some(x=>x.reverses===m.id)&&<View style={{alignSelf:'flex-start'}}><Action compact label="Rectifier" mode="quiet" onPress={()=>goTo('inventory-reverse',{subject:m.id})}/></View>}
   </View>):<Text style={ui.muted}>Aucun mouvement enregistré.</Text>}
   <Section>Historique des prix</Section>
   {prices.length?prices.map(p=><Tile key={p.id} title={money(p.amount)} detail={[p.packaging?'Par '+packageLabel(p.packaging)+' · '+priceLabel({unit:p.packaging.measure},p):p.unit?'Par '+p.unit:null,'À partir du '+p.effectiveDate].filter(Boolean).join(' · ')}/>):<Text style={ui.muted}>Aucun prix enregistré.</Text>}
   {err}{canWrite&&<Action mode={current.archived?'outline':'danger'} disabled={busy} label={current.archived?'Réactiver':'Archiver'} onPress={()=>current.archived?changeStatus():Alert.alert('Archiver cet article ?','Son historique restera disponible.',[{text:'Annuler',style:'cancel'},{text:'Archiver',onPress:changeStatus}])}/>}
  </>;
 }
 if(!canWrite||current.archived)return <Intro title="Modification non autorisée"/>;
 if(name==='inventory-purchase-legacy'&&kind==='vet')return <><Intro title="Nouvel achat" kicker={caption} caption={current.name}/>
  <Text style={ui.muted}>Ce produit utilise une ancienne unité ({current.unit}). Pour saisir un achat tarifé en g ou ml, vérifiez d’abord sa fiche. Vous pouvez aussi enregistrer une entrée avec son unité actuelle.</Text>
  <Action label="Modifier le produit" onPress={()=>goTo('inventory-edit')}/>
  <Action mode="outline" label="Enregistrer une entrée de stock" onPress={()=>goTo('inventory-move',{subject:'in'})}/>
 </>;
 if((name==='inventory-purchase'||(rectify&&stock.correctAsPurchase(target,current)))&&kind==='vet'){
  if(!vet.measures.includes(current.unit))return <Intro title="Configurez d’abord le conditionnement en g ou ml"/>;
  const form={...purchase,measure:purchase.measure||current.unit,capacityUnit:purchase.capacityUnit||current.unit};
  const update=k=>v=>{setPurchase(x=>({...x,[k]:v,...(rectify?(k==='total'?{unitPrice:''}:k==='unitPrice'?{total:''}:{}):{}),...(k==='count'&&v&&current.packaging&&!x.capacity?{capacity:String(current.packaging.capacity),capacityUnit:current.packaging.measure}:{})}));showError('');};
  const field=(k,label,keyboardType='decimal-pad')=><Field label={label} value={form[k]} onChangeText={update(k)} keyboardType={keyboardType}/>;
  const units=k=><View style={ui.row}>{(current.unit==='g'?['g','kg']:['ml','L']).map(u=><Action key={u} compact label={u} mode={form[k]===u?'primary':'outline'} onPress={()=>update(k)(u)}/>)}</View>;
  let summary=null,conflict=null;
  try{summary=stock.purchaseDetails(current.unit,form,true);}catch(e){if(e.message.includes('ne correspond'))conflict=e.message;}
  const containerMode=!!(form.count||form.capacity);
  return <><Intro title={rectify?'Rectifier un achat':'Enregistrer un achat'} kicker={caption} caption={current.name}/>
   {rectify&&<Tile title={'Achat d’origine du '+target.date} detail={n.format(target.deltaMilli/1000)+' '+current.unit+' · Original conservé dans l’historique.'}/>}
   <Section>Quantité directe</Section>{field('quantity','Quantité achetée')}{units('measure')}
   <Section>Ou par contenants</Section>{field('count','Nombre de contenants','number-pad')}{field('capacity','Contenance par contenant')}{units('capacityUnit')}
   {conflict&&!error&&<Text style={ui.error} accessibilityRole="alert">{conflict}</Text>}
   <Section>Prix · facultatif</Section>
   {field('total','Prix total (FCFA)','number-pad')}{field('unitPrice','Prix unitaire (FCFA / '+(containerMode?'contenant':form.measure)+')')}
   {summary&&<Tile tint title={n.format(summary.milli/1000)+' '+current.unit+(rectify?' corrigés':' à ajouter')} detail={summary.amountTotal==null?'Prix non renseigné':money(summary.amountTotal)+' au total · '+money(summary.rate)+' / '+summary.rateUnit}/>}
   <Field label="Date d’achat (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
   {rectify&&<><Field label="Motif" value={reason} onChangeText={setReason} maxLength={140}/><Text style={ui.muted}>Le stock est ajusté sans doubler l’achat. Les prix des consommations déjà confirmées restent inchangés.</Text></>}
   {err}<Action label={rectify?'Enregistrer la correction':'Enregistrer l’achat'} disabled={busy} onPress={()=>save(s=>rectify?stock.rectifyVetMovement(s,orgId,farmId,current.id,target.id,{...form,id:actionId.current,date,reason,expected:expectedTarget.current}):stock.vetPurchase(s,orgId,farmId,current.id,{...form,id:actionId.current,date}),back)}/>
  </>;
 }
 if(name==='inventory-count'&&kind==='vet')return <><Intro title="Faire un inventaire" kicker={caption} caption={current.name}/>
  <Tile title={n.format(stock.availableMilli(data,current.id)/1000)+' '+current.unit+' dans le registre'} detail="Le comptage ajoute un ajustement au journal sans effacer les mouvements."/>
  <Field label={'Quantité réellement trouvée ('+current.unit+')'} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad"/>
  <Field label="Motif du comptage (facultatif)" value={reason} onChangeText={setReason} maxLength={140}/>
  {err}<Action label="Valider le comptage" disabled={busy} onPress={()=>save(s=>stock.vetCount(s,orgId,farmId,current.id,{id:actionId.current,date:today,quantity,reason:reason.trim()||'Inventaire physique'}),back)}/>
 </>;
 if(name==='inventory-edit'&&kind==='vet')return <><Intro title="Modifier le produit" kicker={caption}
  caption="Une nouvelle contenance peut changer le prix par g ou ml dès aujourd’hui. Le stock et les rapports enregistrés ne sont pas modifiés."/>
  <VetProductFields value={vetForm} onChange={setVetForm} categoryItems={data.items} editing legacy={legacy} toggleLegacy={current.packaging?undefined:()=>setLegacy(!legacy)}/>
  {err}<Action label="Enregistrer le produit" disabled={busy} onPress={()=>save(s=>stock.editVetProduct(s,orgId,farmId,current.id,
   {...vetForm,keepLegacy:legacy,id:actionId.current,effectiveDate:today}),back)}/>
 </>;
 if(name==='inventory-purchase-price'&&kind==='vet'){
  const receipt=data.movements.find(x=>x.id===subject&&x.itemId===itemId)?.receipt;
  if(!receipt||receipt.amountTotal!==null)return <Intro title="Achat indisponible ou déjà valorisé"/>;
  return <><Intro title="Prix d’achat" kicker={caption} caption={current.name}/>
   <Tile tint title={n.format(receipt.milli/1000)+' '+current.unit+' achetés'} detail="Le stock ne sera pas modifié."/>
   <Field label="Prix total de l’achat (FCFA)" keyboardType="number-pad" value={purchase.total} onChangeText={v=>setPurchase(x=>({...x,total:v}))}/>
   <Field label={'Ou prix par '+receipt.rateUnit+' (FCFA)'} keyboardType="decimal-pad" value={purchase.unitPrice} onChangeText={v=>setPurchase(x=>({...x,unitPrice:v}))}/>
   <Text style={ui.muted}>Les consommations non valorisées à la date applicable seront calculées automatiquement. Les anciens montants confirmés ne changent pas.</Text>
   {err}<Action label="Enregistrer le prix d’achat" disabled={busy} onPress={()=>save(s=>stock.completeVetPurchasePrice(s,orgId,farmId,itemId,subject,{id:actionId.current,total:purchase.total,unitPrice:purchase.unitPrice}),back)}/>
  </>;
 }
 if(name==='inventory-price')return <><Intro title="Mettre à jour le prix" kicker={caption} caption={current.name+' · Prix de référence de la ferme.'}/>
  <Field label={'Prix en FCFA par '+(packageLabel(current.packaging)||measureName(current.unit))} value={amount} onChangeText={setAmount} keyboardType="number-pad"/>
  <Field label="Date d’effet (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
  <Text style={ui.muted}>Seuls les produits encore sans prix sont valorisés à la date applicable. Les montants déjà confirmés restent inchangés.</Text>
  {err}<Action label="Enregistrer le prix" disabled={busy} onPress={()=>save(s=>stock.setPrice(s,orgId,farmId,kind,current.id,{id:actionId.current,effectiveDate:date,amount}),back)}/>
 </>;
 if(name==='inventory-move'||name==='inventory-reverse'){
  const reversed=name==='inventory-reverse';
  if(!reversed&&!['in','out'].includes(subject))return <Intro title="Mouvement indisponible"/>;
  if(reversed&&(!target||target.source))return <Intro title="Mouvement indisponible"/>;
  return <><Intro title={reversed?'Rectifier un mouvement':subject==='in'?'Entrée de stock':'Sortie de stock'} kicker={caption} caption={current.name}/>
   {reversed?<Tile title={'Mouvement du '+target.date} detail={n.format(target.deltaMilli/1000)+' '+current.unit+' · Le mouvement original est conservé.'}/>:<Field label={'Quantité en '+current.unit} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad"/>}
   {rectify&&<Field label={target.countedMilli!=null?'Quantité réellement trouvée ('+current.unit+')':'Quantité corrigée ('+current.unit+')'} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad"/>}
   <Field label="Date (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
   <Field label="Motif" value={reason} onChangeText={setReason} maxLength={140}/>
   {err}<Action label={reversed?'Enregistrer la correction':'Enregistrer le mouvement'} disabled={busy} onPress={()=>save(s=>reversed?(rectify?stock.rectifyVetMovement(s,orgId,farmId,current.id,target.id,{id:actionId.current,date,reason,quantity,expected:expectedTarget.current}):stock.reverseMovement(s,orgId,farmId,kind,target.id,{id:actionId.current,date,reason})):stock.recordMovement(s,orgId,farmId,kind,current.id,{id:actionId.current,date,reason,quantity,direction:subject}),back)}/>
  </>;
 }
 return <Intro title="Stock indisponible"/>;
}
