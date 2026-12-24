/* Naikkan VERSI setiap kali ada berkas yang berubah, supaya perangkat mengambil versi baru. */
const VERSI = 'pita-7';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'audio.js', 'demo.js', 'tags.js', 'video.js', 'manifest.webmanifest', 'scene.js', 'lib/three.module.min.js', 'fonts/instrument-sans.woff2', 'icon-192.png', 'icon-512.png', 'lagu/teras.mp3', 'lagu/kota.mp3', 'lagu/hujan.mp3', 'lagu/layang.mp3', 'lagu/teras.jpg', 'lagu/kota.jpg', 'lagu/hujan.jpg', 'lagu/layang.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSI).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pita-') && x !== VERSI).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSI).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
