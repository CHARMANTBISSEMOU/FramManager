import React,{useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import {Text,TextInput} from '../layout/AppText';
import {Action,Intro,ui} from '../access/chrome';
import CloudBackupPanel from './CloudBackupPanel';
import {cloudServices as services} from './services';
export const cloudAccountReady=!!services;
export default function CloudAccount({state,commit}){
 const [email,setEmail]=useState(''),[pass,setPass]=useState('');
 const [mode,setMode]=useState('login'),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState(''),[error,setError]=useState('');
 const [user,setUser]=useState(()=>services?.auth.getCurrentUser());
 useEffect(()=>{
  const auth=services?.auth;
  if(!auth)return;
  const update=()=>setUser(auth.getCurrentUser());
  const unsubscribe=auth.subscribe(update);
  update();
  return unsubscribe;
 },[]);
 const lock=useRef(false);
 const clean=()=>{setNotice('');setError('');setPass('');};
 async function run(fn){
  if(lock.current||!services)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){setError(e.message);}
  finally{lock.current=false;setBusy(false);}
 }
 if(!services)return <Intro title="Compte Firebase indisponible" caption="L’espace local continue de fonctionner sans Internet."/>;
 const {auth,backup,sync}=services,reset=mode==='reset',signup=mode==='signup';
 const submit=()=>run(async()=>{
  if(reset){setNotice(await auth.requestPasswordReset(email));return;}
  const account=await (signup?auth.signUp(email,pass):auth.signIn(email,pass));
  setPass('');setUser(account);
  if(signup&&!account.emailVerified){
   try{setNotice(await auth.sendVerification());}
   catch{setError('Compte créé. Utilisez « Envoyer le lien de confirmation » pour réessayer.');}
  }
 });
 const show=next=>{clean();setMode(next);};
 const out=()=>{auth.signOut();setUser(null);show('login');};
 return <>
  <Intro title={user?'Compte et sauvegarde':reset?'Mot de passe oublié':signup?'Créer un compte en ligne':'Connexion en ligne'}
   caption="Le compte Firebase protège la sauvegarde. Il ne remplace pas votre espace local."/>
  {user?<><CloudBackupPanel key={user.uid} auth={auth} backup={backup} sync={sync} state={state} commit={commit} onSignOut={out}/>
   {!user.emailVerified&&<Action disabled={busy} label="Envoyer le lien de confirmation" onPress={()=>run(async()=>setNotice(await auth.sendVerification()))}/>}
  </>:<>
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
