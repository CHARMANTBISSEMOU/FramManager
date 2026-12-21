const {createFirebaseAuth}=require('../access/firebase-auth.cjs');
const {createFirestoreBackup}=require('./firestore.cjs');
const {createBackupSync}=require('./sync.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const apiKey=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY;
function configure(){
 if(!projectId||!apiKey)return null;
 try{
  const auth=createFirebaseAuth({projectId,apiKey});
  const backup=createFirestoreBackup({projectId,auth});
  return {auth,backup,sync:createBackupSync({auth,backup})};
 }catch{return null;}
}
export const cloudServices=configure();
