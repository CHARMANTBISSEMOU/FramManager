import PortableBackup from '../portableBackup/PortableBackup';
import NativeAdmin,{nativeAdminReady} from '../support/NativeAdmin';
import WorkspaceReset from '../workspaceReset/WorkspaceReset';
import CloudAccount,{cloudAccountReady} from '../cloudBackup/CloudAccount';
import PushPreferences from '../notifications/PushPreferences';
import {signOutWithNotifications} from '../notifications/runtime';
import {cloudServices} from '../cloudBackup/services';
import React, {useEffect,useRef,useState} from 'react';
import { Alert, Image, Linking, Pressable, View } from 'react-native';
import { Text } from '../layout/AppText';
import * as Clipboard from 'expo-clipboard';
import * as Picker from 'expo-image-picker';
import {File,Paths} from 'expo-file-system';
import {Action,Tile,Intro,Section,Field,Toggle,ui,colors} from './chrome';
const m=require('./model.cjs');
const {mayGrant}=require('./band-members.cjs');
import BandMembersPicker from './BandMembersPicker';
const stock=require('../inventory/model.cjs');
const profiles=require('./local-profile.cjs');
const textSize=require('../layout/text-size.cjs');
import SyncStatus from '../cloudBackup/SyncStatus';
import {DirectoryList,RemotePublicCard,DirectoryPublish} from '../publicDirectory/Screens';
import {RemoteMemberships} from '../sharedWorkspace/Screens';
import {JoinForm,JoinHub,JoinList,JoinDetail,JoinInboxTile} from '../publicDirectory/JoinScreens';
const {safeConsoleUrl}=require('./admin-console-url.cjs');
const adminConsoleUrl=safeConsoleUrl(process.env.EXPO_PUBLIC_ADMIN_CONSOLE_URL);
const {effectiveAmount}=require('../bandSettings/model.cjs');
const {totalCharges,journal}=require('../reports/model.cjs');
const balance=b=>effectiveAmount(b,'sales')-totalCharges(b);
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const fc=n=>new Intl.NumberFormat('fr-FR').format(n)+' FCFA';
const date=v=>new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(v+'T00:00:00Z'));
const codeCaption=code=>code.slice(0,3)+' '+code.slice(3);
const rightLabels={'farm.create':'Créer une ferme','farm.access':'Gérer l’accès à la ferme','farm.settings':'Modifier les paramètres de la ferme','farm.inventory.view':'Consulter le stock de la ferme','farm.inventory.manage':'Gérer les articles, prix et mouvements de la ferme','band.create':'Créer une bande','band.manage':'Paramétrer ou archiver une bande','band.delete':'Mettre une bande à la corbeille ou la restaurer','company.evolution':'Consulter l’évolution','company.invite':'Gérer les codes d’invitation','company.members':'Gérer les membres et les rôles','company.partners.view':'Consulter les comptes partenaires de toute l’entreprise','company.partners.manage':'Gérer les comptes partenaires de toute l’entreprise','band.reports':'Consulter les rapports','band.reports.write':'Saisir les rapports','band.sales':'Consulter les ventes','band.sales.write':'Saisir les ventes','band.expenses':'Consulter les dépenses','band.expenses.write':'Saisir les dépenses et les prix','band.result':'Consulter le résultat','band.result.finance':'Modifier le capital et les retraits','band.result.export':'Exporter le résultat en PDF'};
const partners=require('../partners/model.cjs');
export default function AccessScreens({state,route,go,back,reset,commit,directoryAlerts={sent:[]}}) {
 const {name,orgId,farmId,bandId,requestId,memberId,roleId}=route;
 const o=m.orgOf(state,orgId), member=m.memberOf(o,state.session);
 const f=o?.farms.find(x=>x.id===farmId), farmOK=m.canFarm(o,state.session,f);
 const b=f?.bands.find(x=>x.id===bandId), bandOK=m.canBand(o,state.session,f,b);
 const allowed=right=>m.can(o,state.session,right);
 const orgTarget=(target,params={})=>go({name:target,orgId,farmId,bandId,...params});
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [draft,change]=useState(()=>({name:name==='farm-settings'?f?.name??'':name==='company-edit'?o?.name??'':'',description:'',published:false,code:'',type:'Poulets de chair',arrivalDate:today(),received:'',feedLabels:f?.preferences.feedLabels??'',notes:f?.preferences.notes??'',vetProducts:(f?.preferences?.vetProducts??[]).join('\n'),miscLabels:(f?.preferences?.miscLabels??[]).join('\n'),text:'',rights:o?.roles.find(r=>r.id===roleId)?.rights??[],roleName:o?.roles.find(r=>r.id===roleId)?.label??''}));
 const [found,setFound]=useState(null);
 const [membersOpen,setMembersOpen]=useState(name==='band-access'),[localMemberIds,setLocalMemberIds]=useState([]),[remoteMemberIds,setRemoteMemberIds]=useState(()=>b?.pendingBandMembers?.ids??[]),[bandSaving,setBandSaving]=useState(false),bandSaveLock=useRef(false);

 const [sizeOpen,setSizeOpen]=useState(false);
 const [adminOpen,setAdminOpen]=useState(false);
 const [,refreshCloud]=useState(0);
 const [loggingOut,setLoggingOut]=useState(false),[logoutError,setLogoutError]=useState('');
 async function logout(){
  if(loggingOut)return;
  setLoggingOut(true);setLogoutError('');
  try{await signOutWithNotifications();refreshCloud(v=>v+1);}
  catch(e){setLogoutError(e.message);}
  finally{setLoggingOut(false);}
 }
 useEffect(()=>{
  if(name!=='settings'&&name!=='account')return;
  const notify=()=>refreshCloud(v=>v+1);
  const unsubscribe=cloudServices?.auth.subscribe(notify);
  const timer=name==='settings'?setInterval(notify,60_000):null;
  return ()=>{unsubscribe?.();if(timer!==null)clearInterval(timer);};
 },[name]);
 const cloudUser=cloudServices?.auth.getCurrentUser();
 const set=(key,value)=>{setError('');change(previous=>({...previous,[key]:value}));};
 const run=async(action,after)=>{setError('');setNotice('');try{if(action)await commit(action);if(after)after();}catch(e){setError(e?.message??'Impossible de terminer cette action.');}};
 const syncBandMembers=async(nextBand,ids)=>{
  if(!ids.length)return;
  const ownerUid=o.directoryOnlineUid,user=cloudServices?.auth.getCurrentUser();
  if(!ownerUid||user?.uid!==ownerUid||!user.emailVerified||directoryAlerts.uid!==ownerUid||directoryAlerts.error)throw Error('Connexion et liste des membres à actualiser.');
  const chosen=ids.map(id=>directoryAlerts.received.find(r=>r.id===id));
  if(chosen.some(r=>!r))throw Error('Des membres sélectionnés doivent être vérifiés.');
  await cloudServices.sharedRecords.publishBandStatus({orgId,farmId,bandId:nextBand.id},'active',ownerUid);
  await cloudServices.joinRequests.grantBand({orgId,farmId,band:nextBand,selected:chosen.map(r=>({id:r.id,updatedAt:r.updatedAt}))},ownerUid);
  await commit(s=>m.setPendingBandMembers(s,orgId,farmId,nextBand.id,ownerUid,[]));
 };
 const createBandWithMembers=async()=>{
  if(bandSaveLock.current)return;bandSaveLock.current=true;setBandSaving(true);setError('');
  const id=uid();
  try{
   const next=await commit(s=>m.createBand(s,orgId,farmId,{...draft,id,memberIds:localMemberIds,remoteMembers:remoteMemberIds,remoteOwner:o.directoryOnlineUid}));
   const nextBand=m.orgOf(next,orgId)?.farms.find(x=>x.id===farmId)?.bands.find(x=>x.id===id);
   try{await syncBandMembers(nextBand,remoteMemberIds);go({name:'band',orgId,farmId,bandId:id},{replace:true});}
   catch(e){go({name:'band-access',orgId,farmId,bandId:id,fromCreation:true,grantError:'Bande créée. Accès distants en attente : '+e.message},{replace:true});}
  }catch(e){setError(e.message);}finally{bandSaveLock.current=false;setBandSaving(false);}
 };
 const returnBand=()=>route.fromCreation?go({name:'band',orgId,farmId,bandId},{replace:true}):back();
 const saveBandMembers=async()=>{
  if(bandSaveLock.current)return;
  if(!remoteMemberIds.length&&b?.pendingBandMembers?.ids?.length){
   setError('Confirmez l’abandon des accès en attente à l’aide du bouton dédié.');return;
  }
  bandSaveLock.current=true;setBandSaving(true);setError('');setNotice('');
  try{
   await commit(s=>{const next=m.grantLocalBandMembers(s,orgId,farmId,bandId,localMemberIds);return remoteMemberIds.length?m.setPendingBandMembers(next,orgId,farmId,bandId,o.directoryOnlineUid,remoteMemberIds):next;});
   await syncBandMembers(b,remoteMemberIds);
   returnBand();
  }catch(e){setError('Bande conservée. Accès à vérifier : '+e.message);}finally{bandSaveLock.current=false;setBandSaving(false);}
 };
 const picker=()=> <BandMembersPicker org={o} farm={f} band={name==='band-access'?b:undefined} session={state.session} user={cloudUser} directoryAlerts={directoryAlerts} open={membersOpen} setOpen={setMembersOpen} localIds={localMemberIds} setLocalIds={setLocalMemberIds} remoteIds={remoteMemberIds} setRemoteIds={setRemoteMemberIds} busy={bandSaving}/>;
 const companyPhoto=async()=>{
  try{
   const res=await Picker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:0.8});
   if(res.canceled)return;
   const asset=res.assets[0],file=new File(Paths.document,'farem-profil-'+uid()+(asset.mimeType==='image/png'?'.png':'.jpg'));
   new File(asset.uri).copy(file);
   await run(s=>m.updateCompanyPhoto(s,orgId,file.uri),()=>{if(o?.directoryOnlineUid&&typeof o.directoryPhotoVisibility!=='boolean')orgTarget('company-public-directory');});
  }catch{setError('Impossible d’ajouter cette photo.');}
 };
 const avatar=uri=><Image accessibilityLabel="Photo de profil de l’entreprise" source={{uri}} style={{width:78,height:78,borderRadius:16}}/>;
 const Err=error?<Text accessibilityRole="alert" style={ui.error}>{error}</Text>:null;
 const Notice=notice?<Text style={ui.note} accessibilityLiveRegion="polite">{notice}</Text>:null;
 const openWithSession=target=>state.session?go(target):go({name:'login',resume:target});
 const protectedOrg=['company','company-settings','company-public-directory','company-activities','company-farms','company-edit','company-evolution','company-modules','company-invitations','farm-invitations','roles','role-edit','member-role','create-farm','join-farm','requests','farm','farm-settings-menu','farm-history','farm-modules','farm-access','farm-settings','create-band','band-access','archives','band-trash','band-delete','band'];
 if(protectedOrg.includes(name)&&!member)return <Intro title="Espace indisponible" caption="Ce compte n’a pas accès à cette entreprise."/>;
 if(['farm','farm-settings-menu','farm-history','farm-modules','farm-access','farm-settings','create-band','band-access','archives','band-trash','band-delete','band'].includes(name)&&!farmOK)return <Intro title="Ferme indisponible" caption="Ce compte n’a pas accès à cette ferme."/>;
 if(['band','band-delete','band-access'].includes(name)&&!bandOK)return <Intro title="Bande indisponible" caption="Ce compte n’a pas accès à cette bande."/>;
 if(name==='home'||name==='directory'){
   const my=m.companies(state);
   return <>
    <Intro title={name==='home'?'Entreprises':'Annuaire public'} caption={name==='home'?'Ouvrez votre espace ou découvrez les entreprises inscrites.':undefined} home/>
    {name==='home'&&<>{!state.session&&<Action compact mode="quiet" label="Ouvrir mon espace local" onPress={()=>go({name:'login'})}/>}<View style={ui.pair}><View style={{flex:1.42}}><Action label="＋ Créer une entreprise" onPress={()=>openWithSession({name:'create-company'})}/></View><View style={{flex:1}}><Action label="♧ Rejoindre" mode="outline" onPress={()=>openWithSession({name:'join'})}/></View></View>
     <Text style={ui.muted}>Utilisez un code d’invitation pour rejoindre.</Text>
     {(!!state.session||directoryAlerts.sent.some(r=>r.status==='accepted'&&r.grant))&&<><Section>Mes entreprises</Section>{my.length?my.map(x=><Tile key={x.id} title={x.name} icon={x.photo?undefined:'♙'} onPress={()=>go({name:'company',orgId:x.id})}>{x.photo&&avatar(x.photo)}<Text style={[ui.badge,ui.member]}>● Membre</Text></Tile>):<Text style={ui.muted}>{directoryAlerts.sent.some(r=>r.status==='accepted'&&r.grant)?'':'Vous ne faites encore partie d’aucune entreprise.'}</Text>}<RemoteMemberships rows={directoryAlerts.sent} localIds={my.map(o=>o.id)} go={go}/></>}
     {directoryAlerts.error?.startsWith('Hors ligne')&&directoryAlerts.sent.some(r=>r.status==='accepted')?<Text style={ui.note}>Hors ligne · entreprises et données déjà téléchargées disponibles.</Text>:null}{directoryAlerts.queued>0?<Text style={ui.note}>{directoryAlerts.queued} saisie(s) conservée(s) sur cet appareil · {directoryAlerts.blocked>0?directoryAlerts.blocked+' à vérifier (droits ou bande modifiés)':'synchronisation automatique au retour d’Internet'}.</Text>:null}<Section>Annuaire public</Section></>}
     <DirectoryList state={state} go={go} home={name==='home'} avatar={avatar} memberIds={directoryAlerts.sent.filter(r=>r.status==='accepted'&&r.grant).map(r=>r.orgId)}/>
   </>;
 }
 if(name==='settings'&&adminOpen&&nativeAdminReady)return <NativeAdmin onClose={()=>setAdminOpen(false)}/>;
 if(name==='settings'){
  return <>
   <Intro title="Paramètres" caption="Gérez votre profil, l’affichage et vos données."/>
   {route.supportFromPush===true&&<Text style={ui.note}>Une alerte du support est disponible. Ouvrez la console si vous y êtes habilité.</Text>}
   <Section>Affichage</Section>
   <Pressable accessibilityRole="button" accessibilityLabel={'Taille du texte : '+textSize.levelOf(state).label}
    accessibilityState={{expanded:sizeOpen}} accessibilityHint={sizeOpen?'Replier les options':'Afficher les options'}
    onPress={()=>setSizeOpen(open=>!open)} style={({pressed})=>[ui.box,{minHeight:48,opacity:pressed?0.75:1}]}>
    <Text style={ui.tileTitle}>Taille du texte</Text>
    <Text style={ui.muted}>{textSize.levelOf(state).label} {sizeOpen?'▴':'▾'}</Text>
   </Pressable>
   {sizeOpen?<View accessibilityRole="radiogroup" accessibilityLabel="Tailles du texte" style={ui.box}>
    <Text style={ui.muted}>Le réglage d’accessibilité du téléphone continue de s’appliquer.</Text>
    {textSize.levels.map(option=>{
     const active=option.id===textSize.levelOf(state).id;
     return <Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={option.label}
      accessibilityState={{checked:active}} onPress={()=>run(s=>textSize.selectLevel(s,option.id))}
      style={({pressed})=>[ui.row,{minHeight:44,paddingHorizontal:8,backgroundColor:active||pressed?colors.soft:colors.white,borderRadius:8}]}>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.tileTitle}>{active?'◉':'○'}</Text><Text style={ui.tileTitle}>{option.label}</Text>
     </Pressable>;
    })}
   </View>:null}
   {Err}
   <Section>Profil</Section>
   <Tile title="Mon profil" detail={state.session&&state.localProfile?.id===state.session?'Espace local : '+state.localProfile.name:cloudUser?'Compte en ligne connecté':'Consulter le profil de cet appareil'} onPress={()=>go({name:'account'})}/>
   {!cloudUser&&cloudAccountReady?<Action mode="outline" label="Connexion" onPress={()=>go({name:'cloud-account'})}/>:null}
   {partners.organisations(state).length>0&&<><Section>Finances</Section><Tile title="Comptes des partenaires" detail="Capitaux, apports, retraits et historique" onPress={()=>go({name:'partners-organisations'})}/></>}
   <Section>Aide</Section>
   <Action mode="outline" label="Suivre le guide" onPress={()=>go({name:'guide-demo'})}/>
   <Action mode="outline" label="Mes signalements" onPress={()=>go({name:'support-home',from:'parametres'})}/>
   <Section>Données</Section>
   <Tile title="Export et import des données" detail="Fichier JSON portable · hors ligne" onPress={()=>go({name:'portable-backup'})}/>
   <SyncStatus state={state} user={cloudUser}/>
   <Action mode="danger" label="Réinitialiser mes données" onPress={()=>go({name:'workspace-reset'})}/>
   {cloudUser&&cloudAccountReady?<Action mode="outline" label="Ouvrir la synchronisation" onPress={()=>go({name:'cloud-account'})}/>:null}
   {nativeAdminReady?<Action mode="outline" label="Super-administration · Signalements" onPress={()=>setAdminOpen(true)}/>:null}
   {adminConsoleUrl&&state.session?<><Section>Administration</Section>
    <Tile title="Console de super-administration" detail="Application web séparée · authentification et habilitation vérifiées sur le serveur" onPress={()=>Linking.openURL(adminConsoleUrl).catch(()=>Alert.alert('Console indisponible','Le navigateur n’a pas pu ouvrir la console.'))}/>
   </>:null}
   <PushPreferences/>
   {cloudUser?<Action mode="outline" label="Se déconnecter" disabled={loggingOut} onPress={logout}/>:null}
   {logoutError&&<Text accessibilityRole="alert" style={ui.error}>{logoutError}</Text>}
  </>;
 }
 if(name==='workspace-reset')return <WorkspaceReset state={state} commit={commit} go={go} reset={reset}/>;
 if(name==='portable-backup')return <PortableBackup state={state} commit={commit}/>;
 if(name==='cloud-account')return <CloudAccount state={state} commit={commit} go={go}/>;
 if(name==='account')return <>
   <Intro title="Profil et compte" caption="L’espace local et le compte en ligne sont distincts."/>
   {state.session?<Tile title={(state.localProfile?.id===state.session?state.localProfile.name:null)??'Espace local'} detail="Espace actif sur cet appareil, même sans Internet."/>:
    <Action label="Ouvrir un espace local" onPress={()=>go({name:'login',resume:{name:'account'}})}/>}
   {cloudAccountReady?<Tile title={cloudUser?'Compte en ligne connecté':'Connexion'} detail={cloudUser?cloudUser.email??'Gérer le compte et la sauvegarde':'Connectez-vous pour accéder à la sauvegarde en ligne.'} onPress={()=>go({name:'cloud-account'})}/>:
    <Tile title="Compte en ligne" detail="Non configuré dans cette version. La sauvegarde en ligne n’est pas disponible ici."/>}
   {Err}
 </>;
 if(name==='login'){
   const next=()=>route.resume?go(route.resume,{replace:true}):reset();
   return <>
    <Intro title={state.localProfile?'Ouvrir mon espace local':'Créer mon espace local'} caption="Utilisable sans Internet. Ce n’est pas un compte en ligne."/>
    {state.localProfile?<Tile title={state.localProfile.name} detail="Profil de cet appareil"/>:<Field label="Votre nom" value={draft.name} onChangeText={v=>set('name',v)} maxLength={70}/>}
    {Err}
    <Action label={state.localProfile?'Ouvrir cet espace':'Créer et continuer'} onPress={()=>run(state.localProfile?profiles.openLocalProfile:s=>profiles.createLocalProfile(s,'local-'+uid(),draft.name),next)}/>
    <Action mode="bare" label="Continuer sans compte" onPress={back}/>
   </>;
 }
 if(name==='public-remote')return <RemotePublicCard id={orgId} state={state} go={go} remoteMember={directoryAlerts.sent.some(r=>r.orgId===orgId&&r.status==='accepted'&&r.grant)}/>;
 if(name==='directory-join-hub')return <JoinHub state={state} go={go}/>;
 if(name==='directory-join-request')return <JoinForm state={state} orgId={orgId} go={go}/>;
 if(name==='directory-join-mine'||name==='directory-join-received')return <JoinList state={state} orgId={orgId} received={name==='directory-join-received'} go={go}/>;
 if(name==='directory-join-detail')return <JoinDetail state={state} route={route} go={go}/>;
 if(name==='company-public-directory')return <DirectoryPublish state={state} orgId={orgId} commit={commit} go={go}/>;
 if(name==='public'){
  const publicData=m.publicCard(o);
  if(!publicData)return <Intro title="Fiche indisponible"/>;
  const r=state.requests.find(x=>x.userId===state.session&&x.orgId===orgId);
  return <><Intro kicker="Fiche publique" title={publicData.name} caption={publicData.description}/>{publicData.photo&&avatar(publicData.photo)}<Text style={ui.muted}>Sur FramManager depuis {publicData.registered}</Text>
   {member?<Action label="Ouvrir l’espace entreprise" onPress={()=>orgTarget('company')}/>:r?.status==='pending'?<Action label="Ouvrir ma demande" onPress={()=>orgTarget('conversation',{requestId:r.id})}/>:<Action label="Demander une invitation" onPress={()=>openWithSession({name:'request-access',orgId})}/>}
  </>;
 }
 if(name==='request-access'){
  if(!state.session||!m.publicCard(o))return <Intro title="Demande indisponible"/>;
  return <><Intro title="Demander une invitation" kicker={o.name}/><Field label="Nom complet" value={draft.name} onChangeText={v=>set('name',v)} maxLength={70}/><Field label="Message au PDG" value={draft.text} onChangeText={v=>set('text',v)} multiline maxLength={500}/>{Err}<Action label="Envoyer la demande" onPress={()=>{const id=uid();run(s=>m.requestAccess(s,orgId,{id,name:draft.name,text:draft.text}),()=>orgTarget('conversation',{requestId:id}));}}/></>;
 }
 if(name==='conversation'){
  const r=state.requests.find(x=>x.id===requestId), company=r&&m.orgOf(state,r.orgId);
  const admin=company?.owner===state.session;
  if(!r||!(r.userId===state.session||admin))return <Intro title="Conversation privée"/>;
  return <><Intro kicker={company.name} title="Conversation privée" caption={r.status==='pending'?'Demande en attente':r.status==='accepted'?'Demande acceptée':'Demande refusée'}/>
   {r.messages.map((x,i)=><Tile key={i} title={x.author===state.session?'Vous':x.author===r.userId?r.name:'Direction'} detail={x.text}/>)}
   {r.status==='pending'&&<><Field label="Votre message" value={draft.text} onChangeText={v=>set('text',v)} multiline maxLength={500}/><Action label="Envoyer" onPress={()=>run(s=>m.addMessage(s,requestId,draft.text),()=>set('text',''))}/>{admin&&<><Section>Accepter avec un rôle</Section>{company.roles.map(role=><Tile key={role.id} title={role.label} onPress={()=>run(s=>m.decideAccess(s,company.id,r.id,role.id))}/>)}<Action label="Refuser l’accès" mode="danger" onPress={()=>run(s=>m.decideAccess(s,company.id,r.id,null))}/></>}</>}
   {Err}
  </>;
 }
 if(name==='create-company'){
   if(!state.session)return <Intro title="Connexion requise"/>;
   return <><Intro title="Créer une entreprise" caption="Un espace pour vos fermes et votre équipe."/>
    <Field label="Nom de l’entreprise" placeholder="Ferme Horizon" value={draft.name} onChangeText={v=>set('name',v)} maxLength={70}/>
    <View style={ui.cluster}><Toggle title="Préparer une fiche publique" detail={'Ex. « Élevage de volailles à Mfou. »\nVos données internes restent privées. Publiez ensuite la fiche en ligne.'} value={draft.published} onChange={v=>set('published',v)}/></View>
    {draft.published&&<Field label="Description publique" value={draft.description} onChangeText={v=>set('description',v)} multiline maxLength={240}/>}
    {Err}<View style={ui.cluster}><Action label="Créer l’entreprise" onPress={()=>{const id=uid();run(s=>m.createCompany(s,{...draft,id,registered:new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(new Date())}),()=>{go({name:'company',orgId:id},{replace:true});if(draft.published)go({name:'company-public-directory',orgId:id});});}}/></View>
   </>;
 }
 if(name==='join'||name==='join-farm'){
   const context=name==='join-farm'?orgId:null;
   if(!state.session)return <Intro title="Connexion requise"/>;
   return <><Intro title={context?'Rejoindre une ferme':'Rejoindre une entreprise'} caption="Saisissez le code reçu dans votre invitation."/>
    <Field label="Code d’invitation" placeholder="Ex. 123456" value={draft.code} onChangeText={v=>{setFound(null);set('code',v.replace(/\D/g,'').slice(0,6));}} keyboardType="number-pad" maxLength={6}/>
    <Text style={ui.muted}>Le code contient 6 chiffres.</Text>{Err}
    {!found?<View style={ui.cluster}><Action label="Vérifier le code" onPress={()=>{try{setFound(m.lookupInvitation(state,draft.code,context));setError('');}catch(e){setError(e.message);}}}/></View>:<><Tile title={found.name} detail={[found.farmName,found.roleLabel].filter(Boolean).join(' · ')}/><Action label="Accepter l’invitation" onPress={()=>run(s=>m.acceptInvitation(s,draft.code,context),()=>go(found.farmId?{name:'farm',orgId:found.orgId,farmId:found.farmId}:{name:'company',orgId:found.orgId},{replace:true}))}/></>}
    {!context&&<View style={ui.cluster}><Text style={ui.tileTitle}>Vous n’avez pas de code ?</Text><Action mode="bare" label="Consulter l’annuaire public →" onPress={()=>go({name:'directory'})}/></View>}
   </>;
 }
 if(name==='company-edit'){
   if(o.owner!==state.session||!member)return <Intro title="Modification non autorisée" caption="Seul le PDG peut modifier le nom."/>;
   return <><Intro title="Modifier l’entreprise" kicker={o.name} caption="Les fermes, bandes, membres et liaisons sont conservés."/>
    <Field label="Nom de l’entreprise" value={draft.name} onChangeText={v=>set('name',v)} maxLength={70}/>
    {Err}<Action label="Enregistrer le nom" onPress={()=>run(s=>m.renameCompany(s,orgId,draft.name),()=>o.directoryOnlineUid?go({name:'company-public-directory',orgId},{replace:true}):back())}/>
    <Action label="Annuler" mode="outline" onPress={back}/>
   </>;
 }
 if(name==='company-settings'){
   const owner=o.owner===state.session;
   return <><Intro title="Paramètres de l’entreprise" kicker={o.name}/>
    <Section>Profil</Section>
    <Tile title={o.name} detail={owner?'Votre entreprise':'Nom de l’entreprise'}>{o.photo&&avatar(o.photo)}</Tile>
    {owner&&<><Action compact mode="outline" label="Modifier l’entreprise" onPress={()=>orgTarget('company-edit')}/>
     <Tile title="Fiche publique · Annuaire" detail={o.directoryOnlineUid&&o.photo&&typeof o.directoryPhotoVisibility!=='boolean'?'Vérifier une fois la visibilité de la photo publique':'Publier, actualiser ou retirer la fiche en ligne'} onPress={()=>orgTarget('company-public-directory')}/>
     <View style={ui.row}><Action compact mode="outline" label={o.photo?'Changer la photo de profil':'Ajouter une photo de profil'} onPress={companyPhoto}/>{o.photo&&<Action compact mode="quiet" label="Retirer la photo" onPress={()=>run(s=>m.updateCompanyPhoto(s,orgId,null),()=>{if(o?.directoryOnlineUid&&typeof o.directoryPhotoVisibility!=='boolean')orgTarget('company-public-directory');})}/>}</View></>}
    {partners.canRead(o,state.session)&&<><Section>Finances</Section><Tile title="Comptes des partenaires" detail="Comptes communs à toutes les fermes" onPress={()=>go({name:'partners-home',orgId})}/></>}
    {allowed('company.invite')&&<><Section>Équipe et accès</Section><Tile title="Invitations" detail="Codes, membres et rôles selon vos droits" onPress={()=>orgTarget('company-invitations')}/></>}
    {stock.isOwner(o,state.session)&&<><Section>Modules et liaisons</Section>
     <Tile title="Modules" detail="Activer le Magasin ou la Pharmacie" onPress={()=>orgTarget('company-modules')}/>
     {owner&&<Tile title="Demandes de liaison" detail="Magasins et pharmacies" onPress={()=>go({name:'module-links'})}/>}
    </>}{Err}
   </>;
 }
 if(name==='company-activities')return <><Intro title="Suivi et échanges" kicker={o.name}/>
   {allowed('company.evolution')&&<Tile title="Évolution" detail="Bandes, bénéfices et droits d’accès" onPress={()=>orgTarget('company-evolution')}/>}
   <Tile title="Chat de l’entreprise" detail="Messages et documents" onPress={()=>orgTarget('company-chat')}/>
 </>;
 if(name==='company-farms')return <><Intro title="Gérer les fermes" kicker={o.name}/>
   {allowed('farm.create')&&<Action label={o.farms.length?'＋ Créer une ferme':'Créer ma première ferme'} onPress={()=>orgTarget('create-farm')}/>}
   <Action label="Rejoindre une ferme" mode="outline" onPress={()=>orgTarget('join-farm')}/>
 </>;
 if(name==='company'){
   const farms=o.farms.filter(x=>m.canFarm(o,state.session,x));
   return <><View style={[ui.row,{alignItems:'flex-start'}]}><View style={{flex:1,minWidth:0}}><Intro title={o.name} kicker="Entreprise"/></View>{o.photo&&avatar(o.photo)}</View>
    <Section>Fermes accessibles</Section>
    {farms.length?farms.map(x=>{const n=m.activeBands(x).filter(y=>m.canBand(o,state.session,x,y)).length;return <Tile key={x.id} title={x.name} detail={n+' bande'+(n===1?'':'s')+' en cours'} onPress={()=>orgTarget('farm',{farmId:x.id})}/>;}):<Text style={ui.muted}>Aucune ferme accessible.</Text>}
    {!o.farms.length&&allowed('farm.create')&&<Action label="Créer ma première ferme" onPress={()=>orgTarget('create-farm')}/>}
    <Tile title="Gérer les fermes" detail={allowed('farm.create')?'Créer ou rejoindre une ferme':'Rejoindre une ferme'} onPress={()=>orgTarget('company-farms')}/>
    <Tile title="Suivi et échanges" detail={allowed('company.evolution')?'Évolution et chat de l’entreprise':'Chat de l’entreprise'} onPress={()=>orgTarget('company-activities')}/>
    {o.owner===state.session&&(o.published||o.directoryOnlineUid)?<JoinInboxTile org={o} go={go}/>:null}
   </>;
 }
 if(name==='company-modules'){
   if(!stock.isOwner(o,state.session))return <Intro title="Modules indisponibles"/>;
   return <><Intro title="Modules" kicker={o.name} caption="Le Magasin des formules est indépendant. Le suivi des stocks de ferme est facultatif."/>
    <Tile title="Ouvrir le Magasin" detail="Les formules se gèrent dans le Magasin" onPress={()=>go({name:'module-hub',kind:'feed'})}/>
    {Object.entries(stock.kinds).map(([kind,title])=><Toggle key={kind} title={kind==='feed'?'Suivre le stock d’aliments':title} value={stock.enabled(o,kind)} detail={kind==='feed'?'Ne change ni les tarifs associés aux bandes ni les données conservées.':'Les données sont conservées si vous désactivez ce module.'} onChange={v=>run(s=>stock.setModuleEnabled(s,orgId,kind,v))}/>)}
   {Err}</>;
 }
 if(name==='company-evolution'){
  if(!allowed('company.evolution'))return <Intro title="Évolution indisponible"/>;
  const bands=o.farms.filter(x=>m.canFarm(o,state.session,x)).flatMap(x=>x.bands.filter(y=>m.canBand(o,state.session,x,y)).map(y=>({farm:x,band:y})));
  return <><Intro title="Évolution" kicker={o.name} caption="Bandes, bénéfices et droits d’accès"/>
   <Section>Bandes en cours</Section>{bands.filter(x=>!x.band.archived).map(({farm,band})=><Tile key={band.id} title={band.name} detail={farm.name+' · Résultat provisoire : '+fc(balance(band))} onPress={()=>orgTarget('band',{farmId:farm.id,bandId:band.id})}/>)}
   <Section>Bandes terminées</Section><Tile title="Résultat cumulé des bandes terminées" detail={fc(bands.filter(x=>x.band.archived).reduce((n,x)=>n+balance(x.band),0))}/>{bands.filter(x=>x.band.archived).map(({farm,band})=><Tile key={band.id} title={band.name} detail={farm.name} onPress={()=>orgTarget('band',{farmId:farm.id,bandId:band.id})}/>)}
   <Section>Droits d’accès</Section><Tile title="Votre rôle" detail={member.role==='owner'?'Propriétaire':o.roles.find(r=>r.id===member.role)?.label}/>
  </>;
 }
 if(name==='farm-invitations'){
  if(!allowed('company.invite')||!farmOK)return <Intro title="Invitations indisponibles"/>;
  return <><Intro title="Invitations de ferme" kicker={o.name} caption={f.name}/>{o.roles.map(role=>{
   const old=o.invitations.find(x=>x.active&&x.farmId===f.id&&x.scope==='farm'&&x.role===role.id);
   const generate=()=>run(s=>{let value;do{value=String(Math.floor(100000+Math.random()*900000));}while(s.organisations.some(x=>x.invitations.some(i=>i.code===value)));return m.rotateCode(s,orgId,role.id,value,f.id);});
   return <View key={role.id} style={ui.box}><Text style={ui.tileTitle}>{role.label}</Text><Text style={old?ui.code:ui.muted}>{old?codeCaption(old.code):'Aucun code actif'}</Text><View style={ui.row}>
   {old&&<Action compact mode="quiet" label="Copier" onPress={async()=>{try{await Clipboard.setStringAsync(old.code);setNotice('Code copié.');}catch{setError('Impossible de copier le code.');}}}/>}
   <Action compact mode="outline" label={old?'Régénérer':'Générer'} onPress={()=>old?Alert.alert('Régénérer le code ?', 'L’ancien code ne sera plus valable.',[{text:'Annuler',style:'cancel'},{text:'Régénérer',onPress:generate}]):generate()}/></View></View>;
  })}{Err}{Notice}</>;
 }
 if(name==='company-invitations'){
  if(!allowed('company.invite'))return <Intro title="Invitations indisponibles"/>;
  const changeCode=role=>run(s=>{
   let value;do{value=String(Math.floor(100000+Math.random()*900000));}while(s.organisations.some(x=>x.invitations.some(i=>i.code===value)));
   return m.rotateCode(s,orgId,role,value);
  });
  return <><Intro title="Invitations" kicker={o.name} caption={'Un code par rôle de l’entreprise.\nCodes fictifs pour la démonstration.'}/>
   {o.roles.map(role=>{
    const old=o.invitations.find(x=>x.active&&x.role===role.id&&x.scope==='company');
    return <View style={ui.box} key={role.id}><Text style={ui.tileTitle}>{role.label}</Text><Text style={old?ui.code:ui.muted}>{old?codeCaption(old.code):'Aucun code actif'}</Text>
     <View style={ui.row}>{old&&<Action compact mode="quiet" label="Copier" onPress={async()=>{try{await Clipboard.setStringAsync(old.code);setNotice('Code copié.');}catch{setError('Impossible de copier le code.');}}}/>}
      <Action compact label={old?'Régénérer':'Générer'} mode="outline" onPress={()=>old?Alert.alert('Régénérer le code ?','L’ancien code ne sera plus valable.',[{text:'Annuler',style:'cancel'},{text:'Régénérer',onPress:()=>changeCode(role.id)}]):changeCode(role.id)}/>
     </View></View>;
   })}
   {allowed('company.members')&&<Tile title="Gérer les rôles" detail="Créer les rôles et définir leurs droits" onPress={()=>orgTarget('roles')}/>}
   {o.owner===state.session&&state.requests.some(x=>x.orgId===orgId)&&<Tile title="Demandes d’accès" detail={state.requests.filter(x=>x.orgId===orgId&&x.status==='pending').length+' en attente'} onPress={()=>orgTarget('requests')}/>}
   {allowed('company.members')&&<><Section>Membres de l’entreprise</Section><Text style={ui.muted}>Accès réservés aux administrateurs</Text>
   {o.members.filter(x=>x.active&&x.id!==o.owner).map(x=><View style={ui.box} key={x.id}><Text style={ui.tileTitle}>{x.name}</Text><Text style={ui.muted}>{o.roles.find(r=>r.id===x.role)?.label}</Text><View style={ui.row}><Action compact mode="quiet" label="Changer le rôle" onPress={()=>orgTarget('member-role',{memberId:x.id})}/><Action compact mode="danger" label="Retirer l’accès" onPress={()=>Alert.alert('Retirer l’accès ?',x.name+' ne sera plus membre de cette entreprise.',[{text:'Annuler',style:'cancel'},{text:'Retirer',style:'destructive',onPress:()=>run(s=>m.manageMember(s,orgId,x.id,null))}])}/></View></View>)}</>}
   {!!o.farms.filter(x=>m.canFarm(o,state.session,x)).length&&<><Section>Invitations des fermes</Section>{o.farms.filter(x=>m.canFarm(o,state.session,x)).map(x=><Tile key={x.id} title={x.name} detail="Codes d’invitation de la ferme" onPress={()=>orgTarget('farm-invitations',{farmId:x.id})}/>)}</>}
   {Notice}{Err}
  </>;
 }
 if(name==='requests'){
  if(o.owner!==state.session)return <Intro title="Demandes indisponibles"/>;
  return <><Intro title="Demandes d’accès" kicker={o.name}/>{state.requests.filter(x=>x.orgId===orgId).map(x=><Tile key={x.id} title={x.name} detail={x.status==='pending'?'En attente':x.status==='accepted'?'Acceptée':'Refusée'} onPress={()=>orgTarget('conversation',{requestId:x.id})}/>)}</>;
 }
 if(name==='roles'||name==='role-edit'||name==='member-role'){
  if(!allowed('company.members'))return <Intro title="Rôles indisponibles"/>;
  if(name==='roles')return <><Intro title="Gérer les rôles" kicker={o.name}/>{o.roles.map(x=><Tile key={x.id} title={x.label} detail={x.rights.length+' droits'} onPress={()=>orgTarget('role-edit',{roleId:x.id})}/>)}<Action label="Créer un rôle" onPress={()=>orgTarget('role-edit')}/></>;
  if(name==='member-role'){
   const target=m.memberOf(o,memberId);if(!target||target.id===o.owner)return <Intro title="Membre non modifiable"/>;
   return <><Intro title="Changer le rôle" kicker={target.name}/>{o.roles.map(r=><Tile key={r.id} title={r.label} detail={r.id===target.role?'Rôle actuel':undefined} onPress={()=>run(s=>m.manageMember(s,orgId,target.id,r.id),back)}/>)}{Err}</>;
  }
  return <><Intro title={roleId?'Modifier le rôle':'Créer un rôle'} kicker={o.name}/><Field label="Nom du rôle" value={draft.roleName} onChangeText={v=>set('roleName',v)} maxLength={70}/><Section>Permissions</Section>
   {m.all.filter(allowed).map(key=><Toggle key={key} title={rightLabels[key]} value={draft.rights.includes(key)} onChange={v=>set('rights',v?[...draft.rights,key]:draft.rights.filter(x=>x!==key))}/>)}
   {Err}<Action label="Enregistrer le rôle" onPress={()=>run(s=>m.saveRole(s,orgId,{id:roleId??uid(),label:draft.roleName,rights:draft.rights}),back)}/></>;
 }
 if(name==='create-farm'||name==='farm-settings'){
  const editing=name==='farm-settings',right=editing?'farm.settings':'farm.create';if(!allowed(right))return <Intro title="Action non autorisée"/>;
  return <><Intro title={editing?'Paramètres de la ferme':'Créer une ferme'} kicker={o.name}/>
   <Field label="Nom de la ferme" value={draft.name} onChangeText={v=>set('name',v)} maxLength={70}/>
   {editing&&<><Tile title="Formules et tarifs du Magasin" detail="Gérer les prix depuis le module dédié" onPress={()=>go({name:'module-hub',kind:'feed',orgId,farmId})}/><Field label="Types d’aliment" value={draft.feedLabels} onChangeText={v=>set('feedLabels',v)} maxLength={200}/><Field label="Produits vétérinaires" value={draft.vetProducts} onChangeText={v=>set('vetProducts',v)} placeholder="Un produit par ligne" multiline maxLength={3500}/><Field label="Libellés des dépenses diverses" value={draft.miscLabels} onChangeText={v=>set('miscLabels',v)} placeholder="Un libellé par ligne" multiline maxLength={3500}/><Field label="Préférences" value={draft.notes} onChangeText={v=>set('notes',v)} multiline maxLength={300}/></>}
   {Err}<Action label={editing?'Enregistrer':'Créer la ferme'} onPress={()=>{const id=uid();run(s=>editing?m.updateFarm(s,orgId,farmId,draft):m.createFarm(s,orgId,{id,name:draft.name}),editing?back:()=>go({name:'farm',orgId,farmId:id},{replace:true}));}}/>
  </>;
 }
 if(name==='farm-settings-menu'){
   if(!allowed('farm.settings')&&!allowed('farm.access')&&!partners.canRead(o,state.session))return <Intro title="Paramètres de la ferme indisponibles"/>;
   return <><Intro title="Paramètres de la ferme" kicker={f.name}/>
    {allowed('farm.settings')&&<Tile title="Modifier les paramètres" detail="Nom, listes de saisie et préférences" onPress={()=>orgTarget('farm-settings')}/>}
    {partners.canRead(o,state.session)&&<Tile title="Comptes des partenaires" detail="Capitaux et mouvements de l’entreprise" onPress={()=>go({name:'partners-home',orgId})}/>}
    {allowed('farm.access')&&<Tile title="Accès à la ferme" detail="Personnes autorisées et retrait d’accès" onPress={()=>orgTarget('farm-access')}/>}
   </>;
 }
 if(name==='farm-modules')return <><Intro title="Magasin et pharmacie" kicker={f.name}/>
   <Tile title="Ouvrir le Magasin" detail="Formules, tarifs et achats" onPress={()=>go({name:'module-hub',kind:'feed',orgId,farmId})}/>
   {stock.canRead(state,orgId,farmId,'vet')&&<Tile title="Ouvrir la Pharmacie" detail="Raccourci vers le module séparé" onPress={()=>orgTarget('module-hub',{kind:'vet'})}/>}
   {o.owner===state.session&&o.directoryOnlineUid&&(stock.canRead(state,orgId,farmId,'feed')||stock.canRead(state,orgId,farmId,'vet'))&&<Tile title="Déclarations de stock" detail="Suivi des mouvements transmis à distance" onPress={()=>go({name:'inventory-remote-movements',orgId,farmId,kind:stock.canRead(state,orgId,farmId,'feed')?'feed':'vet',allStock:true})}/>}
   <Tile title="Modules liés" detail="Consulter les liaisons approuvées pour cette ferme" onPress={()=>orgTarget('module-links-available')}/>
 </>;
 if(name==='farm-history')return <><Intro title="Historique des bandes" kicker={f.name}/>
   <Tile title="Archives" detail="Consulter les bandes terminées" onPress={()=>orgTarget('archives')}/>
   {allowed('band.delete')&&<Tile title="Corbeille des bandes" detail="Bandes retirées de l’évolution, restaurables" onPress={()=>orgTarget('band-trash')}/>}
 </>;
 if(name==='farm'||name==='archives'){
   const archived=name==='archives',list=f.bands.filter(x=>!!x.archived===archived&&m.canBand(o,state.session,f,x));
   return <><Intro title={archived?'Archives':f.name} kicker={archived?f.name:o.name} caption={archived?'Bandes terminées en lecture seule.':'Choisissez la bande à consulter.'}/>
    {!archived&&<Section>Bandes en cours</Section>}
    {list.length?list.map(x=><Tile key={x.id} title={x.name} detail={archived?'Bande terminée':'Jour '+x.day+' · '+x.type} onPress={()=>orgTarget('band',{bandId:x.id})}/>):<Text style={ui.muted}>{archived?'Aucune bande archivée.':'Aucune bande en cours accessible.'}</Text>}
    {!archived&&<>{allowed('band.create')&&<Action label="＋ Nouvelle bande" onPress={()=>orgTarget('create-band')}/>}
    <Tile title={stock.canRead(state,orgId,farmId,'vet')?'Magasin et pharmacie':'Magasin et modules liés'} detail="Accéder aux modules de cette ferme" onPress={()=>orgTarget('farm-modules')}/>
    <Tile title="Historique des bandes" detail={allowed('band.delete')?'Archives et corbeille':'Bandes terminées'} onPress={()=>orgTarget('farm-history')}/></>}
   </>;
 }
 if(name==='farm-access'){
   if(!allowed('farm.access'))return <Intro title="Accès à la ferme indisponible"/>;
   return <><Intro title="Accès à la ferme" kicker={f.name} caption="Retirer un accès ici ne retire pas la personne de l’entreprise."/>
    {o.members.filter(x=>x.active&&m.canFarm(o,x.id,f)).map(x=><View style={ui.box} key={x.id}><Text style={ui.tileTitle}>{x.name}</Text>
     <Text style={ui.muted}>{x.id===o.owner?'Propriétaire':o.roles.find(r=>r.id===x.role)?.label}</Text>{x.id!==o.owner&&<Action compact mode="danger" label="Retirer l’accès à cette ferme" onPress={()=>Alert.alert('Retirer l’accès ?',x.name+' garde ses autres accès.',[{text:'Annuler',style:'cancel'},{text:'Retirer',style:'destructive',onPress:()=>run(s=>m.revokeFarm(s,orgId,farmId,x.id))}])}/>}</View>)}{Err}
   </>;
 }
 if(name==='create-band'){
   if(!allowed('band.create'))return <Intro title="Action non autorisée"/>;
   return <><Intro title="Nouvelle bande" kicker={f.name}/>
    <Field label="Nom de la bande" value={draft.name} onChangeText={v=>set('name',v)} maxLength={70}/>
    <Field label="Date d’arrivée (AAAA-MM-JJ)" value={draft.arrivalDate} onChangeText={v=>set('arrivalDate',v)} maxLength={10}/>
    <Field label="Nombre de sujets reçus" value={draft.received} keyboardType="number-pad" onChangeText={v=>set('received',v.replace(/\D/g,''))} maxLength={9}/>
    <Field label="Type de poussins" value={draft.type} onChangeText={v=>set('type',v)} maxLength={70}/>
    {mayGrant(o,state.session,f)&&picker()}
    {Err}<Action label={bandSaving?'Création en cours…':'Créer la bande'} disabled={bandSaving} onPress={createBandWithMembers}/>
   </>;
 }
 if(name==='band-access'){
  if(!mayGrant(o,state.session,f)||!b||b.archived)return <Intro title="Accès à la bande indisponible"/>;
  return <><Intro title="Membres autorisés" kicker={b.name} caption="Ajoutez des membres ayant déjà accès à la ferme. Les droits de chacun sont conservés."/>
   {route.grantError&&!error&&b.pendingBandMembers?.ids?.length?<Text accessibilityRole="alert" style={ui.error}>{route.grantError}</Text>:null}
   {b.pendingBandMembers?.ids?.length?<Text style={ui.note}>{b.pendingBandMembers.ids.length} accès distant(s) en attente de confirmation. La bande est déjà créée ; ne la recréez pas.</Text>:null}
   {picker()}{Err}{Notice}<Action label={bandSaving?'Attribution en cours…':'Enregistrer les accès'} disabled={bandSaving||(!localMemberIds.length&&!remoteMemberIds.length)} onPress={saveBandMembers}/>
   {!remoteMemberIds.length&&b.pendingBandMembers?.ids?.length?<Action mode="outline" disabled={bandSaving} label="Abandonner les accès en attente" onPress={()=>Alert.alert('Abandonner ces demandes d’accès ?', 'Cela ne retirera aucun accès déjà confirmé en ligne.',[{text:'Retour',style:'cancel'},{text:'Abandonner',onPress:()=>run(s=>m.setPendingBandMembers(s,orgId,farmId,bandId,o.directoryOnlineUid,[]),returnBand)}])}/>:null}
   <Action mode="quiet" disabled={bandSaving} label="Retour à la bande" onPress={returnBand}/></>;
 }
 if(name==='band-trash'){
  if(!allowed('band.delete'))return <Intro title="Corbeille indisponible"/>;
  const rows=m.trashEntries(o,state.session,f);
  return <><Intro title="Corbeille des bandes" kicker={f.name} caption="Ces bandes ne figurent plus dans l’évolution, les résultats cumulés ni les prévisions."/>
    {!rows.length&&<Text style={ui.muted}>Aucune bande dans la corbeille.</Text>}
    {rows.map(t=><View key={t.band.id} style={ui.box}><Text style={ui.tileTitle}>{t.band.name}</Text><Text style={ui.muted}>Retirée le {t.deletedAt.slice(0,10)} · {t.band.archived?'Terminée':'En cours'}</Text>
     <Action compact label="Restaurer la bande" mode="outline" onPress={()=>Alert.alert('Restaurer la bande ?',t.band.name+' réapparaîtra dans son état précédent.',[{text:'Annuler',style:'cancel'},{text:'Restaurer',onPress:()=>run(s=>m.restoreBand(s,orgId,farmId,t.band.id))}])}/></View>)}{Err}</>;
 }
 if(name==='band-delete'){
  if(!m.canTrashBand(o,state.session,f,b))return <Intro title="Suppression non autorisée"/>;
  return <><Intro title="Supprimer la bande" kicker={f.name+' / '+b.name} caption="La bande sera placée dans la corbeille, à l’écart des archives et de l’évolution."/>
   <Text style={ui.note}>Les rapports, ventes et dépenses de cette bande sont conservés pour restauration. Les mouvements physiques de stock existants ne sont pas annulés automatiquement : vérifiez le stock séparément si nécessaire.</Text>
   <Field label={'Recopiez le nom : '+b.name} value={draft.text} maxLength={70} onChangeText={v=>set('text',v)}/>
   {Err}<Action label="Placer dans la corbeille" mode="danger" disabled={draft.text!==b.name} onPress={()=>run(s=>m.trashBand(s,orgId,farmId,bandId,draft.text,new Date().toISOString()),()=>{back();back();})}/>
   <Action label="Annuler" mode="outline" onPress={back}/></>;
 }
 if(name==='band'){
  const n=new Intl.NumberFormat('fr-FR'),result=balance(b),pendingPrice=journal(b).some(e=>e.amount===null);
  const day=today(),canWrite=right=>!b.archived&&day>=b.arrivalDate&&allowed(right);
  const activities=[['band.reports','Rapports','Saisir ou revoir une période','reports'],['band.sales','Ventes','Saisir ou consulter les ventes','sales'],['band.expenses','Dépenses','Chauffage, divers, produits vétérinaires, aliment','expenses'],['band.result','Résultat','Consulter le bilan de la bande','result'],['band.manage','Paramètres de la bande','Formule alimentaire et réglages','band-settings']];
  return <><Text style={ui.kicker}>{o.name} / {f.name}</Text><View style={[ui.box,{backgroundColor:colors.soft,gap:4}]}><Text style={ui.title}>{b.name} <Text style={ui.muted}>({n.format(b.received)} sujets)</Text></Text><Text style={ui.muted}>Arrivée le {date(b.arrivalDate)}</Text>{b.archived&&<Text style={ui.badge}>Archivée · Lecture seule</Text>}</View>
   {(canWrite('band.reports.write')||canWrite('band.sales.write'))&&<View style={ui.row}>
   {canWrite('band.reports.write')&&<View style={{flex:1,minWidth:138}}><Action label="Rapport du jour" onPress={()=>orgTarget('report-day',{date:day})}/></View>}
   {canWrite('band.sales.write')&&<View style={{flex:1,minWidth:138}}><Action mode="outline" label="Vente du jour" onPress={()=>orgTarget('sales-edit',{saleDate:day})}/></View>}
   </View>}
   <Section>Indicateurs actuels</Section>
   {b.live<0&&<Text style={ui.note}>Écart de stock : {n.format(-b.live)} sujet(s) à vérifier. Déclarations conservées.</Text>}{[ [['Quantité actuelle',n.format(b.live)+' sujets'],['Mortalité',n.format(b.deaths)+' sujets']], [['Aliment consommé',n.format(b.sacks)+' sacs'],['Poulets consommés',n.format(b.consumed)+' sujets']] ].map((pair,i)=><View key={i} style={ui.pair}>{pair.map(([key,value])=><View key={key} style={[ui.box,ui.metric]}><Text style={ui.muted}>{key}</Text><Text style={ui.metricVal}>{value}</Text></View>)}</View>)}
   <View style={ui.box}>{[['Charges totales',fc(totalCharges(b))],['Ventes à ce jour',fc(effectiveAmount(b,'sales'))],[result>=0?'Bénéfice '+(b.archived&&!pendingPrice&&b.live>=0?'final':'provisoire'):'Perte '+(b.archived&&!pendingPrice&&b.live>=0?'finale':'provisoire'),(result>0?'+':'')+fc(result)]].map(([key,value],i)=><View key={key} style={[ui.moneyRow,i>0&&{borderTopWidth:1,borderTopColor:colors.line}]}><Text style={ui.muted}>{key}</Text><Text style={ui.metricVal}>{value}</Text></View>)}</View>
   {mayGrant(o,state.session,f)&&!b.archived&&<Tile title="Membres autorisés" detail={b.pendingBandMembers?.ids?.length?b.pendingBandMembers.ids.length+' accès en attente · Réessayer':'Ajouter des membres à cette bande'} onPress={()=>orgTarget('band-access')}/>}
   <Section>Activités de la bande</Section>
   {activities.filter(([right])=>allowed(right)).map(([right,title,detail,target],i)=><Tile key={target} title={title} detail={detail} tint={i===0} onPress={()=>orgTarget(target)}/>)}
   {allowed('band.manage')&&!b.archived&&<View style={ui.cluster}><Action label="Terminer et archiver la bande" mode="danger" onPress={()=>Alert.alert('Terminer et archiver la bande ?',b.name+' restera consultable en lecture seule.',[{text:'Annuler',style:'cancel'},{text:'Archiver',style:'destructive',onPress:()=>run(s=>m.archiveBand(s,orgId,farmId,bandId,new Date().toISOString()))}])}/></View>}
   {m.canTrashBand(o,state.session,f,b)&&<Action label="Supprimer la bande" mode="danger" onPress={()=>orgTarget('band-delete')}/>} {Err}
  </>;
 }
 return <Intro title="Écran non disponible dans cette version locale" caption="Le parcours lié à cette activité n’est pas encore raccordé."/>;
}
