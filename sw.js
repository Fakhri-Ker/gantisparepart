// Naikkan versi ke v3 karena kita baru saja memperbarui kodenya
const CACHE_NAME = 'mio5tl-cache-v3'; 

// PERBAIKAN 1: Gunakan titik-garis-miring (./) agar menyesuaikan dengan folder GitHub Pages
const assets = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json'
];

// 1. Install & Cache file baru
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(assets);
    })
  );
});

// 2. Bersihkan Cache versi lama saat aplikasi dibuka
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(keys
        .filter(key => key !== CACHE_NAME)
        .map(key => caches.delete(key))
      );
    })
  );
});

// 3. Ambil data dari Cache saat offline
self.addEventListener('fetch', e => {
  e.respondWith(
    caches.match(e.request).then(response => {
      return response || fetch(e.request);
    })
  );
});

// 4. Penanganan klik notifikasi
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window' }).then(windowClients => {
      for (var i = 0; i < windowClients.length; i++) {
        var client = windowClients[i];
        // PERBAIKAN 2: Cek apakah URL mengandung nama repo kamu, bukan sekadar '/'
        if (client.url.includes('/gantisparepart/') && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        // PERBAIKAN 3: Buka halaman repo kamu jika aplikasinya sedang ditutup
        return clients.openWindow('./');
      }
    })
  );
});
