import {Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';
const {createFirebaseAuth}=require('../access/firebase-auth.cjs');
const {createFirestoreBackup}=require('./firestore.cjs');
const {createPublicDirectory}=require('../publicDirectory/transport.cjs');
const {createJoinRequests}=require('../publicDirectory/join.cjs');
const {createBackupSync}=require('./sync.cjs');
const {createActivityReporting}=require('./admin-activity.cjs');
const {createLocalSyncDiagnostics}=require('./local-diagnostics.cjs');
const {createDiagnosticsTransport,createDiagnosticDelivery}=require('./diagnostics-transport.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const apiKey=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY;
function configure(){
 if(!projectId||!apiKey)return null;
 try{
  const sessionKey='frammanager.firebase.session.'+projectId;
  const sessionStore=['android','ios'].includes(Platform.OS)?{
   read:()=>SecureStore.getItemAsync(sessionKey),
   write:value=>SecureStore.setItemAsync(sessionKey,value),
   clear:()=>SecureStore.deleteItemAsync(sessionKey)
  }:undefined;
  const auth=createFirebaseAuth({projectId,apiKey,sessionStore});
  const backup=createFirestoreBackup({projectId,auth});
  const publicDirectory=createPublicDirectory({projectId,auth});
  const joinRequests=createJoinRequests({projectId,auth});
  const syncDiagnostics=createLocalSyncDiagnostics({getIdentity:()=>{const u=auth.getCurrentUser();return u?u.uid+':'+auth.getSessionVersion():null;}});
  const diagnosticDelivery=process.env.EXPO_PUBLIC_FRAMMANAGER_SYNC_DIAGNOSTICS==='true'?createDiagnosticDelivery({auth,transport:createDiagnosticsTransport({projectId,auth})}):null;
  const activityReporting=process.env.EXPO_PUBLIC_FRAMMANAGER_SYNC_DIAGNOSTICS==='true'?createActivityReporting({projectId,auth}):null;
  auth.subscribe(()=>{syncDiagnostics.refresh();diagnosticDelivery?.refresh();activityReporting?.refresh();});
  const onDiagnostic=row=>{syncDiagnostics.add(row);if(diagnosticDelivery?.add(row))diagnosticDelivery.flush();};
  return {auth,backup,publicDirectory,joinRequests,syncDiagnostics,diagnosticDelivery,activityReporting,sync:createBackupSync({auth,backup,publicDirectory,onDiagnostic,onVerified:()=>diagnosticDelivery?.resolved()})};
 }catch{return null;}
}
export const cloudServices=configure();
