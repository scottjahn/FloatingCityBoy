// FloatingCityBoy service worker: makes the whole game available offline.
// Bump VERSION every time the game changes (CI also stamps it with the commit SHA on deploy),
// and add any new file to FILES so it works offline.
const VERSION = 'v1';
const CACHE = 'floatingcityboy-' + VERSION;
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'js/vendor/three.module.js',
  'js/vendor/BufferGeometryUtils.js',
  'js/core.js',
  'js/blocks.js',
  'js/storage.js',
  'js/fx.js',
  'js/builder.js',
  'js/physics.js',
  'js/disasters.js',
  'js/sim.js',
  'js/ui.js',
  'js/main.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-192.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('floatingcityboy-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cached copy first so the game starts instantly and works offline; a fresh copy is
// fetched in the background and used on the next launch.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // ignoreSearch: launch parameters such as "?q=low" all map to the same page
    const game = req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);
    const hit = await cache.match(req, { ignoreSearch: true }) ||
                (game ? await cache.match('index.html') : undefined);
    const refresh = fetch(req).then(res => {
      if (res && res.ok && res.type === 'basic') {
        cache.put(game ? 'index.html' : url.origin + url.pathname, res.clone());
        if (game) cache.put('./', res.clone());
      }
      return res;
    });
    if (hit) { e.waitUntil(refresh.catch(() => {})); return hit; }
    try { return await refresh; }
    catch (err) { return new Response('Offline', { status: 503, statusText: 'Offline' }); }
  })());
});
