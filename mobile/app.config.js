const qaBuild=process.env.FRAMMANAGER_QA_BUILD==='1';
const qaProject='frammanager-recette-android';
const qaEmulator=process.env.EXPO_PUBLIC_FRAMMANAGER_QA_EMULATOR==='1';
const qaOta=process.env.FRAMMANAGER_QA_OTA==='1';
if(qaOta&&(!qaBuild||!qaEmulator||process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID!=='demo-frammanager'||process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY!=='fake-only-emulator'))throw Error('La recette OTA doit rester sur émulateur et Firebase demo.');
const expectedQaProject=qaEmulator?'demo-frammanager':qaProject;
const clientProject=process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID;
const clientQa=process.env.EXPO_PUBLIC_FRAMMANAGER_QA_BUILD==='1';
if(qaBuild!==clientQa||qaBuild&&(clientProject!==expectedQaProject||!process.env.EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY)||!qaBuild&&(clientProject===qaProject||clientProject==='demo-frammanager'||qaEmulator))
 throw new Error('La configuration de recette doit être explicitement isolée du projet de production.');
if(qaBuild&&process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE==='1')throw new Error('Push de production interdit dans la recette.');
const projectId = qaBuild?null:(process.env.FRAMMANAGER_EAS_PROJECT_ID ?? 'f957f71d-5e77-45dc-aaba-b529afd2ac04');
if (projectId && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(projectId)) {
  throw new Error('FRAMMANAGER_EAS_PROJECT_ID doit être l’identifiant du nouveau projet Expo.');
}

const packageName=qaBuild?'com.charmantbissemou.frammanagerrecette':'com.charmantbissemou.frammanagerv2';
const nativePush=process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE==='1';
const googleServicesFile=process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE;
if(nativePush){
  let config;
  try{config=JSON.parse(require('node:fs').readFileSync(googleServicesFile,'utf8'));}
  catch{throw new Error('Fichier Firebase Android non fourni ou illisible pour le build avec notifications.');}
  if(config?.project_info?.project_id!=='frammanager-565e6'||
    String(config?.project_info?.project_number)!=='1063857274269'||
    config.type==='service_account'||config.private_key||!Array.isArray(config.client)||
    !config.client.some(x=>x?.client_info?.android_client_info?.package_name===packageName&&
      x?.client_info?.mobilesdk_app_id==='1:1063857274269:android:3efb38e2d65df0b4cbc374'&&
      Array.isArray(x.api_key)&&x.api_key.some(k=>typeof k?.current_key==='string'&&k.current_key.length>10)))
    throw new Error('Le fichier Firebase Android ne correspond pas à FramManager V2.');
}

module.exports = {
  expo: {
    name: qaBuild?'FramManager Recette':'FramManager', slug: qaBuild?'frammanager-recette-android':'frammanager-v2', owner: 'charmantbissemou', version: '1.0.7', icon: './assets/faremmanager-approved.png',
    orientation: 'portrait',
    plugins: ['expo-sqlite','expo-secure-store', ['expo-image-picker', { microphonePermission: false }], 'expo-sharing', ['expo-audio', {microphonePermission:false,recordAudioAndroid:false,enableBackgroundPlayback:false,enableBackgroundRecording:false}],...(nativePush?[['expo-notifications',{defaultChannel:'organisation-alerts'}]]:[])],
    android: { icon: './assets/faremmanager-approved.png', package: packageName, versionCode: qaBuild?1:8, ...(nativePush?{googleServicesFile}:{}), blockedPermissions:['android.permission.RECORD_AUDIO'] },
    ios: { bundleIdentifier: packageName },
    ...(qaBuild?{updates:qaOta?{enabled:true,url:'http://127.0.0.1:8765/manifest',checkAutomatically:'NEVER',fallbackToCacheTimeout:0}:{enabled:false},...(qaOta?{runtimeVersion:'frammanager-ota-qa-1.0.7'}:{}),extra:{frammanagerQa:true}}:{}),
    ...(projectId && {
      runtimeVersion: { policy: 'fingerprint' },
      updates: { url: 'https://u.expo.dev/' + projectId, checkAutomatically: 'NEVER', fallbackToCacheTimeout: 0 },
      extra: { eas: { projectId }, ...(nativePush?{frammanagerAndroidPushReady:true}:{}) },
    }),
  },
};
