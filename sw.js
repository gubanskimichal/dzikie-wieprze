/* Dzikie Wieprze – service worker: praca offline (podgląd) i powiadomienia push */
const CACHE = 'dw-1.0.0';
const SHELL = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon-32.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'dw-state').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Pliki apki: najpierw sieć (świeża wersja), bez sieci – kopia. Dane idą przez API (POST), nie są tu cache'owane. */
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); return res; })
      .catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
  } else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); return res; })));
  }
});

/* Kod osoby i adres API zapamiętane do pobierania treści powiadomień */
const st = (k, v) => caches.open('dw-state').then(c => v === undefined ? c.match(k).then(x => x ? x.text() : '') : c.put(k, new Response(v)));
self.addEventListener('message', e => { const d = e.data || {}; e.waitUntil((async () => { if (d.k) await st('k', d.k); if (d.api) await st('api', d.api); if (!(await st('seen'))) await st('seen', new Date().toISOString()); })()); });

self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const k = await st('k'), api = await st('api'), seen = await st('seen');
    let list = [];
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'api_inbox', args: [k] }) });
      const j = await r.json(); list = (j && j.ok && j.r) || [];
    } catch (err) {}
    const fresh = list.filter(n => !seen || n.t > seen).slice(0, 3);
    if (!fresh.length) return self.registration.showNotification('Dzikie Wieprze', { body: 'Są nowe informacje w kalendarzu.', icon: 'icon-192.png', badge: 'icon-192.png' });
    await st('seen', fresh[0].t);
    for (const n of fresh.reverse()) await self.registration.showNotification(n.title, { body: n.body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'dw-' + n.t, data: { trip: n.trip } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
