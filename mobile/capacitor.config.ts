import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aetherpaint.app',
  appName: 'AetherPaint',
  webDir: '../frontend/dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#121110',
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'http',
    cleartext: true,
  },
};

export default config;
