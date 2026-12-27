// بيحفظ الموقع كله من أول زيارة، فبيشتغل بدون نت حتى لو انعمله تحديث
const CACHE = 'v2';
const FILES = ['./', 'api/files', ...Array.from({ length: 11 }, (_, i) => `img/c${i}.webp`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/api/file') return;
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  const net = fetch(e.request).then(async r => {
    if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone());
    return r;
  });
  // إذا النت ضعيف أو مقطوع: بعد 4 ثواني بياخد المحفوظ
  const slow = new Promise(ok => setTimeout(ok, 4000)).then(saved).then(r => r || net);
  e.respondWith(Promise.race([net, slow]).catch(async () => (await saved()) || Response.error()));
});
