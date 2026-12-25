// Service worker: keeps a downloaded copy for offline use,
// but always prefers the newest version when online.
const CACHE = 'projects-v2'; // bump if cached files change shape
const FILES = [
  './',
  'index.html',
  'style.css',
  'projects.css',
  'fonts/manrope.woff2',
  'fonts/fredoka.woff2',
  'art/mini-me.svg',
  'art/yard.svg',
  'art/yard-night.svg',
  'data.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});

// Your other apps share this web address, so only this app's own old copies are cleared.
// Version 1 kept its copy in 'app-v1', a name other apps may use too, so only our files leave it.
async function clearOld() {
  for (const k of await caches.keys()) {
    if (k.startsWith('projects-') && k !== CACHE) await caches.delete(k);
    if (k === 'app-v1') {
      const old = await caches.open(k);
      for (const req of await old.keys()) if (req.url.startsWith(self.registration.scope)) await old.delete(req);
    }
  }
}
self.addEventListener('activate', (e) => {
  e.waitUntil(
    clearOld()
      .then(() => self.clients.claim())
  );
});

// Network first (fresh updates), fall back to the downloaded copy when offline.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.url.includes('version.json')) return; // always live
  e.respondWith(
    // 'no-cache' makes the browser check GitHub for the newest file every time.
    fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }))
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
