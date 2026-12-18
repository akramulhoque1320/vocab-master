// Vocab Master service worker: app files network-first (so updates show at once),
// word data from cache at once and refreshed in the background, everything kept for offline use.
const CACHE = "vm-v5";
const SHELL = ["./", "index.html", "app.js", "bn-phonetic.js", "style.css", "lexicon.css", "manifest.json", "icon.svg", "icon-192.png", "data/index.json", "data/awl.json"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;   // e.g. translation API: network only
  const isData = /\/data\/c\d+\.json$/.test(u.pathname);
  e.respondWith(isData
    ? caches.match(e.request).then(r => { const net = fetch(e.request).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return res; }).catch(() => r); return r || net; })
    : fetch(e.request).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return res; }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
