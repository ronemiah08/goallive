const liveServerUrl = process.env.CAPACITOR_SERVER_URL || '';

const config = {
  appId: 'com.goallive.app',
  appName: 'GoalLive',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    ...(liveServerUrl ? { url: liveServerUrl } : {}),
    androidScheme: 'https',
    iosScheme: 'https',
    cleartext: true,
    allowNavigation: ['*'],
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#0B1220',
    adjustMarginsForEdgeToEdge: 'auto',
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#0B1220',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B1220',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#0B1220',
      androidScaleType: 'CENTER_CROP',
    },
  },
};

export default config;
