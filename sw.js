// SETIAP ADA PERUBAHAN KODE, UBAH ANGKA VERSI INI (v1 -> v2 -> v3, dst)
const CACHE_NAME = 'mio5tl-cache-v2'; 
const assets = [
  '/',
  'index.html',
  'style.css',
  'app.js',
  'manifest.json'
];

// 1. Install & Cache file baru
self.addEventListener('install', e => {
  self.skipWaiting(); // 🔥 PERINTAH PENTING: Paksa sistem langsung memakai versi terbaru tanpa menunggu!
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
        .filter(key => key !== CACHE_NAME) // Cari nama cache yang BUKAN versi saat ini
        .map(key => caches.delete(key))    // Hapus cache lama tersebut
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
        if (client.url === '/' && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('/');
      }
    })
  );
});
