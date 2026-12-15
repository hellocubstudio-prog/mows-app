// Service worker: app shell offline; data lives in IndexedDB and syncs via the API (never cached here).
const VERSION = 'cos-v2';
const SHELL = [
  '/', '/index.html', '/css/app.css', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/vendor/webauthn.js',
  '/js/app.js', '/js/store.js', '/js/ui.js', '/js/forms.js', '/js/alerts.js', '/js/zoho.js', '/shared/schema.js', '/shared/logic.js',
  ...['dashboard', 'members', 'spaces', 'bookings', 'leads', 'billing', 'finance', 'tasks', 'facility', 'community', 'meetings', 'goals', 'vault', 'settings'].map(v => `/js/views/${v}.js`),
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin && (url.pathname.startsWith('/api/') || url.pathname === '/healthz')) return; // network only
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put('/index.html', copy)); return r; }).catch(() => caches.match('/index.html')));
    return;
  }
  const isFont = /fonts\.(googleapis|gstatic)\.com|fontshare\.com/.test(url.host);
  if (url.origin !== location.origin && !isFont) return;
  // stale-while-revalidate for the shell and fonts
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
