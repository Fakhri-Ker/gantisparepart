// Nama Cache versi 5 (WAJIB dinaikkan agar update terkirim ke HP)
const CACHE_NAME = 'mio5tl-cache-v5'; 

// Penulisan ./ penting untuk deploy di GitHub Pages
const assets = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json'
];

// 1. Install & Caching Awal
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('SW: Pre-caching assets terbaru');
      return cache.addAll(assets);
    })
  );
});

// 2. Pembersihan Cache Usang
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cache => {
          if (cache !== CACHE_NAME) {
            console.log('SW: Menghapus cache versi lama', cache);
            return caches.delete(cache);
          }
        })
      );
    })
  );
});

// 3. Panggilan Jaringan (Offline Mode Support)
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      return cachedResponse || fetch(event.request);
    })
  );
});

// 4. Interaksi Klik pada Push Notification
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then(windowClients => {
      // Fokuskan aplikasi jika sedang terbuka di latar belakang
      for (let i = 0; i < windowClients.length; i++) {
        let client = windowClients[i];
        if (client.url.includes('/gantisparepart/') && 'focus' in client) {
          return client.focus();
        }
      }
      // Jika tertutup total, buka jendelanya
      if (clients.openWindow) {
        return clients.openWindow('./');
      }
    })
  );
});
