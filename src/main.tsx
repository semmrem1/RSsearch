import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/geist'
import './index.css';
import App from './App.tsx';
import { leistenfarbe } from './lib/thema';

leistenfarbe();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', leistenfarbe);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

// PWA: Service Worker nur im Produktions-Build
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* ohne Offline-Modus weiter */ });
  });
}
