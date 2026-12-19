/* DhundDrive Offline Service Worker — v1.0.0
 * Precaches the app shell, icons, and self-hosted /vendor/* CV & ONNX assets.
 * Runtime-caches hashed Vite bundles and static assets using Cache-First.
 * Safe for Vercel static hosting and full airplane-mode operation after first load.
 */

const CACHE_VERSION = 'dhunddrive-v1.1.0';
const APP_CACHE = `${CACHE_VERSION}-app`;
const VENDOR_CACHE = `${CACHE_VERSION}-vendor`;

const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/pwa-192x192.png',
  '/icons/pwa-512x512.png',
  '/icons/pwa-maskable-512x512.png',
  '/icons/apple-touch-icon.png',
];

const VENDOR_ASSETS = [
  '/vendor/opencv.js',
  '/vendor/ort/ort-wasm-simd-threaded.mjs',
  '/vendor/ort/ort-wasm-simd-threaded.wasm',
  '/vendor/ort/ort-wasm-simd-threaded.jsep.mjs',
  '/vendor/ort/ort-wasm-simd-threaded.jsep.wasm',
  '/model.onnx',
];

async function cacheIndividual(cacheName, urls) {
  const cache = await caches.open(cacheName);
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      const existing = await cache.match(url);
      if (existing) return;
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) {
        await cache.put(url, res);
      }
    }),
  );
  return results;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Precache app shell immediately so SW activates fast
      await cacheIndividual(APP_CACHE, APP_SHELL_ASSETS);
      // Precache vendor assets best-effort so airplane mode works even if one optional file is huge
      await cacheIndividual(VENDOR_CACHE, VENDOR_ASSETS);
      self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== VENDOR_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'CACHE_VENDOR_STATUS') {
    caches
      .open(VENDOR_CACHE)
      .then(async (cache) => {
        const keys = await cache.keys();
        const cachedPaths = keys.map((req) => new URL(req.url).pathname);
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({
            version: CACHE_VERSION,
            cachedPaths,
            vendorTotal: VENDOR_ASSETS.length,
            vendorCached: VENDOR_ASSETS.filter((p) => cachedPaths.includes(p)).length,
          });
        }
      })
      .catch(() => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({
            version: CACHE_VERSION,
            cachedPaths: [],
            vendorTotal: VENDOR_ASSETS.length,
            vendorCached: 0,
          });
        }
      });
  }
  if (event.data && event.data.type === 'PRECACHE_VENDOR') {
    cacheIndividual(VENDOR_CACHE, VENDOR_ASSETS).then(() => {
      if (event.ports && event.ports[0]) {
        event.ports[0].postMessage({ ok: true });
      }
    });
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept cross-origin requests except if we want to avoid breaking dev tools
  if (url.origin !== self.location.origin) return;

  // Do not cache Vite dev module hot-reload paths or source files during local dev
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/src/')
  ) {
    return;
  }

  // Vendor binaries & bundled FP16 ONNX model: Cache-First (immutable large assets)
  if (url.pathname.startsWith('/vendor/') || url.pathname === '/model.onnx') {
    event.respondWith(
      caches.open(VENDOR_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          cache.put(request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  // HTML navigations: Network-First with offline fallback to cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(APP_CACHE);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            new Response('Offline — open DhundDrive once online to cache assets.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        }),
    );
    return;
  }

  // All other same-origin assets (JS/CSS/icons/manifest/model.onnx): Cache-First
  event.respondWith(
    caches.open(APP_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    }),
  );
});
