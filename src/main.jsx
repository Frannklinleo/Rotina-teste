import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { processOfflineQueue } from './lib/offlineQueue.js';
import { supaUpsertRegistro, supaRegistrarAnomalia, supaAtualizarAnomalia } from './lib/supabase.js';
import { DEMO_MODE } from './config.js';

// v15: entrada Vite (sem Babel-standalone). O App é o MaintenanceApp do v14,
// migrado para módulo JSX.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Service worker v16 (offline de verdade — ver public/sw.js).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.update())
      .catch(() => {});
  });
}

// Sincroniza a fila offline quando a rede volta (Correção 3).
async function sincronizarFila() {
  // v16-homologacao — modo demonstração: não há servidor para onde enviar;
  // a fila fica vazia (nada é enfileirado em demo) e nada é tentado.
  if (DEMO_MODE) return;
  try {
    await processOfflineQueue({
      registro: (payload) => supaUpsertRegistro(payload),
      anomalia: (payload) => supaRegistrarAnomalia(payload),
      anomalia_update: (payload) => supaAtualizarAnomalia(payload.id, payload.patch),
    });
  } catch (e) {
    console.warn('[offline] sincronização falhou:', e);
  }
}
window.addEventListener('online', sincronizarFila);
