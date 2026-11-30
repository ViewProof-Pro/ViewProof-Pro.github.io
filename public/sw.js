/* ViewProof service worker: offline-capable app shell.
 * - Pages: network first, fall back to the cached copy (then the home page).
 * - Static assets (/_next/static, fonts, icons): cache first (they're content-hashed).
 * - Database calls (other origins) are never cached.
 */
const VERSION = "vp-v1";
const SCOPE = self.registration.scope;
const SHELL = ["", "watch/", "wallet/", "login/", "manifest.webmanifest", "icon.svg", "icon-192.png"].map((p) => SCOPE + p);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).catch(() => undefined)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // database & third parties: straight to network

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })
        .catch(async () => (await caches.match(req)) || (await caches.match(SCOPE)) || Response.error()),
    );
    return;
  }

  if (url.pathname.includes("/_next/static/") || /\.(?:woff2?|svg|png|webmanifest)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});
