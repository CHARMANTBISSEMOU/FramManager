import {cloudServices} from '../cloudBackup/services';
const {createSupportApi}=require('./support.cjs');
const projectId=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
export const supportAuth=cloudServices?.auth??null;
function configure(){
 if(process.env.EXPO_PUBLIC_FRAMMANAGER_SUPPORT_ENABLED!=='true'||!supportAuth||!projectId)return null;
 try{return createSupportApi({projectId,auth:supportAuth});}catch{return null;}
}
export const supportApi=configure();
