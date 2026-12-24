import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState,View,TextInput,Platform} from 'react-native';
import {Text} from '../layout/AppText';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import NativeControl from './NativeControl';
import NativeAiKeys from './NativeAiKeys';
import NativeSparkDashboard from './NativeSparkDashboard';
import NativeSparkReview from './NativeSparkReview';
const reviewModel=require('./native-review.cjs');
import {Action,Field,Intro,Tile,ui} from '../access/chrome';
const {createNativeAdmin}=require('./admin-native.cjs');
const {newId}=require('./support.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const apiKey=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY;
const sparkAutoPem=process.env.EXPO_PUBLIC_FRAMMANAGER_SPARK_AUTO_PUBLIC_KEY?.replace(/\\n/g,'\n');
const pairReady=process.env.EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN_PAIR==='true';
const totpReady=process.env.EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN==='true';
export const nativeAdminReady=(totpReady||pairReady)&&!!projectId&&!!apiKey;

function Secret({label,value,onChangeText,keyboardType,maxLength}){return <View style={ui.field}><Text style={ui.fieldLabel}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} secureTextEntry autoCorrect={false} autoCapitalize="none" keyboardType={keyboardType} maxLength={maxLength} style={ui.input}/></View>;}
export default function NativeAdmin({onClose}){
 const api=useRef(null),localAi=useRef(null);
 const persistentStore=pairReady&&['android','ios'].includes(Platform.OS)&&typeof SecureStore.getItemAsync==='function'?{
  read:()=>SecureStore.getItemAsync('frammanager.admin.pair.'+projectId),
  write:value=>SecureStore.setItemAsync('frammanager.admin.pair.'+projectId,value),
  clear:()=>SecureStore.deleteItemAsync('frammanager.admin.pair.'+projectId)
 }:undefined;
 if(!api.current&&nativeAdminReady)api.current=createNativeAdmin({projectId,apiKey,sessionStore:persistentStore,aiOrigin:process.env.EXPO_PUBLIC_FRAM_ADMIN_LEGACY_API==='true'?process.env.EXPO_PUBLIC_FRAMMANAGER_ADMIN_API_ORIGIN:undefined,relayPublicKey:process.env.EXPO_PUBLIC_FRAM_ADMIN_RELAY_PUBLIC_KEY?.replace(/\\n/g,'\n')});
 if(!localAi.current&&persistentStore&&api.current)localAi.current=require('./spark-local-ai.cjs').createLocalAdminAi({
  authorize:()=>api.current.assertSpark(),store:{read:k=>SecureStore.getItemAsync(k),write:(k,v)=>SecureStore.setItemAsync(k,v),clear:k=>SecureStore.deleteItemAsync(k)}
 });
 const [phase,P]=useState(persistentStore?'restoring':'login'),[email,E]=useState(''),[password,W]=useState(''),[factors,F]=useState([]),[factor,I]=useState(''),[code,C]=useState('');
 const [pairEmail,PE]=useState(''),[pairNeedsEmail,PN]=useState(false);
 const [rows,R]=useState([]),[id,T]=useState(''),[detail,D]=useState(null),[draft,V]=useState(''),[error,X]=useState(''),[busy,B]=useState(false);
 const [controlSection,CS]=useState(''),[controlData,CD]=useState(null),[controlPeriod,CP]=useState(null);
 const [aiOpen,AI]=useState(false),[sparkOpen,SO]=useState(false),[dashboardOpen,DO]=useState(false);
 const [caps,K]=useState({}),[reviewOpen,O]=useState(false),[review,RV]=useState(null),[hours,H]=useState('168');
 const locked=useRef(false),mounted=useRef(true),attempt=useRef(null),generation=useRef(0);
 const reset=(next='login')=>{AI(false);SO(false);DO(false);CS('');CD(null);CP(null);K({});O(false);RV(null);H('168');generation.current++;api.current?.close();P(next);R([]);T('');D(null);V('');W('');C('');F([]);I('');PE('');PN(false);attempt.current=null;};
 async function restore(){
  if(!persistentStore)return;
  reset('restoring');X('');const g=generation.current;
  try{
   const c=await api.current.restore();
   if(mounted.current&&g===generation.current){K(c??{});P(c?'inbox':'login');}
  }catch(e){if(mounted.current&&g===generation.current){P('restore-error');X(e.message);}}
 }
 useEffect(()=>{
  mounted.current=true;if(persistentStore)void restore();
  const s=AppState.addEventListener('change',st=>{
   if(st==='active'){if(persistentStore)void restore();}
   else reset(persistentStore?'restoring':'login');
  });
  return ()=>{mounted.current=false;api.current?.close();s.remove();};
 },[]);
 async function act(task,{quiet=false,deny=false}={}){
  if(!api.current||locked.current)return;
  const g=generation.current;locked.current=true;if(!quiet){B(true);X('');}
  try{await task(()=>mounted.current&&generation.current===g);}
  catch(e){if(mounted.current&&generation.current===g){if(deny){if(persistentStore){reset('restore-error');}else reset();}X(e.message||'Service indisponible.');}}
  finally{locked.current=false;if(mounted.current)B(false);}
 }
 function load(quiet=false){return act(async valid=>{
  if(controlSection){if(controlSection==='usage'&&!controlPeriod)return;const d=await api.current.controlState(controlSection,controlPeriod);if(valid())CD(d);return;}
  if(reviewOpen){const state=await api.current.reviewState();if(valid())RV(state);return;}
  const d=id?await api.current.thread(id):await api.current.list();
  if(valid()){if(id)D(d);else R(d);}
 },{quiet,deny:true});}
 useEffect(()=>{
  if(phase!=='inbox'||aiOpen||sparkOpen||dashboardOpen)return;
  load();const timer=setInterval(()=>load(true),30000);
  return ()=>clearInterval(timer);
 },[phase,id,reviewOpen,controlSection,controlPeriod,aiOpen,sparkOpen,dashboardOpen]);
 useEffect(()=>{if(phase!=='inbox'||caps.persistent)return;const timer=setTimeout(()=>{reset();X('Session expirée. Reconnectez-vous.');},240000);return ()=>clearTimeout(timer);},[phase,caps.persistent]);
 if(!nativeAdminReady)return <Intro title="Administration indisponible"/>;
 return <View style={ui.box}>
 <Intro title="Super-administration" caption="Accès privé · vérification initiale des deux comptes, puis connexion conservée sur cet appareil."/>
 <Action mode="outline" label="Quitter l’administration" onPress={()=>{reset();onClose?.();}}/>
 {phase==='restoring'&&<Text>Vérification de la session enregistrée…</Text>}
 {phase==='restore-error'&&<><Action label="Réessayer la connexion" onPress={()=>restore()}/><Action mode="outline" label="Se déconnecter de l’administration" onPress={()=>act(async valid=>{await api.current.signOut();if(valid())reset();})}/></>}
 {phase==='login'&&<>
 <Field label="E-mail administrateur" value={email} onChangeText={E} autoCapitalize="none"/>
 <Secret label="Mot de passe" value={password} onChangeText={W}/>
 {totpReady&&<Action label="Continuer" disabled={busy} onPress={()=>act(async valid=>{try{const f=await api.current.begin(email,password);if(valid()){F(f);I(f[0].id);P('factor');}}finally{if(valid())W('');}})}/>}
 {pairReady&&<Action label="Continuer avec deux comptes" disabled={busy} onPress={()=>act(async valid=>{try{const p=await api.current.beginPair(email,password);if(valid()){PE(p.email??'');PN(p.pinned===true);P('pair');}}finally{if(valid())W('');}})}/>}
 {pairReady&&<Action mode="outline" label="Configurer le deuxième compte" onPress={()=>{reset();E('');P('pair-setup');}}/>}
 {pairReady&&<Text style={ui.muted}>Le deuxième compte doit être une adresse distincte, préalablement autorisée et confirmée. Cette option ne modifie pas votre compte de sauvegarde.</Text>}
 </>}
 {phase==='pair-setup'&&<>
 <Text style={ui.tileTitle}>Compte de confirmation séparé</Text>
 <Text style={ui.muted}>Utilisez une autre adresse personnelle que vous contrôlez exclusivement, avec un mot de passe différent. La création ne donne aucun droit administrateur.</Text>
 <Field label="Adresse du deuxième compte" value={email} onChangeText={E} autoCapitalize="none"/>
 <Secret label="Mot de passe du deuxième compte" value={password} onChangeText={W}/>
 <Action label="Créer et envoyer le mail" disabled={busy||password.length<8} onPress={()=>act(async valid=>{try{const v=await api.current.setupConfirmationAccount(email,password,'create');if(valid())X(v.verified?'Compte confirmé. Demandez son habilitation.':'Compte créé. Vérifiez votre boîte mail, y compris les spams.');}finally{if(valid())W('');}})}/>
 <Action mode="outline" label="Vérifier un compte existant" disabled={busy||password.length<8} onPress={()=>act(async valid=>{try{const v=await api.current.setupConfirmationAccount(email,password,'verify');if(valid())X(v.verified?'Adresse confirmée. Demandez son habilitation.':'E-mail envoyé. Vérifiez également les indésirables.');}finally{if(valid())W('');}})}/>
 <Action mode="outline" label="Retour à la connexion privée" onPress={()=>{reset();E('');}}/>
 </>}
 {phase==='pair'&&<>
 <Text style={ui.tileTitle}>Étape 2 sur 2 : confirmer le deuxième compte</Text>
 <Text style={ui.note}>Premier compte confirmé. Saisissez le second compte autorisé, sans quitter cet écran.</Text>
 {pairNeedsEmail?<Field label="E-mail du deuxième compte" value={pairEmail} onChangeText={PE} autoCapitalize="none"/>:<Text>{pairEmail}</Text>}
 <Secret label="Mot de passe du deuxième compte" value={password} onChangeText={W}/>
 <Action label="Confirmer l’accès privé" disabled={busy||!password||!pairEmail} onPress={()=>act(async valid=>{try{const c=await api.current.finishPair(password,pairEmail);if(valid()){K(c);P('inbox');}}finally{if(valid())W('');}})}/>
 {!pairNeedsEmail&&<Action mode="outline" label="Vérifier l’adresse du deuxième compte" disabled={busy||!password} onPress={()=>act(async valid=>{try{const r=await api.current.verifyPairEmail(password);if(valid()){if(r==='sent'){reset();X('E-mail envoyé. Vérifiez également les indésirables, puis recommencez les deux connexions.');}else X('Adresse déjà confirmée. Vous pouvez continuer.');}}finally{if(valid())W('');}})}/>}
 <Action mode="outline" label="Recommencer la connexion" onPress={()=>reset()}/>
 </>}
 {phase==='factor'&&<>
 {factors.map(f=><Tile key={f.id} title={f.label} detail={f.id===factor?'Sélectionné':''} onPress={()=>I(f.id)}/>)}
 <Secret label="Code de l’authentificateur" value={code} onChangeText={C} keyboardType="number-pad" maxLength={6}/>
 <Action label="Vérifier" disabled={busy} onPress={()=>act(async valid=>{try{const c=await api.current.finish(factor,code);if(valid()){K(c);P('inbox');}}finally{if(valid())C('');}})}/>
 </>}
 {phase==='inbox'&&<>
 {caps.persistent&&<Action mode="outline" label="Se déconnecter de l’administration" disabled={busy} onPress={()=>act(async valid=>{await api.current.signOut();if(valid())reset();})}/>}
 {caps.paired&&<Text style={ui.muted}>{caps.persistent?'Connexion conservée sur cet appareil. ':'Session temporaire. '}Lecture et réponse aux signalements.</Text>}
 {!aiOpen&&!sparkOpen&&!dashboardOpen&&<Action mode="outline" label="Actualiser" disabled={busy} onPress={()=>load()}/>}
 {caps.diagnostics&&<Action mode="outline" label={dashboardOpen?'Revenir aux signalements':'Tableau de bord'} disabled={busy} onPress={()=>{if(!locked.current){DO(!dashboardOpen);SO(false);AI(false);}}}/>}
 {caps.diagnostics&&<Action mode="outline" label={sparkOpen?'Revenir aux signalements':'Journaux et revue technique'} disabled={busy} onPress={()=>{if(!locked.current){SO(!sparkOpen);DO(false);AI(false);CS('');CD(null);CP(null);O(false);RV(null);}}}/>}
 {(caps.ai||caps.persistent&&localAi.current)&&<Action mode="outline" label={aiOpen?'Revenir aux signalements':'Clés IA'} disabled={busy} onPress={()=>{if(!locked.current){AI(!aiOpen);SO(false);DO(false);CS('');CD(null);CP(null);O(false);RV(null);}}}/>}
 {Object.entries({directory:'Profils et entreprises',usage:'Rythme d’utilisation',bands:'Bandes'}).filter(([k])=>caps[k]).map(([k,label])=><Action key={k} mode="outline" label={controlSection===k?'Revenir aux signalements':label} disabled={busy} onPress={()=>{if(!locked.current){AI(false);CS(controlSection===k?'':k);CD(null);CP(null);O(false);RV(null);}}}/>)}
 {caps.reviews&&<Action mode="outline" label={reviewOpen?'Revenir aux signalements':'Paramètres et revue des incidents'} onPress={()=>{if(!locked.current){AI(false);O(!reviewOpen);CS('');CD(null);CP(null);RV(null);H('168');}}}/>}
 {dashboardOpen?<NativeSparkDashboard api={api.current}/>:sparkOpen?<NativeSparkReview api={api.current} localAi={localAi.current} autoPem={sparkAutoPem} random={n=>Crypto.getRandomBytesAsync(n)} projectId={projectId}/>:aiOpen?<NativeAiKeys api={caps.persistent?localAi.current:api.current} local={caps.persistent} relay={caps.aiRelay} canWrite={caps.persistent||caps.aiWrite} onLock={()=>{reset();X('Accès aux clés IA expiré ou retiré.');}}/>:controlSection?<NativeControl key={controlSection} section={controlSection} data={controlData} busy={busy} onLoad={p=>{CD(null);CP(p);}}/>:reviewOpen?<>{review&&<>
 <Text style={ui.tileTitle}>Fréquence : {review.intervalHours} heures{!review.configured?' (par défaut, non configurée)':''}</Text>
 {review.pending!=null&&<Text>Demande en attente du service de revue : {review.pending} h.</Text>}
 {caps.reviewWrite&&<><Field label="Nouvelle fréquence (1 à 168 heures)" value={hours} onChangeText={H} keyboardType="number-pad" maxLength={3}/>
 <Action label="Demander cette fréquence" disabled={busy||!/^\d{1,3}$/.test(hours)||Number(hours)<1||Number(hours)>168} onPress={()=>act(async valid=>{await api.current.changeInterval(Number(hours));const v=await api.current.reviewState();if(valid())RV(v);},{deny:true})}/></>}
 {review.latest?<><Text style={ui.tileTitle}>{review.latest.status}</Text><Text>{review.latest.coveredHours}/{review.latest.expectedHours} h certifiées · {review.latest.total} signaux</Text>
 {review.latest.analysis&&<><Text style={ui.tileTitle}>{review.latest.analysis.status}</Text>{review.latest.analysis.incidents.map((i,index)=><Tile key={index} title={i.event+' · '+i.count} detail={i.hypothesis??'Aucune hypothèse proposée'}/>)}</>}
 <Action mode="outline" label="Exporter le rapport PDF" disabled={busy} onPress={()=>act(async valid=>{
  if(!await Sharing.isAvailableAsync())throw Error('Partage indisponible.');
  // Recheck live grant before exporting. PDF only contains grouped diagnostics.
  const v=await api.current.reviewState();if(!v.latest||!valid())return;
  const file=await Print.printToFileAsync({html:reviewModel.html(v.latest)});
  if(valid())await Sharing.shareAsync(file.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Rapport de revue'});
 },{deny:true})}/></>:<Text>Aucun rapport certifié disponible.</Text>}
 <Text style={ui.muted}>Une demande de fréquence est appliquée par l’exécuteur de confiance. L’analyse IA s’exécute sur le service distant seulement si celui-ci est activé.</Text>
 </>}</>:id?<><Action mode="outline" label="Tous les signalements" disabled={busy} onPress={()=>{if(!locked.current){T('');D(null);V('');attempt.current=null;}}}/>
 {detail&&<><Text style={ui.tileTitle}>{detail.subject}</Text>
 {detail.messages.map(m=><View key={m.id} style={ui.box}><Text style={ui.muted}>{m.author==='support'?'Support':'Utilisateur'}</Text><Text>{m.text}</Text></View>)}
 {detail.status==='open'&&<>
 <Field label="Votre réponse privée" value={draft} onChangeText={v=>{if(!locked.current){V(v);attempt.current=null;}}} multiline maxLength={2000}/>
 <Action label="Envoyer" disabled={busy} onPress={()=>act(async valid=>{
  if(!attempt.current)attempt.current=newId();
  await api.current.reply(id,attempt.current,draft);
  const d=await api.current.thread(id);
  if(valid()){D(d);V('');attempt.current=null;}
 },{deny:true})}/>
 <Action mode="outline" label="Marquer comme résolu" disabled={busy} onPress={()=>Alert.alert('Clore le signalement ?','La conversation restera disponible en lecture seule.',[{text:'Annuler',style:'cancel'},{text:'Clore',onPress:()=>act(async valid=>{await api.current.resolve(id);const d=await api.current.thread(id);if(valid())D(d);},{deny:true})}])}/>
 </>}</>}
 </>:<>{rows.map(r=><Tile key={r.id} title={r.subject} detail={r.status==='open'?'À traiter':'Résolu'} onPress={()=>{if(!locked.current){T(r.id);D(null);}}}/>)}
 {!rows.length&&<Text>Aucun signalement affiché.</Text>}</>}
 {!aiOpen&&!sparkOpen&&!dashboardOpen&&<Text style={ui.muted}>Actualisation silencieuse toutes les 30 secondes sur cet écran. Ce n’est pas une notification push.</Text>}
 </>}
 {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
 </View>;
}
