import React,{useRef,useState} from 'react';
import {Text} from '../layout/AppText';
import {Action,Section,ui} from '../access/chrome';
import {usePushSettings} from './runtime';

const notes={
 'permission-denied':'La permission Android n’est pas accordée. Vous pouvez la modifier dans les réglages du téléphone.',
 'other-account':'Cet appareil est encore associé à un autre compte.',
 'registration-pending':'L’activation n’est pas confirmée. Vous pouvez réessayer ou demander le retrait de l’appareil.',
 'removal-pending':'Le retrait de l’appareil n’est pas confirmé. Réessayez après avoir rétabli Internet.',
 pending:'La synchronisation des notifications n’est pas confirmée.'
};
export default function PushPreferences(){
 const push=usePushSettings(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 const run=async action=>{
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{await action();}catch(e){setError(e?.message??'Les notifications sont indisponibles.');}
  finally{lock.current=false;setBusy(false);}
 };
 if(!push.available)return null;
 return <>
  <Section>Notifications Android</Section>
  <Text style={ui.muted}>Recevez des alertes génériques sur cet appareil, sans texte de ticket ni nom d’entreprise. Votre autorisation est facultative.</Text>
  {!push.connected?<Text style={ui.muted}>Connectez-vous avec une adresse confirmée pour activer les notifications.</Text>:<>
   {push.status.enabled&&<Text style={ui.note}>Appareil inscrit. Vous pouvez le retirer à tout moment.</Text>}
   {!!notes[push.status.reason]&&<Text style={ui.note}>{notes[push.status.reason]}</Text>}
   {!push.status.enabled&&<Action mode="outline" label="Activer les notifications Android" disabled={busy} onPress={()=>run(push.enable)}/>}
   {(push.status.enabled||['registration-pending','removal-pending','pending'].includes(push.status.reason))&&
    <Action mode="quiet" label="Désactiver les notifications Android" disabled={busy} onPress={()=>run(push.disable)}/>}
   {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
  </>}
 </>;
}
