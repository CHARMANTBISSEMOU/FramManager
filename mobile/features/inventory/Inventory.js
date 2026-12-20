import React,{useRef,useState} from 'react';
import {Alert,Text,View} from 'react-native';
import {Action,Tile,Intro,Field,Section,ui} from '../access/chrome';
import VetProductFields,{measureName,priceFormat} from './VetProductFields';
const vet=require('./conditionnement.cjs');
const stock=require('./model.cjs');

const n=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
const money=value=>value===undefined?'Prix à compléter':n.format(value)+' FCFA';
const day=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const makeId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const flow=({orgId,farmId,kind})=>({orgId,farmId,kind});

export default function Inventory({state,route,go,back,commit}){
 const {orgId,farmId,kind,itemId,name,subject}=route;
 const [search,setSearch]=useState(''),[archived,toggleArchived]=useState(false);
 const [article,setArticle]=useState(''),[date,setDate]=useState(day);
 const [quantity,setQuantity]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
 const [error,showError]=useState(''),[busy,setBusy]=useState(false);
 const actionId=useRef(makeId()),pending=useRef(false);
 const data=stock.canRead(state,orgId,farmId,kind)?stock.list(state,orgId,farmId,kind):null;
 const current=data?.items.find(i=>i.id===itemId),today=day();
 const [vetForm,setVetForm]=useState(()=>current?{
  ...vet.blankForm,...current.packaging,name:current.name,
  measure:current.packaging?.measure??(vet.measures.includes(current.unit)?current.unit:'g'),
  capacity:current.packaging?String(current.packaging.capacity):'',
 }:vet.blankForm);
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
 const quote=item=>kind==='vet'?stock.applicableVetPrice(item,today):stock.priceAt(item,today);
 const priceLabel=(item,price=quote(item))=>price?
  priceFormat.format(vet.unitRate(price.amount,price.packaging))+' FCFA / '+item.unit:'Prix à compléter';
 const packageLabel=pack=>pack?pack.type+' de '+n.format(pack.capacity)+' '+pack.measure:'';

 const caption=farm.name+' · '+moduleTitle;
 if(name==='inventory-list'){
  const selected=data.items.filter(i=>i.archived===archived&&i.name.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr')));
  return <><Intro title={moduleTitle} kicker={farm.name} caption={kind==='feed'?'Aliments, prix et stock de cette ferme.':'Produits vétérinaires, prix et stock de cette ferme.'}/>
   {canWrite&&!archived&&<Action label={'Ajouter un '+noun} onPress={()=>goTo('inventory-add')}/>}
   <Field label="Rechercher" value={search} onChangeText={setSearch} placeholder={'Nom de l’'+(kind==='feed'?'aliment':'article')}/>
   <View style={ui.row}><Action compact mode={archived?'outline':'primary'} label="En service" onPress={()=>toggleArchived(false)}/><Action compact mode={archived?'primary':'outline'} label="Archivés" onPress={()=>toggleArchived(true)}/></View>
   {selected.length?selected.map(i=><Tile key={i.id} title={i.name} detail={n.format(stock.availableMilli(data,i.id)/1000)+' '+i.unit+' en stock · '+priceLabel(i)} onPress={()=>goTo('inventory-item',{itemId:i.id})}/>):<Text style={ui.muted}>{search?'Aucun résultat.':archived?'Aucun article archivé.':'Aucun article enregistré dans cette ferme.'}</Text>}
  </>;
 }
 if(name==='inventory-add'){
  if(!canWrite)return <Intro title="Ajout non autorisé"/>;
  return <><Intro title={'Ajouter un '+noun} kicker={caption}/>
   {kind==='vet'?<VetProductFields value={vetForm} onChange={setVetForm}/>:<>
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
  const changeStatus=()=>save(s=>stock.setArchived(s,orgId,farmId,kind,current.id,!current.archived));
  return <><Intro title={current.name} kicker={caption} caption={current.archived?'Article archivé · historique conservé':undefined}/>
   <Tile tint title={n.format(stock.availableMilli(data,current.id)/1000)+' '+current.unit+' en stock'} detail={[packageLabel(current.packaging),priceLabel(current)].filter(Boolean).join(' · ')}/>
   {canWrite&&!current.archived&&<><View style={ui.row}><Action compact label="Entrée de stock" onPress={()=>goTo('inventory-move',{subject:'in'})}/><Action compact mode="outline" label="Sortie de stock" onPress={()=>goTo('inventory-move',{subject:'out'})}/></View>
    {kind==='vet'&&<Action mode="outline" label="Modifier le produit" onPress={()=>goTo('inventory-edit')}/>}
    <Action mode="outline" label="Mettre à jour le prix" onPress={()=>goTo('inventory-price')}/></>}
   <Section>Historique des mouvements</Section>
   {movements.length?movements.map(m=><View key={m.id} style={ui.box}>
    <Text style={ui.tileTitle}>{m.deltaMilli>0?'+':'−'}{n.format(Math.abs(m.deltaMilli)/1000)} {current.unit}</Text>
    <Text style={ui.muted}>{m.date+' · '+(m.reverses?'Correction : ':'')+m.reason}</Text>
    {m.purchase&&<Text style={ui.muted}>{m.purchase.count+' × '+packageLabel(m.purchase.packaging)+(m.purchase.amount==null?'':' · '+money(m.purchase.amount)+' par contenant')}</Text>}
    {canWrite&&!current.archived&&!m.reverses&&!m.source&&!movements.some(x=>x.reverses===m.id)&&<View style={{alignSelf:'flex-start'}}><Action compact label="Rectifier" mode="quiet" onPress={()=>goTo('inventory-reverse',{subject:m.id})}/></View>}
   </View>):<Text style={ui.muted}>Aucun mouvement enregistré.</Text>}
   <Section>Historique des prix</Section>
   {prices.length?prices.map(p=><Tile key={p.id} title={money(p.amount)} detail={[p.packaging?'Par '+packageLabel(p.packaging)+' · '+priceLabel({unit:p.packaging.measure},p):p.unit?'Par '+p.unit:null,'À partir du '+p.effectiveDate].filter(Boolean).join(' · ')}/>):<Text style={ui.muted}>Aucun prix enregistré.</Text>}
   {err}{canWrite&&<Action mode={current.archived?'outline':'danger'} disabled={busy} label={current.archived?'Réactiver':'Archiver'} onPress={()=>current.archived?changeStatus():Alert.alert('Archiver cet article ?','Son historique restera disponible.',[{text:'Annuler',style:'cancel'},{text:'Archiver',onPress:changeStatus}])}/>}
  </>;
 }
 if(!canWrite||current.archived)return <Intro title="Modification non autorisée"/>;
 if(name==='inventory-edit'&&kind==='vet')return <><Intro title="Modifier le produit" kicker={caption}
  caption="Une nouvelle contenance peut changer le prix par g ou ml dès aujourd’hui. Le stock et les rapports enregistrés ne sont pas modifiés."/>
  <VetProductFields value={vetForm} onChange={setVetForm} editing legacy={legacy} toggleLegacy={current.packaging?undefined:()=>setLegacy(!legacy)}/>
  {err}<Action label="Enregistrer le produit" disabled={busy} onPress={()=>save(s=>stock.editVetProduct(s,orgId,farmId,current.id,
   {...vetForm,keepLegacy:legacy,id:actionId.current,effectiveDate:today}),back)}/>
 </>;
 if(name==='inventory-price')return <><Intro title="Mettre à jour le prix" kicker={caption} caption={current.name+' · Prix de référence de la ferme.'}/>
  <Field label={'Prix en FCFA par '+(packageLabel(current.packaging)||measureName(current.unit))} value={amount} onChangeText={setAmount} keyboardType="number-pad"/>
  <Field label="Date d’effet (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
  <Text style={ui.muted}>Cette action ne réécrit pas les rapports déjà enregistrés.</Text>
  {err}<Action label="Enregistrer le prix" disabled={busy} onPress={()=>save(s=>stock.setPrice(s,orgId,farmId,kind,current.id,{id:actionId.current,effectiveDate:date,amount}),back)}/>
 </>;
 if(name==='inventory-move'||name==='inventory-reverse'){
  const reversed=name==='inventory-reverse';
  if(!reversed&&!['in','out'].includes(subject))return <Intro title="Mouvement indisponible"/>;
  const target=reversed?data.movements.find(x=>x.id===subject&&x.itemId===current.id):null;
  if(reversed&&(!target||target.source))return <Intro title="Mouvement indisponible"/>;
  return <><Intro title={reversed?'Rectifier un mouvement':subject==='in'?'Entrée de stock':'Sortie de stock'} kicker={caption} caption={current.name}/>
   {reversed?<Tile title={'Mouvement du '+target.date} detail={n.format(target.deltaMilli/1000)+' '+current.unit+' · Le mouvement original est conservé.'}/>:<Field label={'Quantité en '+current.unit} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad"/>}
   <Field label="Date (AAAA-MM-JJ)" value={date} onChangeText={setDate} maxLength={10}/>
   <Field label="Motif" value={reason} onChangeText={setReason} maxLength={140}/>
   {err}<Action label={reversed?'Enregistrer la correction':'Enregistrer le mouvement'} disabled={busy} onPress={()=>save(s=>reversed?stock.reverseMovement(s,orgId,farmId,kind,target.id,{id:actionId.current,date,reason}):stock.recordMovement(s,orgId,farmId,kind,current.id,{id:actionId.current,date,reason,quantity,direction:subject}),back)}/>
  </>;
 }
 return <Intro title="Stock indisponible"/>;
}
