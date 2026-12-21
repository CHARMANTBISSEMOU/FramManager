// Loaded only after checking the explicit native/remote configuration. This
// keeps unsupported clients (including Expo Go) on the non-push path.
export function loadExpoNotifications(){
 try{
  const adapter=require('expo-notifications');
  if(['getPermissionsAsync','requestPermissionsAsync','getExpoPushTokenAsync',
    'setNotificationChannelAsync','addNotificationResponseReceivedListener','addPushTokenListener',
    'getLastNotificationResponseAsync'].every(k=>typeof adapter[k]==='function'))return adapter;
 }catch{}
 return null;
}
