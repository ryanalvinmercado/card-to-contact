/* Card to Contact — offline cache. Bump VERSION when files change. */
const VERSION = '1.3.1';
const CACHE = 'ctc-' + VERSION;
const CORE = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png',
  'qrcode.js', 'qrcode_UTF8.js', 'jsQR.js', 'tesseract.min.js', 'worker.min.js'];
const BIG = ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js', 'eng.traineddata.gz'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    // the card reader is large: try to store it now, but don't fail install if the connection drops
    await Promise.all(BIG.map(u => c.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ctc-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (req.mode === 'navigate') { // app page: network first so updates show, cache when offline
      try { const r = await fetch(req); if (r.ok) c.put('index.html', r.clone()); return r; }
      catch (err) { return (await c.match('index.html')) || (await c.match('./')) || Response.error(); }
    }
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; }
    catch (err) { return Response.error(); }
  })());
});
