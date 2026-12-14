// Standalone Service Worker for Al-Asimah Client Portal PWA (portal.html)
// Strictly isolated from internal factory app cache & database.
const PORTAL_CACHE = 'al-asimah-client-portal-v253';
const PORTAL_ASSETS = [
  './portal.html',
  './portal.js?v=253',
  './portal-manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(PORTAL_CACHE).then(async (cache) => {
      for (const a of PORTAL_ASSETS) {
        try { await cache.add(a); } catch (_) {}
      }
    }).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('al-asimah-client-portal-') && k !== PORTAL_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url || '';
  // Never intercept Firebase API calls
  if (url.includes('firebaseio.com')) return;
  if (event.request.method !== 'GET') return;
  // Network-first for portal files so clients always get latest UI
  if (url.includes('portal.html') || url.includes('portal.js') || url.includes('portal-manifest')) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            caches.open(PORTAL_CACHE).then((c) => c.put(event.request, res.clone())).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url && c.url.includes('portal.html') && 'focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./portal.html');
    })
  );
});
