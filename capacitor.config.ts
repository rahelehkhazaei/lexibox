import type { CapacitorConfig } from '@capacitor/cli';

export default {
  appId: 'com.lexibox.app',
  appName: 'LexiBox',
  webDir: 'dist',
  android: { adjustMarginsForEdgeToEdge: 'force' },
} satisfies CapacitorConfig;
