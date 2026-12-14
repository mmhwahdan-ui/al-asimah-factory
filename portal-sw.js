// Standalone Service Worker for Al-Asimah Client Portal PWA (portal.html)
// Strictly isolated from internal factory app cache & database.
const PORTAL_CACHE = 'al-asimah-client-portal-v260';
const PORTAL_ASSETS = [
  './portal.html',
  './portal.js?v=260',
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

// True Background Web Push Receiver (fires on OS lock screen even when app is completely closed!)
self.addEventListener('push', (event) => {
  let payload = {
    title: '🏭 مصنع العاصمة للصناعات المتخصصة',
    body: 'يوجد تحديث جديد على حسابك في بوابة عملاء مصنع العاصمة',
    url: './portal.html',
    tag: 'al-asimah-push'
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    }
  } catch (_) {
    try {
      const txt = event.data ? event.data.text() : '';
      if (txt) payload.body = txt;
    } catch (__) {}
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      vibrate: [300, 120, 300, 120, 450],
      requireInteraction: true,
      renotify: true,
      tag: payload.tag || ('al-asimah-' + Date.now()),
      data: { url: payload.url || './portal.html' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || './portal.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url && c.url.includes('portal.html') && 'focus' in c) {
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
