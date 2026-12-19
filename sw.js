/* 台北宅地圖 service worker：讓網頁可以安裝成 App，並在地下街訊號不好時用快取顯示
   每次更新網頁後，把 VERSION 改一個新數字，舊快取就會被換掉 */
const VERSION = "v1";
const SHELL = `shell-${VERSION}`;   // 網頁本體
const ASSETS = "assets";            // 店家圖片、Leaflet、字型
const TILES = "tiles";              // 看過的地圖底圖
const TILE_LIMIT = 600;             // 底圖最多存幾張（約 10–20 MB）

const SHELL_FILES = ["./", "./index.html", "./台北宅地圖.html", "./manifest.webmanifest",
  "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("shell-") && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* 先用網路，失敗時用快取（網頁本體：有網路時一定拿到最新版） */
async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, {ignoreSearch: true})) || Response.error();
  }
}
/* 先用快取，同時在背景更新（圖片、函式庫、字型） */
async function staleWhileRevalidate(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const update = fetch(req).then(async res => {
    if (res.ok || res.type === "opaque") {
      await cache.put(req, res.clone());
      if (limit) trim(cache, limit);
    }
    return res;
  }).catch(() => hit || Response.error());
  return hit || update;
}
async function trim(cache, limit) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/"))
      e.respondWith(networkFirst(req, SHELL));
    else
      e.respondWith(staleWhileRevalidate(req, ASSETS));
    return;
  }
  if (url.hostname.endsWith("cartocdn.com") || url.hostname === "tile.openstreetmap.org") {
    e.respondWith(staleWhileRevalidate(req, TILES, TILE_LIMIT));
    return;
  }
  if (url.hostname === "cdnjs.cloudflare.com" || url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com")) {
    e.respondWith(staleWhileRevalidate(req, ASSETS));
  }
  /* 其他（Google 地圖導航連結等）不經過快取 */
});
