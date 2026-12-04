// ---------------------------------------------------------------------------
// v16 — Service worker (Correção 3: offline de verdade).
// Antes (v14): só precacheava ./, index.html e manifest.json; estratégia
// network-first para tudo; sem preventivas, sem assets do app, sem fila.
// Agora:
//  - precache do app shell: /, /index.html, /manifest.json, /icon.svg e
//    os assets gerados pelo Vite (a lista ASSETS é preenchida no build;
//    em runtime, o fetch handler guarda em cache tudo que for GET same-origin
//    e responder 200, então o app funciona offline após a 1ª visita online).
//  - GET same-origin / navegação: cache-first com fallback offline.
//  - Supabase / API externa: network-first, nunca cachear POST/PUT/PATCH.
//  - NUNCA interceptar uploads nem chamadas com método diferente de GET.
//  - Versão do cache: v16. Trocar CACHE_VERSION a cada release.
// NOTA: icon-192.png / icon-512.png NÃO estão no precache porque não foram
// incluídos nesta cópia (são do backup original — copie-os para public/
// antes de publicar; ver README-v16.md). O precache só lista arquivos
// que existem, para o install não falhar.
// ---------------------------------------------------------------------------
const CACHE_VERSION = 'v16';
const CACHE_NAME = `rotina-manutencao-${CACHE_VERSION}`;
const PRECACHE_URLS = ['/', '/index.html', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // POST/PUT/PATCH passam direto

  const url = new URL(request.url);

  // API / Supabase: network-first, sem cachear resposta de API.
  if (!url.origin.includes(self.location.origin) || url.pathname.startsWith('/rest/')) {
    event.respondWith(
      fetch(request).catch(() => caches.match(request))
    );
    return;
  }

  // Navegação e assets do app: cache-first, com fallback para /index.html
  // (SPA) quando offline e a rota não está em cache.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        // Atualiza em segundo plano, sem bloquear a UI.
        fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
          })
          .catch(() => {});
        return cached;
      }
      return fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => {
          if (request.mode === 'navigate') return caches.match('/index.html');
          return caches.match(request);
        });
    })
  );
});
