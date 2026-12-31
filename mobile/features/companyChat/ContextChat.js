import ChatInbox from './ChatInbox';
import React,{useEffect,useRef,useState} from 'react';
import {AppState,View} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import {Text} from '../layout/AppText';
import {Action,Field,Intro,Tile,Section,ui} from '../access/chrome';
import {cloudServices} from '../cloudBackup/services';
const c=require('./context.cjs');
const a=require('../access/model.cjs');
const {draftKey,createDraftStore}=require('./context-drafts.cjs');
const draftStore=createDraftStore(Storage);
const makeId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)+'-chat';
const auth=cloudServices?.auth;
const identity=()=>{const u=auth?.getCurrentUser();return u?.emailVerified?{uid:u.uid,epoch:auth.getSessionVersion()}:null;};
const matching=(x,y)=>x?.uid===y?.uid&&x?.epoch===y?.epoch;
export default function ContextChat({state,route,go,back,commit,directoryAlerts,chatInbox}){
 const [who,W]=useState(identity);const latest=useRef(state);latest.current=state;
 useEffect(()=>{const unsub=auth?.subscribe(()=>W(identity()));W(identity());return unsub;},[]);
 if(chatInbox&&!route.farmId&&!route.chooseScope)return <ChatInbox {...{state,route,go,inbox:chatInbox}} openLegacy={()=>go({name:'company-chat',orgId:route.orgId,legacyLocal:true})}/>;
 const local=a.companies(state),remote=(who?.uid===directoryAlerts?.uid?(directoryAlerts?.sent??[]):[])?.filter(r=>r.status==='accepted'&&r.grant&&!local.some(o=>o.id===r.orgId))??[];
 if(!route.orgId)return <><Intro title="Discussions sur les saisies" caption="Choisissez une entreprise pour écrire un message lié à une journée."/>
 {local.map(o=><Tile key={o.id} title={o.name} detail="Entreprise de cet appareil" onPress={()=>go({name:'company-chat-context',orgId:o.id,chooseScope:true})}/>)}
 {remote.map(r=><Tile key={r.id} title={r.companyName} detail="Entreprise partagée" onPress={()=>go({name:'company-chat-context',orgId:r.orgId,remote:true,chooseScope:true})}/>)}
 {!local.length&&!remote.length?<Text style={ui.muted}>Aucune entreprise accessible.</Text>:null}</>;
 const org=local.find(o=>o.id===route.orgId),member=remote.find(r=>r.orgId===route.orgId),isRemote=route.remote===true||!org;
 if(isRemote&&!member)return <><Intro title="Accès à la discussion indisponible" caption={who?'Attendez la vérification des autorisations ou demandez au PDG.':'Une connexion Firebase vérifiée est nécessaire.'}/><Action mode="outline" label="Retour" onPress={back}/></>;
 if(!isRemote&&!org)return <Intro title="Conversation non autorisée"/>;
 const choices=isRemote?c.remoteScopes(member):c.localScopes(state,org.id);
 const company=isRemote?member.companyName:org.name;
 // A previously published owner workspace is never silently switched to local
 // when authentication is unavailable. The unsent message remains a draft.
 const online=isRemote||(!route.localOnly&&org?.owner===state.session&&!!org.directoryOnlineUid);
 const expectedUid=isRemote?who?.uid:org?.directoryOnlineUid;
 const onlineAvailable=!isRemote&&org?.owner===state.session&&!!org.directoryOnlineUid;
 if(!route.farmId||!route.bandId||!route.kind)return <ScopeChooser {...{company,choices,route,online,onlineAvailable,go,state,who,expectedUid}}/>;
 let scope;try{scope=c.scope(route);}catch{return <Intro title="Contexte invalide"/>;}
 const info=isRemote?c.remoteAccess(member,scope):c.localAccess(state,scope);
 if(!info||route.date&&!c.validDay(info,route))return <Intro title="Journée non autorisée ou indisponible"/>;
 const key=[c.scopeId(scope),route.date??'',online?expectedUid:'local-'+state.session,who?.epoch??'',isRemote].join('/');
 return <ContextRoom key={key} {...{state,latest,route,scope,info,member,isRemote,online,expectedUid,who,company,go,back,commit,chatInbox}}/>;
}
function ScopeChooser({company,choices,route,online,onlineAvailable,go}){
 const [page,P]=useState(0),per=8,max=Math.max(1,Math.ceil(choices.length/per)),shown=choices.slice(Math.min(page,max-1)*per,(Math.min(page,max-1)+1)*per);
 return <><Intro title="Nouveau message" kicker={company} caption="Choisissez la journée à laquelle le message sera lié."/>
 {onlineAvailable?<Action compact mode="quiet" label={online?'Écrire un message local':'Écrire un message en ligne'} onPress={()=>go({...route,localOnly:online},{replace:true})}/>:null}
 {shown.map(s=><Tile key={c.scopeId(s)} title={s.bandName+' · '+c.kindName(s.kind)} detail={s.farmName} onPress={()=>go({name:'company-chat-context',...c.scope(s),remote:route.remote===true,localOnly:route.localOnly===true})}/>)}
 {!choices.length?<Text style={ui.muted}>Aucun droit de consultation des rapports ou ventes.</Text>:null}
 {max>1?<View style={ui.pair}><Action compact mode="outline" label="Précédentes" disabled={page<=0} onPress={()=>P(p=>p-1)}/><Text style={ui.note}>{Math.min(page+1,max)} / {max}</Text><Action compact mode="outline" label="Autres bandes" disabled={page+1>=max} onPress={()=>P(p=>p+1)}/></View>:null}</>;
}
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
function ContextRoom({state,latest,route,scope,info,member,isRemote,online,expectedUid,who,company,go,back,commit,chatInbox}){
 const [composeDay,C]=useState(localToday),[rows,R]=useState([]),[draft,D]=useState(null),[busy,B]=useState(false),[error,E]=useState(''),[ready,Q]=useState(false);
 const current=useRef(null),tail=useRef(Promise.resolve()),active=useRef(true),foreground=useRef(AppState.currentState==='active'),lock=useRef(false),fetching=useRef(false),generation=useRef(0);
 const context=route.date?c.anchor(route):null;
 const key=context?draftKey(online?'online-'+expectedUid:'local-'+state.session,context):c.scopeId(scope);
 const connected=online&&!!who?.uid&&who.uid===expectedUid;
 const valid=()=>active.current&&foreground.current&&(!online||connected&&matching(who,identity()));
 const localRows=online?[]:c.localHistory(state,scope).slice(-20).map(m=>({...m,writerLabel:m.authorName}));
 function persist(next){current.current=next;if(active.current)D(next);const task=draftStore.save(key,next);tail.current=task;task.catch(()=>{if(active.current)E('Brouillon non confirmé. Réessayez.');});return task;}
 async function refresh(quiet=false){
  if(chatInbox){chatInbox.refreshRoom(scope,online,isRemote);return;}
  if(!connected||!valid()||fetching.current)return;fetching.current=true;const n=++generation.current;
  try{const data=await cloudServices.contextChat.list(scope,expectedUid);if(valid()&&n===generation.current){R(data);Q(true);if(!quiet)E('');}}
  catch(e){if(valid()&&n===generation.current){R([]);Q(false);E(e.message||'Conversation indisponible.');}}
  finally{fetching.current=false;}
 }
 useEffect(()=>{
  active.current=true;let mounted=true;
  if(context)(async()=>{try{const saved=await draftStore.load(key),next=saved??{id:makeId(),text:'',attempted:false};if(mounted){current.current=next;D(next);}}catch(e){if(mounted)E('Impossible de récupérer le brouillon.');}})();
  if(connected)void refresh();
  const sub=AppState.addEventListener('change',s=>{foreground.current=s==='active';generation.current++;if(!foreground.current&&online){R([]);Q(false);}if(foreground.current&&connected)void refresh();});
  const timer=connected&&!chatInbox?setInterval(()=>{if(!lock.current)void refresh(true);},30000):null;
  return()=>{mounted=false;active.current=false;generation.current++;sub.remove();if(timer)clearInterval(timer);};
 },[key,connected]);
 async function open(value,reply=false){
  if(lock.current)return;lock.current=true;B(true);E('');try{
   const x=c.anchor(value);if(c.scopeId(x)!==c.scopeId(scope))throw Error('Contexte indisponible.');
   await tail.current;
   let destination;
   if(isRemote){if(!valid())throw Error('La session a changé.');const fresh=await cloudServices.joinRequests.mine(x.orgId);if(!valid())throw Error('La session a changé.');destination=c.remoteDestination(fresh,x);const status=await cloudServices.sharedRecords.getBandStatus(scope,expectedUid);if(!valid()||!['active','archived'].includes(status))throw Error('Bande indisponible.');}
   else destination=c.localDestination(latest.current,x);
   if(reply)go({name:'company-chat-context',...x,remote:isRemote,localOnly:route.localOnly===true},{replace:true});else go(destination);
  }catch(e){if(active.current)E(e.message);}finally{lock.current=false;if(active.current)B(false);}
 }
 async function send(){
  if(lock.current||!context||!current.current||!current.current.text.trim()||online&&!connected)return;
  lock.current=true;B(true);E('');
  const pending={...current.current,attempted:true};
  try{
   await persist(pending);
   if(online){
    if(!valid())throw Error('La session a changé.');
    let writer='PDG';
    if(isRemote){const fresh=await cloudServices.joinRequests.mine(scope.orgId);if(!valid()||!c.validDay(c.remoteAccess(fresh,context),context))throw Error('Vous n’avez plus accès à cette journée.');writer=fresh.name;}
    else if(!c.validDay(c.localAccess(latest.current,context),context))throw Error('Vous n’avez plus accès à cette journée.');
    const sent=await cloudServices.contextChat.send(context,pending.id,pending.text,writer,expectedUid);if(!valid())throw Error('La session a changé. Vérifiez le chat du compte d’origine.');
    R(old=>[...old.filter(m=>m.id!==sent.id),sent].sort((a,b)=>a.at.localeCompare(b.at)).slice(-20));Q(true);chatInbox?.mergeRoom(scope,online,isRemote,sent);
   }else await commit(s=>c.addLocal(s,context,pending.id,pending.text));
   await tail.current;await draftStore.clear(key);
   if(active.current){const next={id:makeId(),text:'',attempted:false};current.current=next;D(next);}
  }catch(e){if(active.current)E(e.message||'Envoi non confirmé. Le brouillon est conservé.');}
  finally{lock.current=false;if(active.current)B(false);}
 }
 const room=online&&chatInbox?chatInbox.room(scope,online,isRemote):null;
 const values=online?(chatInbox?(room?.rows??[]):rows):localRows;
 const ids=values.map(x=>x.id).join('|');
 useEffect(()=>{if(chatInbox&&(!online||connected))chatInbox.markRoom(scope,online,isRemote,values.filter(m=>c.validDay(info,m.context)));},[ids,online,connected]);
 const roomReady=chatInbox?room?.status==='ready':ready,roomError=chatInbox?room?.error:null;
 if(online&&!connected)return <><Intro title="Discussion · connexion requise" kicker={company} caption="Le compte Firebase associé à l’entreprise doit être connecté. Aucun message n’est envoyé automatiquement."/>
 <Action mode="outline" label="Ouvrir mon compte" onPress={()=>go({name:'cloud-account'})}/>
 {!isRemote?<Action mode="outline" label="Ouvrir une discussion locale seulement" onPress={()=>go({...route,localOnly:true},{replace:true})}/>:null}</>;
 return <><Intro title="Discussion de la bande" kicker={company+' · '+info.farm.name+' / '+info.band.name} caption={online?'Messages privés · '+c.kindName(scope.kind)+'s':'Messages locaux · '+c.kindName(scope.kind)+'s'}/>
 {context?<View style={ui.box}><Text style={ui.tileTitle}>Journée concernée</Text><Action compact mode="outline" label={c.label(info,context)} disabled={busy} onPress={()=>open(context)}/>
 {draft?.attempted?<><Text style={ui.note}>Envoi à vérifier. Réessayez avec le même message pour éviter un doublon.</Text><Text>{draft.text}</Text></>:draft?<Field label="Message de discussion" value={draft.text} onChangeText={text=>{if(!lock.current)void persist({...current.current,text}).catch(()=>{});}} maxLength={2000} multiline/>:<Text style={ui.muted}>Chargement du brouillon…</Text>}
 <Action label={draft?.attempted?'Vérifier et réessayer':'Envoyer le message'} disabled={busy||!draft?.text.trim()} onPress={send}/></View>:<View style={ui.box}><Field label="Date de la journée" value={composeDay} onChangeText={C} placeholder="AAAA-MM-JJ" maxLength={10}/><Action label="Écrire sur cette journée" disabled={busy||!c.validDay(info,{date:composeDay})} onPress={()=>open({...scope,date:composeDay},true)}/></View>}
 {online&&!chatInbox?<Action compact mode="outline" label="Actualiser les échanges" disabled={busy} onPress={()=>refresh()}/>:null}
 {error||roomError?<Text accessibilityRole="alert" style={ui.error}>{error||roomError}</Text>:null}
 {online&&!roomReady&&(error||roomError)&&!isRemote?<Action compact mode="quiet" label="Discussion locale seulement" onPress={()=>go({...route,localOnly:true},{replace:true})}/>:null}
 <Section>Derniers échanges</Section>
 {(!online||roomReady)&&!values.length?<Text style={ui.muted}>Aucun message pour cette rubrique.</Text>:null}
 {online&&!roomReady&&!error&&!roomError?<Text style={ui.muted}>Chargement de la conversation…</Text>:null}
 {values.map(m=>{if(!c.validDay(info,m.context))return null;return <View key={m.id} style={ui.box}><Text style={ui.tileTitle}>{m.writerLabel}</Text><Text style={ui.muted}>{new Date(m.at).toLocaleString('fr-FR')}</Text><Text>{m.text}</Text><Action compact mode="outline" label={c.label(info,m.context)} disabled={busy} onPress={()=>open(m.context)}/>{context?.date!==m.context.date?<Action compact mode="quiet" label="Répondre sur cette journée" disabled={busy} onPress={()=>open(m.context,true)}/>:null}</View>;})}
 {online&&!chatInbox&&<Text style={ui.muted}>Les 20 derniers messages sont affichés, actualisés automatiquement.</Text>}
 </>;
}
