'use strict';

const cachePrefix = 'servicom-feedback-' + self.registration.scope + '-';
const cacheName = cachePrefix + 'v57';
const files = ['mobile.html', 'icons.svg', 'efeedback-logo.svg', 'icons.js', 'password.js', 'styles.css', 'voter.css', 'manrope-latin.woff2', 'manrope-latin-ext.woff2', 'config.js', 'references.js', 'calling-codes.js', 'mobile.js', 'wizard.js', 'tracking.js', 'faq.js', 'conversation.js', 'voter-chat.js', 'welcome-ballot.jpeg', 'welcome-polling.jpeg', 'welcome-vote.jpeg', 'welcome-election-day.jpeg', 'inec-logo.png', 'inec-favicon.svg', 'servicom-logo.jpeg', 'locations.js', 'pwa.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const staticURLs = new Set(files.map((file) => new URL(file, self.registration.scope).href));
const formURL = new URL('mobile.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...staticURLs])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate' && url.origin + url.pathname === formURL) {
    event.respondWith(fetch(event.request).catch(() => caches.match(formURL)));
  } else if (staticURLs.has(url.href) && event.request.destination !== '') {
    event.respondWith(fetch(event.request).catch(() => caches.match(url.href)));
  }
});
