import React,{useEffect,useRef,useState} from 'react';
import {Alert,TextInput,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Section,Tile,ui} from '../access/chrome';
const {PROVIDERS}=require('./native-ai.cjs');
const names={gemini:'Gemini',grok:'Grok',cerebras:'Cerebras'};
export default function NativeAiKeys({api,canWrite,onLock}){
 const [selected,Q]=useState(''),[filter,F]=useState('');
 const [rows,R]=useState([]),[catalog,C]=useState({}),[provider,P]=useState('gemini'),[label,L]=useState(''),[secret,S]=useState(''),[adding,A]=useState(false),[busy,B]=useState(false),[error,E]=useState('');
 const active=useRef(true),pending=useRef(false);
 useEffect(()=>{active.current=true;run(()=>api.aiList().then(x=>{if(active.current)R(x);}));return ()=>{active.current=false;};},[]);
 async function run(work){
  if(pending.current)return;pending.current=true;B(true);E('');
  try{await work();}catch(e){if(active.current){if(e?.code==='auth'){R([]);C({});S('');L('');A(false);Q('');F('');onLock?.();}else E(e?.message||'Gestion IA indisponible.');}}
  finally{pending.current=false;if(active.current)B(false);}
 }
 async function refresh(){const data=await api.aiList();if(active.current)R(data);}
 function add(){
  if(pending.current||!canWrite)return;
  const value=secret;S('');A(false);L('');
  run(async()=>{await api.aiAdd(provider,label.trim(),value);await refresh();});
 }
 function remove(row){
  Alert.alert('Supprimer cette clé ?',row.label+' ne pourra plus être utilisée par les services IA.',[{text:'Annuler',style:'cancel'},{text:'Supprimer',style:'destructive',onPress:()=>run(async()=>{await api.aiRemove(row.id);await refresh();})}]);
 }
 return <>
  <Section>Clés IA</Section>
  <Text style={ui.muted}>Les clés sont stockées dans le coffre du serveur. Elles ne sont jamais affichées à nouveau. Tester une clé récupère le catalogue du fournisseur, sans lancer d’analyse.</Text>
  <Action mode="outline" label="Actualiser les clés" disabled={busy} onPress={()=>run(refresh)}/>
  {canWrite&&!adding&&<Action label="＋ Ajouter une clé" disabled={busy} onPress={()=>A(true)}/>}
  {adding&&canWrite&&<View style={ui.box}>
   <Section>Fournisseur</Section>
   <View style={ui.row}>{PROVIDERS.map(x=><Action key={x} label={names[x]} mode={provider===x?'primary':'outline'} compact disabled={busy} onPress={()=>P(x)}/>)}</View>
   <Field label="Libellé de la clé" value={label} onChangeText={L} maxLength={64}/>
   <View style={ui.field}><Text style={ui.fieldLabel}>Clé API</Text><TextInput accessibilityLabel="Clé API" value={secret} onChangeText={S} secureTextEntry autoCorrect={false} autoCapitalize="none" maxLength={1024} style={ui.input}/></View>
   <Action label="Enregistrer la clé" disabled={busy||label.trim().length<2||secret.length<12} onPress={add}/>
   <Action mode="quiet" label="Annuler" onPress={()=>{S('');L('');A(false);}}/>
  </View>}
  {rows.map(row=><View style={ui.box} key={row.id}>
   <Tile title={row.label} detail={names[row.provider]+' · '+(row.active?'Active':'Inactive')+(row.model?' · '+row.model:'')} onPress={busy?undefined:()=>{Q(selected===row.id?'':row.id);F('');}}/>
   {selected===row.id&&<>
   <Text>{row.model?'Modèle : '+row.model:'Modèle à sélectionner'}</Text>
   {!!row.purposes?.length&&<Text style={ui.muted}>Utilisation : {row.purposes.map(x=>x==='incidents'?'Revue des incidents':'Assistant avicole').join(' · ')}{!row.active?' (clé inactive)':''}</Text>}
   <Text style={ui.muted}>{row.lastTestStatus==='ok'?'Catalogue vérifié':row.lastTestStatus==='failed'?'Vérification échouée':'Non testée'}</Text>
   {canWrite&&<>
    <Action compact mode="outline" label="Tester la clé" disabled={busy} onPress={()=>run(async()=>{const m=await api.aiTest(row.id);if(active.current)C(old=>({...old,[row.id]:m}));await refresh();})}/>
    {catalog[row.id]?.length>0&&<View style={ui.box}><Section>Modèles disponibles</Section><Field label="Rechercher un modèle" value={filter} onChangeText={F}/>{catalog[row.id].filter(model=>model.toLowerCase().includes(filter.toLowerCase())).slice(0,25).map(model=><Tile key={model} title={model} detail={model===row.model?'Sélectionné':'Choisir ce modèle'} onPress={busy?undefined:()=>run(async()=>{await api.aiModel(row.id,model);C(old=>({...old,[row.id]:null}));await refresh();})}/>)}{catalog[row.id].filter(model=>model.toLowerCase().includes(filter.toLowerCase())).length>25&&<Text style={ui.muted}>Recherchez un nom pour afficher les autres modèles.</Text>}</View>}
    <Action compact mode="outline" label={row.active?'Désactiver':'Activer'} disabled={busy||(!row.active&&(!row.model||row.lastTestStatus!=='ok'))} onPress={()=>run(async()=>{await api.aiActivate(row.id,!row.active);await refresh();})}/>
    {row.active&&['incidents','avicole'].map(purpose=><Action key={purpose} compact mode="outline" label={purpose==='incidents'?'Utiliser pour les incidents':'Utiliser pour l’assistant avicole'} disabled={busy||row.purposes?.includes(purpose)} onPress={()=>run(async()=>{await api.aiPurpose(row.id,purpose);await refresh();})}/>)}
    <Action compact mode="danger" label="Supprimer la clé" disabled={busy} onPress={()=>remove(row)}/>
   </> }
  </>}
  </View>)}
  {!rows.length&&!busy&&<Text style={ui.muted}>Aucune clé enregistrée, ou service non disponible.</Text>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </>;
}
