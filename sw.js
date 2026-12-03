// Offline cache. App files are network-first (bypassing the HTTP cache) so a push to main
// shows up on the next open; the cache is only a fallback when offline.
// Bump CACHE when the asset list changes.
const CACHE = "ticks-v3";
const ASSETS = ["./", "index.html", "app.js", "tasks.json", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const p = url.pathname;
  const networkFirst = req.mode === "navigate" || /\.(html|js|json)$/.test(p) || p.endsWith("/");
  if (networkFirst) {
    // cache: "no-cache" makes the browser revalidate with GitHub Pages instead of using
    // its 10-minute HTTP cache, so edits to tasks.json/app.js aren't served stale.
    const fresh = req.mode === "navigate" ? fetch(url.href, { cache: "no-cache", credentials: "same-origin" }) : fetch(req, { cache: "no-cache" });
    e.respondWith(
      fresh.then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("./")))
    );
  } else {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
});
