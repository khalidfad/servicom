'use strict';

const cachePrefix = 'servicom-feedback-' + self.registration.scope + '-';
const cacheName = cachePrefix + 'v63';
const files = ['mobile.html', 'icons.svg', 'efeedback-logo.svg', 'icons.js', 'password.js', 'styles.css', 'voter.css', 'manrope-latin.woff2', 'manrope-latin-ext.woff2', 'config.js', 'references.js', 'calling-codes.js', 'mobile.js', 'wizard.js', 'tracking.js', 'faq.js', 'conversation.js', 'chat-alerts.js', 'voter-chat.js', 'welcome-ballot.jpeg', 'welcome-polling.jpeg', 'welcome-vote.jpeg', 'welcome-election-day.jpeg', 'inec-logo.png', 'inec-favicon.svg', 'servicom-logo.jpeg', 'locations.js', 'pwa.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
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

self.addEventListener('push', (event) => {
  let reference;
  try { reference = event.data?.json()?.reference; } catch { return; }
  if (typeof reference !== 'string' || !/^[A-Z0-9-]{8,120}$/.test(reference)) return;
  event.waitUntil(self.registration.showNotification('New message from Servicom', {
    body: 'Tap to open your e-Feedback chat and reply.',
    icon: new URL('icon-192.png', self.registration.scope).href,
    tag: 'servicom-chat-' + reference,
    data: { reference },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const reference = event.notification.data?.reference;
  if (typeof reference !== 'string' || !/^[A-Z0-9-]{8,120}$/.test(reference)) return;
  event.waitUntil(self.clients.openWindow(formURL + '#chat=' + reference));
});
