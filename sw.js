// الموقع نفسه بيشتغل بدون نت: من الشبكة أولاً، وإلا من المحفوظ
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/api/file') return;
  e.respondWith(fetch(e.request).then(async r => {
    if (r.ok) await (await caches.open('v1')).put(e.request, r.clone());
    return r;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
