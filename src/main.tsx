import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initNativeRuntime } from './lib/nativeRuntime';

// Initialize native Capacitor APK, PWA standalone, safe-area & API routing bridge before React mounts
initNativeRuntime();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(<App />);
