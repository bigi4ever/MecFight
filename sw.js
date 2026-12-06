// MecFight service worker: lets the installed game open offline.
// Network first, so a new version is picked up as soon as there is a connection.
const CACHE = 'mecfight-v1';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/vendor/three.min.js', './js/config.js', './js/audio.js', './js/world.js', './js/fx.js',
  './js/mech3d.js', './js/ai3d.js', './js/hud.js', './js/main.js',
  './icons/icon-192.png', './icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
