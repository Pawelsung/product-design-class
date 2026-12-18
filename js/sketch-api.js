/* 畫板作品的收發（前端和後端之間唯一的接口）。
   正式網站：送到後端小程式（Supabase Edge Function「sketch」），由它檢查身分後存進老師的 Google Drive。
   本機示範模式（window.DEMO）：存在這台電腦的 IndexedDB，不連網路。

   作品圖不放進作答資料，作答裡只記 sk = { v, w, h }（第幾版、清晰版的寬高）。
   要看圖時用「課堂、題目、誰的、第幾版、哪個尺寸」去要，後端自己查這個人能不能看，不能自己指定檔案。

   SKAPI.upload({ code, device, page, kind, slot, req, w, h, images:{thumb,mid,full}, doc, seat, group })
     → { ok:true, v } 或 { ok:false, error }   kind："p" 個人、"g" 小組（只有送出代表能傳）
     同一個 req 重傳不會多一版。seat、group 只有示範模式用得到。
   SKAPI.image({ page, owner, v, size }, auth) → Promise<圖片網址（blob:）>，失敗丟出 Error(代碼)
     owner："p7"（7 號）、"g2"（第 2 組）；size："thumb" 320、"mid" 800、"full" 2048
     auth：學生 { code, device }（只拿得到自己或自己那組的）；老師與投影 { token, session }
     同一張圖只下載一次；最多同時下載 4 張。
   SKAPI.forget()              換人登入時呼叫：清掉記住的圖
   SKAPI.history({ page, owner }, auth) → { ok, versions:[{ v, w, h, ms }] }   只有老師能查
   SKAPI.drive.status(token)   → { ok, connected, email, folder }
   SKAPI.drive.connect(token)  → { ok, url }   把老師帶到這個網址去同意 Google 授權
   SKAPI.drive.disconnect(token) → { ok }
   SKAPI.errText(code) → 給人看的錯誤說明 */
const SKAPI = (() => {
  const SIZES = ["thumb", "mid", "full"];
  const demo = () => typeof window !== "undefined" && !!window.DEMO;
  const base = () => `${SB_URL}/functions/v1/sketch`;
  const cache = new Map(); // key → Promise<blob url>
  // 學生的鍵含裝置與座號：同一台換人後，不會拿到前一位記住的圖
  const keyOf = (q, auth) => [auth.session || auth.code, auth.token ? "t" : (auth.device || "") + "/" + (auth.seat || ""), q.page, q.owner || q.kind || "me", q.v, q.size].join("|");

  /* ---------- 同時下載數量限制 ---------- */
  let running = 0; const waiting = [];
  function slot(fn) {
    return new Promise((res, rej) => {
      const go = () => { running++; fn().then(res, rej).finally(() => { running--; const n = waiting.shift(); if (n) n(); }); };
      running < 4 ? go() : waiting.push(go);
    });
  }

  async function call(path, body, opt) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), (opt && opt.ms) || 20000);
    try {
      const form = typeof FormData !== "undefined" && body instanceof FormData;
      const r = await fetch(base() + path, {
        method: "POST", signal: ctrl.signal,
        headers: form ? { apikey: SB_KEY } : { apikey: SB_KEY, "Content-Type": "application/json" },
        body: form ? body : JSON.stringify(body || {})
      });
      if (opt && opt.blob && r.ok) return { ok: true, blob: await r.blob() };
      let j = null; try { j = await r.json(); } catch (e) { /* 不是 JSON */ }
      if (j && typeof j.ok === "boolean") return j;
      return { ok: false, error: r.status === 404 ? "NO_BACKEND" : "SERVER" };
    } catch (e) {
      return { ok: false, error: "NETWORK" };
    } finally { clearTimeout(t); }
  }

  /* ---------- 示範模式：存在這台電腦 ---------- */
  const D = {
    db: null,
    open() {
      if (D.db) return D.db;
      D.db = new Promise((res, rej) => {
        const q = indexedDB.open("pdc-sketch-demo", 1);
        q.onupgradeneeded = () => q.result.createObjectStore("f");
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
      });
      return D.db;
    },
    async tx(mode, fn) {
      const db = await D.open();
      return new Promise((res, rej) => { const t = db.transaction("f", mode); const q = fn(t.objectStore("f")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
    },
    get: k => D.tx("readonly", s => s.get(k)),
    put: (k, v) => D.tx("readwrite", s => s.put(v, k)),
    async upload(a) {
      const owner = a.kind === "g" ? "g" + a.group : "p" + a.seat;
      const idx = (await D.get(`idx|${a.page}|${owner}`)) || [];
      const dup = idx.find(x => x.req === a.req);
      if (dup) return { ok: true, v: dup.v, dup: true };
      const v = idx.length + 1;
      for (const s of SIZES) await D.put(`img|${a.page}|${owner}|${v}|${s}`, a.images[s]);
      idx.push({ v, w: a.w, h: a.h, ms: Date.now(), req: a.req });
      await D.put(`idx|${a.page}|${owner}`, idx);
      return { ok: true, v };
    },
    async image(q, auth) {
      let owner = q.owner;
      if (!auth.token) owner = q.owner || (q.kind === "g" ? "g" + auth.group : "p" + auth.seat);
      const b = await D.get(`img|${q.page}|${owner}|${q.v}|${q.size}`);
      if (!b) throw new Error("NOT_FOUND");
      return b;
    },
    async history(q) { return { ok: true, versions: ((await D.get(`idx|${q.page}|${q.owner}`)) || []).map(({ v, w, h, ms }) => ({ v, w, h, ms })) }; }
  };

  async function upload(a) {
    if (!a || !a.images || SIZES.some(s => !(a.images[s] instanceof Blob))) return { ok: false, error: "BAD_IMAGE" };
    if (demo()) { try { return await D.upload(a); } catch (e) { return { ok: false, error: "SERVER" }; } }
    const f = new FormData();
    f.append("meta", JSON.stringify({ code: a.code, device: a.device, page: a.page, kind: a.kind === "g" ? "g" : "p", slot: a.slot || null, req: a.req, w: a.w, h: a.h }));
    SIZES.forEach(s => f.append(s, a.images[s], s));
    if (a.doc) f.append("doc", new Blob([JSON.stringify(a.doc)], { type: "application/json" }), "doc.json");
    return call("/upload", f, { ms: 60000 });
  }

  function image(q, auth) {
    const k = keyOf(q, auth);
    if (cache.has(k)) return cache.get(k);
    const p = slot(async () => {
      if (demo()) return URL.createObjectURL(await D.image(q, auth));
      const r = await call("/image", Object.assign({ page: q.page, owner: q.owner || null, kind: q.kind || null, v: q.v, size: q.size }, auth), { blob: true, ms: 30000 });
      if (!r.ok) throw new Error(r.error || "SERVER");
      return URL.createObjectURL(r.blob);
    });
    cache.set(k, p);
    p.catch(() => cache.delete(k)); // 失敗的下次可以再試
    return p;
  }

  function forget() {
    cache.forEach(p => p.then(u => URL.revokeObjectURL(u), () => {}));
    cache.clear();
  }

  const ERR = {
    CLOSED: "老師已經收件，這一份沒有交出去。",
    NOT_REP: "這一題由你們組的送出代表交。",
    NO_DRIVE: "老師還沒有連結存放作品的 Google 雲端硬碟，先跟老師說一聲。你畫的還留在這台裝置上。",
    DRIVE_AUTH: "老師的 Google 雲端硬碟需要重新連結，先跟老師說一聲。你畫的還留在這台裝置上。",
    TOO_LARGE: "圖片太大了，拿掉一兩張照片再試。",
    BAD_IMAGE: "圖片沒有處理好，再按一次送出。",
    NOT_ACTIVE: "這台裝置還沒登入這堂課。",
    NO_SESSION: "找不到這堂課。",
    NO_BACKEND: "作品存放的服務還沒開通。你畫的還留在這台裝置上。",
    NOT_FOUND: "找不到這張圖。",
    BUSY: "現在同時交件的人比較多，等幾秒再按一次送出。",
    NETWORK: "網路不穩，沒有交出去。你畫的還留在這台裝置上，等一下再按一次送出。",
    SERVER: "系統暫時有狀況，沒有交出去。你畫的還留在這台裝置上，等一下再按一次送出。"
  };

  return {
    SIZES, upload, image, forget,
    history: (q, auth) => demo() ? D.history(q) : call("/history", Object.assign({ page: q.page, owner: q.owner }, auth)),
    drive: {
      status: token => demo() ? Promise.resolve({ ok: true, connected: true, email: "示範模式（存在這台電腦）", folder: "" }) : call("/drive/status", { token }),
      connect: token => demo() ? Promise.resolve({ ok: false, error: "DEMO" }) : call("/drive/connect", { token, back: location.href.split("#")[0] }),
      disconnect: token => demo() ? Promise.resolve({ ok: true }) : call("/drive/disconnect", { token })
    },
    errText: code => ERR[code] || ERR.SERVER
  };
})();
if (typeof module !== "undefined") module.exports = SKAPI;
