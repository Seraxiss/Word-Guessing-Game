// service worker — offline cache
const CACHE = 'wordle-v6';
const ASSETS = ['/', '/index.html', '/style.css?v=20260618', '/app.js?v=20260618'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.map(key => caches.delete(key))) // Tüm eski cache'leri sil
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  // API isteklerini cache'leme
  if (e.request.url.includes('/api/')) return;
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});
