const {createFirebaseAuth}=require('../access/firebase-auth.cjs');
const {createFirestoreBackup}=require('./firestore.cjs');
const {createBackupSync}=require('./sync.cjs');
const {createLocalSyncDiagnostics}=require('./local-diagnostics.cjs');
const {createDiagnosticsTransport,createDiagnosticDelivery}=require('./diagnostics-transport.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const apiKey=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY;
function configure(){
 if(!projectId||!apiKey)return null;
 try{
  const auth=createFirebaseAuth({projectId,apiKey});
  const backup=createFirestoreBackup({projectId,auth});
  const syncDiagnostics=createLocalSyncDiagnostics({getIdentity:()=>{const u=auth.getCurrentUser();return u?u.uid+':'+auth.getSessionVersion():null;}});
  const diagnosticDelivery=process.env.EXPO_PUBLIC_FRAMMANAGER_SYNC_DIAGNOSTICS==='true'?createDiagnosticDelivery({auth,transport:createDiagnosticsTransport({projectId,auth})}):null;
  auth.subscribe(()=>{syncDiagnostics.refresh();diagnosticDelivery?.refresh();});
  const onDiagnostic=row=>{syncDiagnostics.add(row);if(diagnosticDelivery?.add(row))diagnosticDelivery.flush();};
  return {auth,backup,syncDiagnostics,diagnosticDelivery,sync:createBackupSync({auth,backup,onDiagnostic,onVerified:()=>diagnosticDelivery?.resolved()})};
 }catch{return null;}
}
export const cloudServices=configure();
