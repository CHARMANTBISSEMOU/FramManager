import React,{useEffect,useRef,useState} from 'react';
import {Alert,TextInput,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Section,Tile,ui} from '../access/chrome';
const {PROVIDERS}=require('./native-ai.cjs');
const names={gemini:'Gemini',grok:'Grok',cerebras:'Cerebras'};
export default function NativeAiKeys({api,canWrite,onLock,relay=false,local=false}){
 const [selected,Q]=useState(''),[filter,F]=useState(''),[receipts,H]=useState([]),[notice,N]=useState('');
 const [rows,R]=useState([]),[catalog,C]=useState({}),[provider,P]=useState('gemini'),[label,L]=useState(''),[secret,S]=useState(''),[adding,A]=useState(false),[busy,B]=useState(false),[error,E]=useState('');
 const active=useRef(true),pending=useRef(false);
 useEffect(()=>{active.current=true;run(refresh);return ()=>{active.current=false;};},[]);
 async function run(work){
  if(pending.current)return;pending.current=true;B(true);E('');
  try{await work();}catch(e){if(active.current){if(e?.code==='auth'){R([]);C({});S('');L('');A(false);Q('');F('');onLock?.();}else E(e?.message||'Gestion IA indisponible.');}}
  finally{pending.current=false;if(active.current)B(false);}
 }
 async function refresh(){const data=await api.aiList(),history=relay?await api.aiReceipts():[];if(active.current){R(data);H(history);if(relay){const next={};for(const h of history){if(h.status==='termine'&&h.keyId&&h.models.length&&!next[h.keyId])next[h.keyId]=h.models;}C(next);}}}
 function add(){
  if(pending.current||!canWrite)return;
  const value=secret;S('');A(false);L('');
  run(async()=>{await api.aiAdd(provider,label.trim(),value);if(relay)N('Demande chiffrée envoyée. Le traitement reste en attente.');await refresh();});
 }
 function remove(row){
  Alert.alert('Supprimer cette clé ?',row.label+' ne pourra plus être utilisée par les services IA.',[{text:'Annuler',style:'cancel'},{text:'Supprimer',style:'destructive',onPress:()=>run(async()=>{await api.aiRemove(row.id);if(relay)N('Suppression demandée ; en attente de confirmation.');await refresh();})}]);
 }
 return <>
  <Section>Clés IA</Section>
  <Text style={ui.muted}>{local?'Clés saisies par vous, conservées dans le coffre sécurisé de cet appareil. Aucune publication dans Firebase. Utilisez uniquement des clés dont vous avez vérifié le quota gratuit.':relay?'Mode sans serveur web : les demandes sont chiffrées avant leur dépôt. Actualisez pour connaître leur résultat après passage de l’exécuteur. Aucun envoi ne signifie un traitement terminé.':'Les clés sont stockées dans le coffre du serveur. Elles ne sont jamais affichées à nouveau.'} Tester une clé récupère le catalogue du fournisseur, sans lancer d’analyse.</Text>
  {!!notice&&<Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>}
  {relay&&!!receipts.length&&<View style={ui.box}><Text style={ui.tileTitle}>Dernières demandes</Text>{receipts.map(h=><Text key={h.id} style={ui.muted}>{({pending:'En attente de traitement',termine:'Terminée',echec:'Non confirmée',refuse:'Refusée','en-cours':'Traitement non confirmé'})[h.status]} · {h.id.slice(0,8)}</Text>)}</View>}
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
    <Action compact mode="outline" label="Tester la clé" disabled={busy} onPress={()=>run(async()=>{const m=await api.aiTest(row.id);if(active.current){if(relay)N('Test demandé ; attendez le catalogue.');else C(old=>({...old,[row.id]:m}));}await refresh();})}/>
    {catalog[row.id]?.length>0&&<View style={ui.box}><Section>Modèles disponibles</Section><Field label="Rechercher un modèle" value={filter} onChangeText={F}/>{catalog[row.id].filter(model=>model.toLowerCase().includes(filter.toLowerCase())).slice(0,25).map(model=><Tile key={model} title={model} detail={model===row.model?'Sélectionné':'Choisir ce modèle'} onPress={busy?undefined:()=>run(async()=>{await api.aiModel(row.id,model);if(relay)N('Sélection demandée ; en attente de confirmation.');C(old=>({...old,[row.id]:null}));await refresh();})}/>)}{catalog[row.id].filter(model=>model.toLowerCase().includes(filter.toLowerCase())).length>25&&<Text style={ui.muted}>Recherchez un nom pour afficher les autres modèles.</Text>}</View>}
    <Action compact mode="outline" label={row.active?'Désactiver':'Activer'} disabled={busy||(!row.active&&(!row.model||row.lastTestStatus!=='ok'))} onPress={()=>run(async()=>{await api.aiActivate(row.id,!row.active);if(relay)N('Changement demandé ; en attente de confirmation.');await refresh();})}/>
    {row.active&&(local?['incidents']:['incidents','avicole']).map(purpose=><Action key={purpose} compact mode="outline" label={purpose==='incidents'?'Utiliser pour les incidents':'Utiliser pour l’assistant avicole'} disabled={busy||row.purposes?.includes(purpose)} onPress={()=>run(async()=>{await api.aiPurpose(row.id,purpose);if(relay)N('Affectation demandée ; en attente de confirmation.');await refresh();})}/>)}
    <Action compact mode="danger" label="Supprimer la clé" disabled={busy} onPress={()=>remove(row)}/>
   </> }
  </>}
  </View>)}
  {!rows.length&&!busy&&<Text style={ui.muted}>Aucune clé enregistrée, ou service non disponible.</Text>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </>;
}
