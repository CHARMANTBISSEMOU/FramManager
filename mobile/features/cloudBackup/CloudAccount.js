import React,{useEffect,useRef,useState} from 'react';
import {Alert,View} from 'react-native';
import {Text,TextInput} from '../layout/AppText';
import {Action,Intro,ui} from '../access/chrome';
import CloudBackupPanel from './CloudBackupPanel';
import {cloudServices as services} from './services';
import {signOutWithNotifications} from '../notifications/runtime';
export const cloudAccountReady=!!services;
export default function CloudAccount({state,commit,go}){
 const [email,setEmail]=useState(''),[pass,setPass]=useState('');
 const [mode,setMode]=useState('login'),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState(''),[error,setError]=useState('');
 const [user,setUser]=useState(()=>services?.auth.getCurrentUser());
 const [recovery,setRecovery]=useState(()=>services?.auth.sessionRecoveryState?.());
 const [challenge,setChallenge]=useState(()=>services?.auth.mfaChallenge?.()),[factor,setFactor]=useState(null),[otp,setOtp]=useState('');
 useEffect(()=>{
  const auth=services?.auth;
  if(!auth)return;
  const update=()=>{setUser(auth.getCurrentUser());setRecovery(auth.sessionRecoveryState?.());const next=auth.mfaChallenge?.();setChallenge(next);if(!next){setOtp('');setFactor(null);}};
  const unsubscribe=auth.subscribe(update);
  update();
  return ()=>{unsubscribe();auth.cancelMfa?.();};
 },[]);
 const lock=useRef(false),[,showCooldownEnd]=useState(0);
 const verification=services?.auth.verificationState();
 const availableAt=verification?.availableAt??0;
 const resendWaiting=!!verification?.pending||availableAt>Date.now();
 useEffect(()=>{
  if(!user||user.emailVerified||availableAt<=Date.now())return;
  const timer=setTimeout(()=>showCooldownEnd(n=>n+1),availableAt-Date.now()+20);
  return ()=>clearTimeout(timer);
 },[user?.uid,user?.emailVerified,availableAt]);
 const clean=()=>{setNotice('');setError('');setPass('');};
 async function run(fn){
  if(lock.current||!services)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){setError(e.message);}
  finally{lock.current=false;setBusy(false);}
 }
 if(!services)return <Intro title="Compte Firebase indisponible" caption="L’espace local continue de fonctionner sans Internet."/>;
 const {auth,backup,sync}=services,reset=mode==='reset',signup=mode==='signup';
 const recoveryPending=!user&&!challenge&&['pending','offline','storage-error'].includes(recovery);
 const submit=()=>run(async()=>{
  if(recoveryPending)return;
  if(reset){setNotice(await auth.requestPasswordReset(email));return;}
  const account=await (signup?auth.signUp(email,pass):auth.signIn(email,pass));
  setPass('');setUser(account);
  const pending=auth.mfaChallenge();setChallenge(pending);if(pending)setFactor(pending.factors.length===1?0:null);
  if(signup&&account&&!account.emailVerified){
   setNotice(await auth.sendVerification());
  }
 });
 const show=next=>{auth.cancelMfa();setChallenge(null);setOtp('');setFactor(null);clean();setMode(next);};
 const complete=()=>run(async()=>{const code=otp;setOtp('');try{setUser(await auth.finalizeMfa(factor,code));}finally{setChallenge(auth.mfaChallenge());}});
 const out=()=>run(async()=>{await signOutWithNotifications();setUser(auth.getCurrentUser());show('login');});
 return <>
  <Intro title={user?'Compte et sauvegarde':challenge?'Seconde vérification':reset?'Mot de passe oublié':signup?'Créer un compte en ligne':'Connexion en ligne'}
   caption="Le compte Firebase protège la sauvegarde. Il ne remplace pas votre espace local."/>
  {!user&&!challenge&&recovery==='pending'&&<Text style={ui.muted}>Récupération sécurisée de votre connexion en cours…</Text>}
  {!user&&!challenge&&recovery==='offline'&&<><Text style={ui.muted}>Connexion sauvegardée. Internet est nécessaire pour la vérifier ; vos données locales restent accessibles.</Text><Action mode="outline" disabled={busy} label="Réessayer la connexion sauvegardée" onPress={()=>run(()=>auth.restoreSession())}/></>}
  {recovery==='storage-error'&&<><Text style={ui.error}>Le stockage sécurisé est indisponible. La conservation de la connexion après fermeture n'est pas confirmée.</Text>{!user&&<Action mode="outline" disabled={busy} label="Réessayer la connexion sauvegardée" onPress={()=>run(()=>auth.restoreSession())}/>} </>}
  {recoveryPending&&recovery!=='pending'&&<Action mode="outline" disabled={busy} label="Changer de compte" onPress={()=>Alert.alert('Changer le compte Firebase ?','Cela ferme uniquement cette connexion. Vos données locales restent sur le téléphone.',[{text:'Annuler',style:'cancel'},{text:'Changer de compte',onPress:()=>run(()=>auth.signOut())}])}/>}
  {user?<><CloudBackupPanel key={user.uid} auth={auth} backup={backup} sync={sync} state={state} commit={commit} go={go} onSignOut={out}/>
   {!user.emailVerified&&<>
    <Text style={ui.muted}>Cherchez le lien dans votre boîte de réception et dans les indésirables. Si vous avez déjà cliqué sur le lien, vérifiez votre adresse sans envoyer un autre message.</Text>
    <Action disabled={busy} label="Vérifier mon adresse" onPress={()=>run(async()=>setNotice(await auth.recheckVerification()
     ?'Adresse confirmée. La sauvegarde est maintenant accessible.'
     :'Adresse pas encore confirmée. Ouvrez le lien reçu, puis revenez ici. Aucun nouvel e-mail n’a été envoyé.'))}/>
    <Action mode="outline" disabled={busy||resendWaiting} label="Renvoyer le lien de confirmation" onPress={()=>run(async()=>setNotice(await auth.sendVerification()))}/>
    {resendWaiting&&<Text style={ui.muted}>Le renvoi n’est pas encore disponible. Cela ne vous empêche pas de vérifier votre adresse.</Text>}
   </>}
  </>:challenge?<>
   <Text style={ui.muted}>Ouvrez votre application d’authentification et entrez le code actuel. Cette vérification ne remplace ni n’efface vos données locales.</Text>
   {challenge.factors.length>1&&challenge.factors.map(option=><Action key={option.index} mode={factor===option.index?'primary':'outline'} disabled={busy} label={(factor===option.index?'✓ ':'')+option.label} onPress={()=>{setFactor(option.index);setOtp('');}}/>)}
   <View style={ui.field}><Text style={ui.fieldLabel}>Code à six chiffres</Text>
    <TextInput accessibilityLabel="Code à six chiffres" secureTextEntry keyboardType="number-pad" autoComplete="one-time-code" value={otp} onChangeText={v=>setOtp(v.replace(/[^0-9]/g,'').slice(0,6))} editable={!busy} maxLength={6} style={ui.input}/>
   </View>
   <Action disabled={busy||factor===null||otp.length!==6} label="Vérifier et me connecter" onPress={complete}/>
   <Action mode="outline" label="Annuler la connexion" onPress={()=>show('login')}/>
  </>:recoveryPending?null:<>
   <View style={ui.field}><Text style={ui.fieldLabel}>Adresse e-mail</Text>
    <TextInput accessibilityLabel="Adresse e-mail" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} editable={!busy} maxLength={254} style={ui.input}/>
   </View>
   {!reset&&<View style={ui.field}><Text style={ui.fieldLabel}>Mot de passe</Text>
    <TextInput accessibilityLabel="Mot de passe" secureTextEntry autoComplete={signup?'new-password':'current-password'} value={pass} onChangeText={setPass} editable={!busy} maxLength={4096} style={ui.input}/>
   </View>}
   {!notice&&<Action disabled={busy} label={busy?'Veuillez patienter…':reset?'Envoyer le lien':signup?'Créer mon compte':'Me connecter'} onPress={submit}/>}
   {mode==='login'?<><Action mode="quiet" disabled={busy} label="Mot de passe oublié" onPress={()=>show('reset')}/>
    <Action mode="outline" disabled={busy} label="Créer un compte en ligne" onPress={()=>show('signup')}/></>:<Action mode="quiet" disabled={busy} label="Revenir à la connexion" onPress={()=>show('login')}/>}
  </>}
  {!!notice&&<Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>}
  {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </>;
}
