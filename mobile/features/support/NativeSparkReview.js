import React,{useEffect,useRef,useState} from 'react';
import {Alert,View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Tile,ui} from '../access/chrome';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
const {html}=require('./spark-review.cjs');
export default function NativeSparkReview({api,localAi}){
 const [hours,H]=useState('168'),[report,R]=useState(null),[error,E]=useState(''),[busy,B]=useState(false),[saved,S]=useState(false),[expanded,D]=useState(false);
 const [question,Q]=useState(''),[answer,A]=useState(''),[scheduled,SR]=useState(null);
 const scheduledEnabled=process.env.EXPO_PUBLIC_FRAMMANAGER_SPARK_RELAY==='true';
 const active=useRef(true),pending=useRef(false);
 async function run(fn){if(pending.current)return;pending.current=true;B(true);E('');try{await fn();}catch(e){if(active.current)E(e.message||'Vérification non confirmée.');}finally{pending.current=false;if(active.current)B(false);}}
 useEffect(()=>{active.current=true;run(async()=>{const n=await api.sparkSettings();if(active.current)H(String(n));if(scheduledEnabled){const r=await api.sparkScheduledReview();if(active.current&&r){SR(r);R(r);}}});return()=>{active.current=false;};},[]);
 const valid=/^\d{1,3}$/.test(hours)&&Number(hours)>=1&&Number(hours)<=168;
 return <View style={ui.box}>
 <Text style={ui.tileTitle}>Journaux de synchronisation</Text>
 <Text style={ui.muted}>Les appareils qui ont accepté de transmettre les diagnostics envoient des codes techniques, pas leurs données d’élevage.</Text>
 <Field label="Période de revue (heures, 1 à 168)" value={hours} onChangeText={v=>{H(v);S(false);}} keyboardType="number-pad" maxLength={3}/>
 <Action mode="outline" label="Enregistrer la fréquence" disabled={busy||!valid} onPress={()=>run(async()=>{const n=await api.sparkInterval(Number(hours));if(active.current){H(String(n));S(true);}})}/>
 {saved&&<Text style={ui.note}>Fréquence enregistrée dans Firebase.</Text>}
 {scheduledEnabled?<><Action mode="outline" label="Consulter le dernier bilan planifié" disabled={busy} onPress={()=>run(async()=>{const r=await api.sparkScheduledReview();if(active.current){SR(r);if(r){R(r);A('');D(false);}}})}/>{scheduled?<Text style={ui.note}>Bilan distant : {new Date(scheduled.end).toLocaleString('fr-FR')}. {scheduled.events} signaux reçus.</Text>:<Text style={ui.muted}>Aucun bilan distant confirmé pour l’instant.</Text>}</>:<Text style={ui.muted}>La revue manuelle fonctionne ici. L’exécution planifiée lorsque le téléphone est fermé n’est pas encore raccordée.</Text>}
 <Action label="Lancer la vérification" disabled={busy||!valid} onPress={()=>run(async()=>{const r=await api.sparkReview(Number(hours));if(active.current){R(r);D(false);A('');}})}/>
 {report&&<>
 <Text style={ui.tileTitle}>{report.status}</Text>
 <Text>{report.scanned}/{report.enabled} comptes consentants examinés · {report.events} signaux reçus</Text>
 <Text style={ui.muted}>{report.complete?'Flux sélectionnés examinés.':'Lecture partielle : seuil de sécurité atteint.'} L’absence de signal reçu ne garantit pas l’absence de panne.</Text>
 {report.groups.map(g=><Tile key={g.code} title={g.label} detail={String(g.count)}/>)}
 {report.owners&&<Action mode="outline" label={expanded?'Masquer les comptes':'Voir les comptes examinés'} onPress={()=>D(!expanded)}/>}
 {expanded&&(report.owners??[]).map((r,i)=><Tile key={i} title={r.label} detail={r.count+' signal(s)'}/>)}
 {localAi&&report.events>0&&<>
 <Text style={ui.tileTitle}>Assistant IA privé</Text>
 <Text style={ui.muted}>Seuls les totaux de codes techniques seront envoyés à votre fournisseur. Aucun identifiant utilisateur ni donnée d’élevage. N’en ajoutez pas dans votre question.</Text>
 <Field label="Votre question pour l’analyse" value={question} onChangeText={Q} multiline maxLength={1000}/>
 <Action label="Demander une analyse" disabled={busy||!question.trim()} onPress={()=>Alert.alert('Utiliser votre clé IA ?','Vérifiez que la clé et le modèle choisis disposent d’un quota gratuit. Seuls les comptes de signaux et votre question seront envoyés.',[{text:'Annuler',style:'cancel'},{text:'Analyser',onPress:()=>run(async()=>{const r=await localAi.ask(report,question);if(active.current)A(r);})}])}/>
 {!!answer&&<View style={ui.box}><Text style={ui.tileTitle}>Hypothèses de l’IA</Text><Text>{answer}</Text></View>}
 </>}
 <Action mode="outline" label="Exporter le rapport PDF"  disabled={busy} onPress={()=>run(async()=>{
  await api.assertSpark();if(!await Sharing.isAvailableAsync())throw Error('Partage PDF indisponible.');
  const f=await Print.printToFileAsync({html:html(report,answer)});if(active.current)await Sharing.shareAsync(f.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Revue technique FramManager'});
 })}/>
 </>}
 {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
 </View>;
}
