const CACHE_VERSION = 'v8';
const CACHE_NAME = `markit-${CACHE_VERSION}`;
const OFFLINE_URL = '/nonetwork.html';
const OFFLINE_BILLING_URL = '/billing-offline/index.html';
const OFFLINE_BILLING_ASSETS = [OFFLINE_BILLING_URL, '/billing-offline/storage.mjs', '/billing-offline/till.mjs', '/billing-offline/till.css'];

const PRECACHE_URLS = [
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/manifest.json',
  ...OFFLINE_BILLING_ASSETS,
];

// ===================================================
// ✅ Install Event — Cache essential files
// ===================================================
self.addEventListener('install', (event) => {
  console.log('[SW] Installing and caching essential assets...');
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        // ✅ Force fetch and cache offline.html, even if not visited yet
        await Promise.all(
          PRECACHE_URLS.map(async (url) => {
            const response = await fetch(url, { cache: 'reload' });
            if (response.ok) {
              await cache.put(url, response.clone());
            } else {
              console.warn(`[SW] Skipped caching ${url}, response not OK`);
            }
          })
        );
        console.log('[SW] Pre-caching completed');
      } catch (err) {
        console.warn('[SW] Failed to pre-cache:', err);
      }
      self.skipWaiting();
    })()
  );
});

// ===================================================
// ✅ Activate Event — Cleanup old caches
// ===================================================
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating new service worker...');
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[SW] Removing old cache:', key);
            return caches.delete(key);
          }
        })
      );
      await self.clients.claim();
      console.log('[SW] Now controlling all clients');
    })()
  );
});

// ===================================================
// ✅ Fetch Event — Stale-While-Revalidate + Offline Fallback
// ===================================================
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const request = event.request;
  const url = new URL(request.url);
  // Sessions and model responses belong to the current authenticated company.
  // Let networking fail normally instead of replaying another company's data.
  if (url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  const isDocument = request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html');

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        // Try network first
        const networkResponse = await fetch(request);
        if (isDocument && url.pathname === '/erp/billing' && networkResponse.status >= 500) {
          return (await cache.match(OFFLINE_BILLING_URL)) || networkResponse;
        }
        if (!isDocument && networkResponse && networkResponse.status === 200) {
          await cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch (error) {
        // On network failure, fallback to cache or offline page
        if (isDocument) {
          if (url.pathname === '/erp/billing' || url.pathname === OFFLINE_BILLING_URL) {
            const till = await cache.match(OFFLINE_BILLING_URL);
            if (till) return till;
          }
          console.warn('[SW] Network failed, showing offline page');
          return await cache.match(OFFLINE_URL);
        }

        const cachedResponse = await cache.match(request);
        if (cachedResponse) return cachedResponse;

        // For non-HTML assets (e.g., images), fallback to offline icon
        if (OFFLINE_BILLING_ASSETS.includes(url.pathname)) return Response.error();
        return await cache.match('/icons/icon-192.png');
      }
    })()
  );
});

// ===================================================
// Service worker update messages
// ===================================================
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
