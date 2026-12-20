const projectId = process.env.FRAMMANAGER_EAS_PROJECT_ID ?? 'f957f71d-5e77-45dc-aaba-b529afd2ac04';
if (projectId && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(projectId)) {
  throw new Error('FRAMMANAGER_EAS_PROJECT_ID doit être l’identifiant du nouveau projet Expo.');
}

module.exports = {
  expo: {
    name: 'FaremManager', slug: 'frammanager-v2', owner: 'charmantbissemou', version: '1.0.3', icon: './assets/faremmanager-approved.png',
    orientation: 'portrait',
    plugins: ['expo-sqlite', ['expo-image-picker', { microphonePermission: false }], 'expo-sharing', './features/extensions/withAndroidGuideVoice.cjs'],
    android: { icon: './assets/faremmanager-approved.png', package: 'com.charmantbissemou.frammanagerv2', versionCode: 4 },
    ios: { bundleIdentifier: 'com.charmantbissemou.frammanagerv2' },
    ...(projectId && {
      runtimeVersion: { policy: 'fingerprint' },
      updates: { url: 'https://u.expo.dev/' + projectId, checkAutomatically: 'NEVER', fallbackToCacheTimeout: 0 },
      extra: { eas: { projectId } },
    }),
  },
};
