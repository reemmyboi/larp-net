// Larp Net service worker: makes the site work offline after the first visit.
// Strategy: serve from cache instantly, refresh the cache in the background.
const CACHE = 'larpnet-v6';
const CORE = [
  './', './index.html', './about.html', './manifest.webmanifest',
  './css/style.css', './js/core.js', './js/home.js', './js/games.js', './js/wordgame.js',
  './js/target.js', './js/groups.js', './js/sudoku.js', './js/chess.js',
  './fonts/lilita-one.woff2', './fonts/nunito-latin-700-normal.woff2', './fonts/nunito-latin-900-normal.woff2',
  './img/icon.svg', './img/icon-192.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  // Cross-origin requests (e.g. GoatCounter analytics) go straight to the network.
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    return cached || fresh;
  }));
});
