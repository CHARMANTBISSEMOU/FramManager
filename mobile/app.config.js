const projectId = process.env.FRAMMANAGER_EAS_PROJECT_ID ?? 'f957f71d-5e77-45dc-aaba-b529afd2ac04';
if (projectId && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(projectId)) {
  throw new Error('FRAMMANAGER_EAS_PROJECT_ID doit être l’identifiant du nouveau projet Expo.');
}

const recovery = process.env.FRAMMANAGER_RECOVERY_APK === '1';

module.exports = {
  expo: {
    name: recovery ? 'FramManager' : 'FaremManager', slug: 'frammanager-v2', owner: 'charmantbissemou', version: recovery ? '1.0.4' : '1.0.3', icon: './assets/faremmanager-approved.png',
    orientation: 'portrait',
    plugins: ['expo-sqlite', ['expo-image-picker', { microphonePermission: false }], 'expo-sharing'],
    android: { icon: './assets/faremmanager-approved.png', package: 'com.charmantbissemou.frammanagerv2', versionCode: recovery ? 5 : 4 },
    ios: { bundleIdentifier: 'com.charmantbissemou.frammanagerv2' },
    ...(projectId && {
      runtimeVersion: { policy: 'fingerprint' },
      updates: { url: 'https://u.expo.dev/' + projectId, checkAutomatically: 'NEVER', fallbackToCacheTimeout: 0 },
      extra: { eas: { projectId } },
    }),
  },
};
