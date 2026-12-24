const projectId = process.env.FRAMMANAGER_EAS_PROJECT_ID ?? 'f957f71d-5e77-45dc-aaba-b529afd2ac04';
if (projectId && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(projectId)) {
  throw new Error('FRAMMANAGER_EAS_PROJECT_ID doit être l’identifiant du nouveau projet Expo.');
}

const packageName='com.charmantbissemou.frammanagerv2';
const nativePush=process.env.FRAMMANAGER_ENABLE_ANDROID_PUSH_NATIVE==='1';
const googleServicesFile=process.env.FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE;
if(nativePush){
  let config;
  try{config=JSON.parse(require('node:fs').readFileSync(googleServicesFile,'utf8'));}
  catch{throw new Error('Fichier Firebase Android non fourni ou illisible pour le build avec notifications.');}
  if(config?.project_info?.project_id!=='frammanager-565e6'||!Array.isArray(config.client)||
    !config.client.some(x=>x?.client_info?.android_client_info?.package_name===packageName))
    throw new Error('Le fichier Firebase Android ne correspond pas à FramManager V2.');
}

module.exports = {
  expo: {
    name: 'FramManager', slug: 'frammanager-v2', owner: 'charmantbissemou', version: '1.0.6', icon: './assets/faremmanager-approved.png',
    orientation: 'portrait',
    plugins: ['expo-sqlite','expo-secure-store', ['expo-image-picker', { microphonePermission: false }], 'expo-sharing', ['expo-audio', {microphonePermission:false,recordAudioAndroid:false,enableBackgroundPlayback:false,enableBackgroundRecording:false}],...(nativePush?[['expo-notifications',{defaultChannel:'organisation-alerts'}]]:[])],
    android: { icon: './assets/faremmanager-approved.png', package: packageName, versionCode: 7, ...(nativePush?{googleServicesFile}:{}), blockedPermissions:['android.permission.RECORD_AUDIO'] },
    ios: { bundleIdentifier: 'com.charmantbissemou.frammanagerv2' },
    ...(projectId && {
      runtimeVersion: { policy: 'fingerprint' },
      updates: { url: 'https://u.expo.dev/' + projectId, checkAutomatically: 'NEVER', fallbackToCacheTimeout: 0 },
      extra: { eas: { projectId }, ...(nativePush?{frammanagerAndroidPushReady:true}:{}) },
    }),
  },
};
