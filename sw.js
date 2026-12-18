/* 離線快取：網頁、程式、樣式、圖片、字型存在裝置上，打開時先用本機的版本，背景再檢查新版。
   資料庫（Supabase）的請求完全不經過這裡。 */
const CACHE = "pdc-static-v1";
const FONT_CSS = "fonts.googleapis.com", FONT_FILES = "fonts.gstatic.com";
// 宙黑體固定在 jsDelivr 的 0.0.8 版，網址含版本號，內容不會變
const PINNED = "cdn.jsdelivr.net";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith("pdc-") && k !== CACHE).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

const isPage = u => u.origin === location.origin && (u.pathname.endsWith(".html") || u.pathname.endsWith("/"));
// 學生作品圖不走這裡：上傳和取圖都是 POST，畫面上用的 blob: 網址也不存進公用快取
const isAsset = u => /^https?:$/.test(u.protocol) && ((u.origin === location.origin && !isPage(u) && !u.pathname.endsWith("/sw.js")) || u.hostname === FONT_CSS || u.hostname === FONT_FILES || u.hostname === PINNED);
// 網址帶版本號（?v=）的檔案和字型檔內容不會變，快取到就不必再問
const isFixed = u => u.hostname === FONT_FILES || u.hostname === PINNED || (u.origin === location.origin && u.searchParams.has("v"));
const pageKey = u => u.origin + u.pathname;
const storable = r => r && (r.ok || r.type === "opaque") && !r.redirected;

async function putAsset(cache, u, res) {
  if (!storable(res)) return;
  await cache.put(u.href, res);
  // 換了版本號，舊版本的同一個檔案就清掉
  if (u.origin === location.origin && u.searchParams.has("v")) {
    for (const k of await cache.keys()) { const o = new URL(k.url); if (o.pathname === u.pathname && o.href !== u.href) await cache.delete(k); }
  }
}

async function asset(e, u) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(u.href, { ignoreVary: true });
  if (hit) {
    if (!isFixed(u)) e.waitUntil(fetch(e.request).then(r => putAsset(cache, u, r)).catch(() => {}));
    return hit;
  }
  const res = await fetch(e.request);
  e.waitUntil(putAsset(cache, u, res.clone()).catch(() => {}));
  return res;
}

async function page(e, u) {
  const cache = await caches.open(CACHE), key = pageKey(u);
  const hit = await cache.match(key);
  if (hit) { e.waitUntil(refreshPage(cache, key, hit.clone()).catch(() => {})); return hit; }
  const res = await fetch(e.request);
  if (storable(res)) e.waitUntil(cache.put(key, res.clone()).catch(() => {}));
  return res;
}

// 背景抓最新的網頁；內容和手上的不一樣，就告訴開著這一頁的畫面「有新版本」
async function refreshPage(cache, key, old) {
  const res = await fetch(key, { cache: "no-cache" });
  if (!storable(res)) return;
  const [a, b] = await Promise.all([old.text(), res.clone().text()]);
  await cache.put(key, res);
  if (a === b) return;
  const path = new URL(key).pathname;
  for (const c of await self.clients.matchAll({ type: "window" })) {
    if (new URL(c.url).pathname === path) c.postMessage({ type: "pdc-update" });
  }
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (isPage(u)) e.respondWith(page(e, u));
  else if (isAsset(u)) e.respondWith(asset(e, u));
});

// 第一次打開時，網頁已經先把檔案抓完了才輪到這裡啟動：由網頁把清單交過來補存
self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.type !== "pdc-precache" || !Array.isArray(d.urls)) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(d.urls.map(async raw => {
      try {
        const u = new URL(raw);
        if (isPage(u)) { const key = pageKey(u); if (!(await cache.match(key))) { const r = await fetch(key); if (storable(r)) await cache.put(key, r); } }
        else if (isAsset(u) && !(await cache.match(u.href, { ignoreVary: true }))) await putAsset(cache, u, await fetch(u.href));
      } catch (err) {}
    }));
  })());
});
