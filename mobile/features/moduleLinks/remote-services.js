import {cloudServices} from '../cloudBackup/services';
const {createRemoteLinks}=require('./remote.cjs');
export const remoteLinksEnabled=process.env.EXPO_PUBLIC_FRAMMANAGER_REMOTE_LINKS==='true';
let api=null;
if(remoteLinksEnabled&&cloudServices?.auth&&process.env.EXPO_PUBLIC_FRAMMANAGER_WORKSPACE_API_ORIGIN){
 try{api=createRemoteLinks({origin:process.env.EXPO_PUBLIC_FRAMMANAGER_WORKSPACE_API_ORIGIN,auth:cloudServices.auth});}catch{}
}
export const remoteLinks=api;
