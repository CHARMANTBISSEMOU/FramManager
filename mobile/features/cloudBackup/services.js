import {Platform} from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import * as SecureStore from 'expo-secure-store';
import {vetPhotoStage} from '../reports/vet-photo-files';
const {createFirebaseAuth}=require('../access/firebase-auth.cjs');
const {createFirestoreBackup}=require('./firestore.cjs');
const {createPublicDirectory}=require('../publicDirectory/transport.cjs');
const {createJoinRequests}=require('../publicDirectory/join.cjs');
const {createSharedRecords}=require('../sharedWorkspace/records.cjs');
const {createOfflineWorkspace}=require('../sharedWorkspace/offline.cjs');
const {createContextChat}=require('../companyChat/context-transport.cjs');
const {createBackupSync}=require('./sync.cjs');
const {createActivityReporting}=require('./admin-activity.cjs');
const {createLocalSyncDiagnostics}=require('./local-diagnostics.cjs');
const {createDiagnosticsTransport,createDiagnosticDelivery}=require('./diagnostics-transport.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const apiKey=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY;
function configure(){
 if(!projectId||!apiKey)return null;
 const qa=process.env.EXPO_PUBLIC_FRAMMANAGER_QA_BUILD==='1';
 const emu=process.env.EXPO_PUBLIC_FRAMMANAGER_QA_EMULATOR==='1';
 if(qa?projectId!==(emu?'demo-frammanager':'frammanager-recette-android'):(projectId==='frammanager-recette-android'||projectId==='demo-frammanager'||emu))return null;
 try{
  const sessionKey='frammanager.firebase.session.'+projectId;
  const sessionStore=['android','ios'].includes(Platform.OS)?{
   read:()=>SecureStore.getItemAsync(sessionKey),
   write:value=>SecureStore.setItemAsync(sessionKey,value),
   clear:()=>SecureStore.deleteItemAsync(sessionKey)
  }:undefined;
  const authOptions=emu?{emulatorOrigin:'http://10.0.2.2:9099'}:{};
  const firestoreOptions=emu?{emulatorOrigin:'http://10.0.2.2:8080'}:{};
  const auth=createFirebaseAuth({projectId,apiKey,sessionStore,...authOptions});
  const backup=createFirestoreBackup({projectId,auth,...firestoreOptions});
  const publicDirectory=createPublicDirectory({projectId,auth,...firestoreOptions});
  const joinRequests=createJoinRequests({projectId,auth,...firestoreOptions});
  const sharedRecords=createSharedRecords({projectId,auth,...firestoreOptions,prepareLocalPhoto:vetPhotoStage.prepare});
  const memberOffline=createOfflineWorkspace({storage:Storage,auth,join:joinRequests,records:sharedRecords,namespace:projectId});
  const contextChat=createContextChat({projectId,auth,...firestoreOptions});
  const syncDiagnostics=createLocalSyncDiagnostics({getIdentity:()=>{const u=auth.getCurrentUser();return u?u.uid+':'+auth.getSessionVersion():null;}});
  const diagnosticDelivery=process.env.EXPO_PUBLIC_FRAMMANAGER_SYNC_DIAGNOSTICS==='true'?createDiagnosticDelivery({auth,transport:createDiagnosticsTransport({projectId,auth})}):null;
  const activityReporting=process.env.EXPO_PUBLIC_FRAMMANAGER_SYNC_DIAGNOSTICS==='true'?createActivityReporting({projectId,auth}):null;
  auth.subscribe(()=>{syncDiagnostics.refresh();diagnosticDelivery?.refresh();activityReporting?.refresh();});
  const onDiagnostic=row=>{syncDiagnostics.add(row);if(diagnosticDelivery?.add(row))diagnosticDelivery.flush();};
  return {auth,backup,publicDirectory,joinRequests,sharedRecords,memberOffline,contextChat,syncDiagnostics,diagnosticDelivery,activityReporting,sync:createBackupSync({auth,backup,publicDirectory,onDiagnostic,onVerified:()=>diagnosticDelivery?.resolved()})};
 }catch{return null;}
}
export const cloudServices=configure();
