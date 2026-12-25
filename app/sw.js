// Offline support: cache the app shell and content, serve cache first.
// The service worker only ever fetches the app's own files.

const VERSION = 'kd-v2'; // cache name only; bump when files change
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/main.js',
  'js/ui.js',
  'js/db.js',
  'js/fields.js',
  'js/safety.js',
  'js/backup.js',
  'js/move.js',
  'js/screens/onboarding.js',
  'js/screens/today.js',
  'js/screens/trends.js',
  'js/screens/summary.js',
  'js/screens/learn.js',
  'js/screens/settings.js',
  'content/learn.json',
  'content/warning-signs.json',
  'icons/icon.svg',
  'icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
          }
          return res;
        })
    )
  );
});
