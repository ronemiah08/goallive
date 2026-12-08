const config = {
  appId: 'com.goallive.app',
  appName: 'GoalLive',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    cleartext: true,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0A0B10',
    },
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#0A0B10',
    },
  },
};

export default config;
