const CACHE_NAME = 'open-tennis-v93-carga-inicio';

const CORE_ASSETS = [
  './',
  './index.html',
  './partidos.html',
  './tablas.html',
  './eventos.html',
  './torneo.html',
  './competencia.html',
  './resultados-2025.html',
  './reglas.html',
  './reglas-2027.html',
  './marcador.html',
  './assets/css/app.css',
  './assets/css/desktop.css',
  './assets/css/scoreboard.css',
  './assets/js/app.js',
  './assets/js/config.js',
  './assets/js/data-cache.js',
  './assets/js/data-model.js',
  './assets/js/pwa-install.js',
  './assets/js/personalization.js',
  './assets/js/season-events.js',
  './assets/js/club-events.js',
  './assets/js/events-page.js',
  './assets/js/season-platform.js',
  './assets/js/player-identities.js',
  './data/resultados-2025.json',
  './data/incidencias-2026.json',
  './data/actividades-2026.json',
  './assets/events/interclub-facutenis-2026.png',
  './assets/events/logo-facutenis.png',
  './assets/img/logo-open-tennis.png',
  './assets/icons/icon-192.png?v=2',
  './assets/icons/icon-512.png?v=2',
  './assets/icons/icon-maskable-192.png?v=2',
  './assets/icons/icon-maskable-512.png?v=2',
  './assets/icons/apple-touch-icon.png',
  './manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key !== CACHE_NAME)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  // Las sesiones y los regresos de Google se procesan sin guardar una copia local.
  if (request.headers.has('authorization') || url.pathname.startsWith('/auth/v1/') ||
      url.pathname.startsWith('/functions/v1/reservas-piloto') || url.searchParams.get('reservas') === 'volver') return;

  if (request.method !== 'GET') {
    return;
  }

  const isPublishedSheet =
    url.hostname === 'docs.google.com' &&
    url.pathname.startsWith('/spreadsheets/d/e/');

  const isCriticalAppAsset =
    url.origin === self.location.origin &&
    (request.mode === 'navigate' || /\.(?:html|m?js|css|json)$/.test(url.pathname));

  // La red sigue siendo prioritaria. El respaldo se guarda mientras el
  // navegador procesa la respuesta, sin retener el documento completo.
  if (isPublishedSheet || isCriticalAppAsset) {
    const cachePromise = caches.open(CACHE_NAME);
    const network = isCriticalAppAsset ? fetch(request, { cache: 'no-store' }) : fetch(request);
    event.waitUntil(network.then(response => {
      if (response.ok || response.type === 'opaque') {
        const copy = response.clone();
        return cachePromise.then(cache => cache.put(request, copy));
      }
    }).catch(() => {}));

    event.respondWith(network.catch(async error => {
      const cache = await cachePromise;
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      throw error;
    }));
    return;
  }

  const cachePromise = caches.open(CACHE_NAME);
  const cachedPromise = cachePromise.then(cache =>
    cache.match(request, { ignoreSearch: url.origin === self.location.origin })
  );
  const networkPromise = cachePromise.then(cache =>
    fetch(request).then(async response => {
      if (response.ok || response.type === 'opaque') {
        await cache.put(request, response.clone());
      }
      return response;
    })
  );

  event.waitUntil(networkPromise.catch(() => null));
  event.respondWith(cachedPromise.then(async cached => {

    if (cached) {
      return cached;
    }

    try {
      return await networkPromise;
    } catch (error) {
      if (request.mode === 'navigate') {
        const cache = await cachePromise;
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      throw error;
    }
  }));
});
