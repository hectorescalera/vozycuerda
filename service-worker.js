const CACHE_NAME = 'trio-legarbo-pwa-v28';
const MATERIAL_SYMBOLS_STYLESHEET = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block';
const APP_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './brand-logo.png',
  './Songs.js',
  './supabase-config.js',
  './offline-sync.js',
  './app.js',
  './pwa.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

async function cacheMaterialSymbols(cache) {
  try {
    const stylesheetResponse = await fetch(MATERIAL_SYMBOLS_STYLESHEET);
    if (!stylesheetResponse.ok) {
      throw new Error(`Google Fonts respondió ${stylesheetResponse.status}.`);
    }
    await cache.put(MATERIAL_SYMBOLS_STYLESHEET, stylesheetResponse.clone());

    const css = await stylesheetResponse.text();
    const fontUrls = [];
    const fontUrlPattern = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g;
    let match;
    while ((match = fontUrlPattern.exec(css))) fontUrls.push(match[1]);
    await Promise.all(fontUrls.map(async (fontUrl) => {
      const response = await fetch(fontUrl);
      if (!response.ok) throw new Error(`No se pudo descargar una fuente de iconos (${response.status}).`);
      await cache.put(fontUrl, response);
    }));
  } catch (error) {
    console.warn('No se pudo precargar la fuente de iconos para uso sin conexión.', error);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(APP_ASSETS);
        await cacheMaterialSymbols(cache);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('trio-legarbo-pwa-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;

  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) {
        event.waitUntil(
          fetch(request)
            .then((response) => {
              if (response.ok) return cache.put(request, response);
              return undefined;
            })
            .catch(() => undefined)
        );
        return cached;
      }

      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        event.waitUntil(cache.put(request, response.clone()));
      }
      return response;
    } catch (error) {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const appShell = await cache.match(new URL('index.html', self.registration.scope));
        if (appShell) return appShell;
      }
      throw error;
    }
  })());
});
