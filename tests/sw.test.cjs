// 離線快取（sw.js）的快取規則：用記憶體版的快取與假的網路，照 sw.js 現在的行為一條一條記下來。
// 改 sw.js 之前先跑這一支；規則要改，就連同這裡對應的測試一起改。
const test = require('node:test');
const vm = require('vm'), fs = require('fs');
const root = require('path').join(__dirname, '../');
const SRC = fs.readFileSync(root + 'sw.js', 'utf8');

const eq = (a, b, m) => { if (a !== b) throw Error(m + '：預期 ' + JSON.stringify(b) + '，實際 ' + JSON.stringify(a)); };
const same = (a, b, m) => eq(JSON.stringify(a), JSON.stringify(b), m);

// 網站放在子資料夾（和 GitHub Pages 一樣），順便確認路徑比對沒有寫死在根目錄
const ORIGIN = 'https://school.test', BASE = ORIGIN + '/class/';
const CACHE = 'pdc-static-v2';
const GFONT_CSS = 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC&display=swap';
const GFONT_FILE = 'https://fonts.gstatic.com/s/notosanstc/v36/abc.woff2';
const ZEV_CSS = 'https://cdn.jsdelivr.net/npm/@chiron-fonts/zev-hei-tc-webfont@0.0.8/css/zevheitc_n.css';
const API = 'https://abcdefgh.supabase.co/rest/v1/rpc/lesson_poll';

/* ---------- 替身 ---------- */

// 回應：只做 sw.js 用得到的欄位（ok、type、redirected、clone、text）
class FakeResponse {
  constructor(body, o = {}) {
    this.body = body; this.status = o.status == null ? 200 : o.status;
    this.type = o.type || 'basic'; this.redirected = !!o.redirected;
    this.ok = this.status >= 200 && this.status < 300;
  }
  clone() { return new FakeResponse(this.body, { status: this.status, type: this.type, redirected: this.redirected }); }
  async text() { return this.body; }
}
const ok = body => new FakeResponse(body);
// 跨網域、沒帶 crossorigin 的請求：看不到狀態碼，成功或失敗都長一樣（所以 sw.js 不存；網頁裡的字體樣式都要帶 crossorigin）
const opaque = () => new FakeResponse('', { status: 0, type: 'opaque' });

// 記憶體版 Cache：完整網址當鍵
class MemCache {
  constructor() { this.map = new Map(); }
  static key(k) { return typeof k === 'string' ? k : k.url; }
  async match(k) { const r = this.map.get(MemCache.key(k)); return r ? r.clone() : undefined; }
  async put(k, res) { this.map.set(MemCache.key(k), res); }
  async keys() { return [...this.map.keys()].map(url => ({ url })); }
  async delete(k) { return this.map.delete(MemCache.key(k)); }
}
class MemCacheStorage {
  constructor() { this.map = new Map(); }
  async open(name) { if (!this.map.has(name)) this.map.set(name, new MemCache()); return this.map.get(name); }
  async keys() { return [...this.map.keys()]; }
  async delete(name) { return this.map.delete(name); }
}

// 載入 sw.js，回傳一組可以操作的把手
function boot() {
  const listeners = {}, calls = [], routes = new Map(), windows = [];
  const net = {
    calls, offline: false,
    // 某個網址連網會拿到什麼；沒設定的網址一律當成連不上
    set(url, res) { routes.set(url, res); },
    count(url) { return calls.filter(c => c.url === url).length; }
  };
  const caches = new MemCacheStorage();
  const state = { skipped: 0, claimed: 0 };
  const sandbox = {
    URL, console, caches,
    location: { origin: ORIGIN, href: BASE + 'sw.js' },
    fetch: async (req, opts) => {
      const url = typeof req === 'string' ? req : req.url;
      calls.push({ url, opts: opts || null });
      if (net.offline || !routes.has(url)) throw new TypeError('Failed to fetch');
      const r = routes.get(url);
      return (typeof r === 'function' ? r() : r).clone();
    },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    skipWaiting: () => { state.skipped++; },
    clients: { claim: async () => { state.claimed++; }, matchAll: async () => windows }
  };
  sandbox.self = sandbox;
  vm.runInContext(SRC, vm.createContext(sandbox), { filename: 'sw.js' });

  // 送一個事件進去；回傳 respondWith 給的回應（沒接手就是 handled:false）與所有背景工作做完的時間點
  function dispatch(type, extra) {
    const waits = []; let responded;
    const e = Object.assign({ waitUntil: p => { waits.push(p); }, respondWith: p => { responded = Promise.resolve(p); } }, extra);
    (listeners[type] || []).forEach(fn => fn(e));
    // 背景工作是回應途中才登記的，所以等回應出來之後再收
    const settle = async () => { if (responded) await responded.catch(() => {}); for (let i = 0; i < waits.length; i++) await waits[i]; };
    return { handled: !!responded, response: responded, settle };
  }
  // 模擬瀏覽器發一個請求：回傳 { handled, res, error }，背景工作都做完才回來
  async function get(url, method) {
    const d = dispatch('fetch', { request: { url, method: method || 'GET' } });
    let res, error;
    if (d.handled) { try { res = await d.response; } catch (err) { error = err; } }
    await d.settle();
    return { handled: d.handled, res, error };
  }
  async function message(data) { const d = dispatch('message', { data }); await d.settle(); }
  const cache = () => caches.open(CACHE);
  const cached = async () => [...(await cache()).map.keys()].sort();
  const seed = async (url, body) => (await cache()).put(url, typeof body === 'string' ? ok(body) : body);
  const bodyOf = async url => { const r = await (await cache()).match(url); return r ? r.body : null; };
  // 開著的分頁
  const openWindow = url => { const w = { url, got: [], postMessage(m) { this.got.push(m); } }; windows.push(w); return w; };
  return { net, caches, state, dispatch, get, message, cached, seed, bodyOf, openWindow };
}

/* ---------- 安裝與啟用 ---------- */

test('安裝：不等舊版關掉，直接接手（skipWaiting）', () => {
  const sw = boot();
  sw.dispatch('install', {});
  eq(sw.state.skipped, 1, 'skipWaiting 次數');
});

test('啟用：清掉其他 pdc- 開頭的舊快取（含上一版的 pdc-static-v1，裡面可能有看不到狀態碼的舊項目），留下目前這一個與別人的快取，並接管已開的分頁', async () => {
  const sw = boot();
  for (const n of ['pdc-static-v0', 'pdc-static-v1', 'pdc-old', CACHE, 'other-app']) await sw.caches.open(n);
  await sw.dispatch('activate', {}).settle();
  same((await sw.caches.keys()).sort(), ['other-app', CACHE], '留下的快取');
  eq(sw.state.claimed, 1, 'clients.claim 次數');
});

/* ---------- 一、帶 ?v= 的本站檔 ---------- */

test('帶 ?v= 的本站 js／css：沒命中時連網，並存進快取', async () => {
  const sw = boot(), url = BASE + 'js/student.js?v=101';
  sw.net.set(url, ok('student v101'));
  const r = await sw.get(url);
  eq(r.handled, true, '由 sw 接手'); eq(r.res.body, 'student v101', '回應內容');
  eq(sw.net.count(url), 1, '連網次數');
  eq(await sw.bodyOf(url), 'student v101', '快取內容');
});

test('帶 ?v= 的本站 js／css：命中快取就直接回，不再連網（斷網也開得起來）', async () => {
  const sw = boot(), url = BASE + 'css/style.css?v=101';
  await sw.seed(url, 'style v101');
  sw.net.set(url, ok('伺服器上被改過的內容'));
  const r = await sw.get(url);
  eq(r.res.body, 'style v101', '回快取的內容');
  eq(sw.net.calls.length, 0, '完全沒連網');
  sw.net.offline = true;
  eq((await sw.get(url)).res.body, 'style v101', '斷網時一樣回快取');
});

/* ---------- 二、換版本號 ---------- */

test('同一個檔換了 ?v=：新版存進去之後，舊版本（含沒帶版本號的那一份）清掉，別的檔不受影響', async () => {
  const sw = boot(), oldUrl = BASE + 'js/student.js?v=100', newUrl = BASE + 'js/student.js?v=101';
  await sw.seed(oldUrl, 'old'); await sw.seed(BASE + 'js/student.js', 'bare');
  await sw.seed(BASE + 'js/teacher.js?v=100', 'teacher old'); await sw.seed(BASE + 'index.html', 'page');
  sw.net.set(newUrl, ok('new'));
  eq((await sw.get(newUrl)).res.body, 'new', '拿到新版');
  same(await sw.cached(), [BASE + 'index.html', newUrl, BASE + 'js/teacher.js?v=100'].sort(), '快取裡剩下的項目');
});

test('換了 ?v= 但新版抓回來是錯誤（404）：不存，舊版本也不清', async () => {
  const sw = boot(), oldUrl = BASE + 'js/student.js?v=100', newUrl = BASE + 'js/student.js?v=101';
  await sw.seed(oldUrl, 'old');
  sw.net.set(newUrl, new FakeResponse('not found', { status: 404 }));
  const r = await sw.get(newUrl);
  eq(r.res.status, 404, '錯誤回應照樣交給頁面');
  same(await sw.cached(), [oldUrl], '快取沒變');
});

test('【現況】同一個檔同時被兩個不同的 ?v= 要（例如兩張網頁的版本號沒有一起換）：後存的那一份會把先存的刪掉，兩邊輪流重抓', async () => {
  const sw = boot(), a = BASE + 'js/common.js?v=100', b = BASE + 'js/common.js?v=101';
  sw.net.set(a, ok('v100')); sw.net.set(b, ok('v101'));
  await sw.get(a); same(await sw.cached(), [a], '先要 v=100：存 v=100');
  await sw.get(b); same(await sw.cached(), [b], '再要 v=101：v=100 被刪掉');
  eq((await sw.get(a)).res.body, 'v100', '回頭要 v=100：內容還是對的（重新連網拿）');
  same(await sw.cached(), [a], 'v=101 又被刪掉');
  eq(sw.net.count(a), 2, 'v=100 連網了兩次'); eq(sw.net.count(b), 1, 'v=101 連網一次');
  eq((await sw.get(b)).res.body, 'v101', '再要 v=101 也一樣得重抓'); eq(sw.net.count(b), 2, 'v=101 連網了兩次');
});

/* ---------- 三、沒有 ?v= 的本站檔 ---------- */

test('沒有 ?v= 的本站檔（圖片等）：先回快取，背景連網把快取換成新的', async () => {
  const sw = boot(), url = BASE + 'img/cover.png';
  await sw.seed(url, 'png 舊');
  sw.net.set(url, ok('png 新'));
  eq((await sw.get(url)).res.body, 'png 舊', '這一次先回舊的');
  eq(sw.net.count(url), 1, '背景有連網');
  eq(await sw.bodyOf(url), 'png 新', '快取已換新');
  eq((await sw.get(url)).res.body, 'png 新', '下一次就是新的');
});

test('沒有 ?v= 的本站檔：背景更新拿到錯誤回應或被轉址，舊的快取留著不被蓋掉', async () => {
  const sw = boot(), url = BASE + 'img/cover.png';
  await sw.seed(url, 'png 舊');
  sw.net.set(url, new FakeResponse('壞掉', { status: 500 }));
  await sw.get(url);
  eq(await sw.bodyOf(url), 'png 舊', '500 不存');
  sw.net.set(url, new FakeResponse('登入頁', { redirected: true }));
  await sw.get(url);
  eq(await sw.bodyOf(url), 'png 舊', '轉址來的不存');
});

test('沒有 ?v= 的本站檔：沒命中時連網並存入；不帶版本號就不會去清同路徑的其他項目', async () => {
  const sw = boot(), url = BASE + 'karel/lib.js';
  await sw.seed(BASE + 'karel/lib.js?v=9', 'v9');
  sw.net.set(url, ok('lib'));
  eq((await sw.get(url)).res.body, 'lib', '回應內容');
  same(await sw.cached(), [url, BASE + 'karel/lib.js?v=9'].sort(), '兩份都在');
});

test('本站固定版本的第三方檔（karel/pyodide、karel/codemirror）：沒有 ?v= 也當成固定內容，存過就不再連網、不再重寫快取', async () => {
  const sw = boot();
  const fixed = [BASE + 'karel/pyodide/pyodide.asm.wasm', BASE + 'karel/pyodide/python_stdlib.zip', BASE + 'karel/codemirror/lib/codemirror.js'];
  for (const url of fixed) {
    sw.net.set(url, ok('大檔 ' + url));
    eq((await sw.get(url)).res.body, '大檔 ' + url, '第一次連網拿到');
    sw.net.set(url, ok('伺服器上被換過'));
    eq((await sw.get(url)).res.body, '大檔 ' + url, '第二次回快取');
    eq(sw.net.count(url), 1, url + ' 只連網一次');
    eq(await sw.bodyOf(url), '大檔 ' + url, '快取沒被重寫');
  }
  // Karel 自己寫的檔（會改）不在此列：照「沒有 ?v=」的規則，背景重抓
  for (const url of [BASE + 'karel/app.js', BASE + 'karel/worlds.json', BASE + 'pyodide/x.js', BASE + 'js/vendor/qrcode-1.4.4.min.js']) {
    await sw.seed(url, '舊'); sw.net.set(url, ok('新'));
    await sw.get(url);
    eq(sw.net.count(url), 1, url + ' 背景有重抓'); eq(await sw.bodyOf(url), '新', url + ' 快取已換新');
  }
});

/* ---------- 四、頁面 ---------- */

test('頁面（index.html）：第一次連網並存入，快取的鍵不含網址參數（?code= 不同也共用一份）', async () => {
  const sw = boot();
  sw.net.set(BASE + 'index.html?code=ABCD', ok('<html>v1</html>'));
  const r = await sw.get(BASE + 'index.html?code=ABCD');
  eq(r.res.body, '<html>v1</html>', '回應內容');
  same(await sw.cached(), [BASE + 'index.html'], '只存一份，不帶參數');
  sw.net.offline = true;
  eq((await sw.get(BASE + 'index.html?code=WXYZ')).res.body, '<html>v1</html>', '換了代碼也命中同一份');
});

test('頁面（teacher.html）：命中快取先回舊的；背景抓到內容不同，換掉快取並通知開著這一頁的分頁（pdc-update）', async () => {
  const sw = boot(), url = BASE + 'teacher.html';
  await sw.seed(url, '<html>舊</html>');
  sw.net.set(url, ok('<html>新</html>'));
  const mine = sw.openWindow(url + '?screen=1'), other = sw.openWindow(BASE + 'index.html');
  eq((await sw.get(url)).res.body, '<html>舊</html>', '這一次先回舊的');
  eq(await sw.bodyOf(url), '<html>新</html>', '快取已換新');
  same(mine.got, [{ type: 'pdc-update' }], '同一頁的分頁收到通知');
  same(other.got, [], '別頁的分頁不通知');
  same(sw.net.calls, [{ url, opts: { cache: 'no-cache' } }], '背景那一次不帶參數、要求不用瀏覽器快取');
});

test('頁面：背景抓到的內容和手上的一樣，不通知分頁', async () => {
  const sw = boot(), url = BASE + 'index.html';
  await sw.seed(url, '<html>同</html>');
  sw.net.set(url, ok('<html>同</html>'));
  const w = sw.openWindow(url);
  eq((await sw.get(url)).res.body, '<html>同</html>', '回應內容');
  eq(sw.net.count(url), 1, '背景有去問');
  same(w.got, [], '沒有通知');
});

test('頁面：背景抓到錯誤回應（500），不蓋掉快取、不通知分頁', async () => {
  const sw = boot(), url = BASE + 'index.html';
  await sw.seed(url, '<html>好的</html>');
  sw.net.set(url, new FakeResponse('Bad Gateway', { status: 502 }));
  const w = sw.openWindow(url);
  await sw.get(url);
  eq(await sw.bodyOf(url), '<html>好的</html>', '快取沒變');
  same(w.got, [], '沒有通知');
});

test('頁面：網址以 / 結尾（資料夾首頁，帶 ?k= 也一樣）算頁面：快取鍵不含參數，和 index.html 各存各的；命中時背景更新並通知', async () => {
  const sw = boot();
  // 只有帶參數的網址連得到：sw 若把它當成一般檔案，會用完整網址當鍵
  sw.net.set(BASE + '?k=ABC', ok('<html>首頁</html>'));
  eq((await sw.get(BASE + '?k=ABC')).res.body, '<html>首頁</html>', '回應內容');
  same(await sw.cached(), [BASE], '用資料夾網址當鍵，不含參數');
  await sw.seed(BASE + 'index.html', '<html>index</html>');
  // 命中：換一個參數也回同一份；背景用不帶參數的網址問新版，內容不同就換掉並通知開著首頁的分頁
  sw.net.calls.length = 0;
  sw.net.set(BASE, ok('<html>首頁新</html>'));
  const mine = sw.openWindow(BASE + '?k=XYZ'), other = sw.openWindow(BASE + 'index.html');
  eq((await sw.get(BASE + '?k=XYZ')).res.body, '<html>首頁</html>', '換了參數也命中，先回舊的');
  same(sw.net.calls, [{ url: BASE, opts: { cache: 'no-cache' } }], '背景更新：不帶參數、不用瀏覽器快取');
  eq(await sw.bodyOf(BASE), '<html>首頁新</html>', '快取已換新');
  eq(await sw.bodyOf(BASE + 'index.html'), '<html>index</html>', 'index.html 那一份沒被動到');
  same(await sw.cached(), [BASE, BASE + 'index.html'], '還是只有這兩份');
  same(mine.got, [{ type: 'pdc-update' }], '開著首頁的分頁收到通知'); same(other.got, [], 'index.html 的分頁不通知');
});

/* ---------- 五、不經快取的請求 ---------- */

test('非 GET 的請求（POST 等）一律不接手，本站的也一樣', async () => {
  const sw = boot();
  for (const [url, method] of [[BASE + 'index.html', 'POST'], [BASE + 'js/student.js?v=1', 'HEAD'], [API, 'POST']]) {
    eq((await sw.get(url, method)).handled, false, method + ' ' + url + ' 不接手');
  }
  eq(sw.net.calls.length, 0, 'sw 沒有自己連網'); same(await sw.cached(), [], '快取是空的');
});

test('Supabase 與其他網域的 GET、sw.js 自己、blob: 與 data: 網址都不接手', async () => {
  const sw = boot();
  for (const url of [API, 'https://abcdefgh.supabase.co/storage/v1/object/public/a.png', 'https://example.com/lib.js',
    BASE + 'sw.js', 'blob:' + ORIGIN + '/1234-5678', 'data:text/plain,hi']) {
    eq((await sw.get(url)).handled, false, url + ' 不接手');
  }
  eq(sw.net.calls.length, 0, 'sw 沒有自己連網'); same(await sw.cached(), [], '快取是空的');
});

/* ---------- 六、跨網域字體 ---------- */

test('字體檔（fonts.gstatic.com）與宙黑體（cdn.jsdelivr.net）當成固定內容：存過就不再連網', async () => {
  const sw = boot();
  for (const url of [GFONT_FILE, ZEV_CSS]) {
    sw.net.set(url, ok('font ' + url));
    eq((await sw.get(url)).res.body, 'font ' + url, '第一次連網拿到');
    eq((await sw.get(url)).res.body, 'font ' + url, '第二次回快取');
    eq(sw.net.count(url), 1, url + ' 只連網一次');
  }
});

test('Google 字體樣式（fonts.googleapis.com）：先回快取，每次都背景重抓換新', async () => {
  const sw = boot();
  await sw.seed(GFONT_CSS, '@font-face 舊');
  sw.net.set(GFONT_CSS, ok('@font-face 新'));
  eq((await sw.get(GFONT_CSS)).res.body, '@font-face 舊', '先回舊的');
  eq(sw.net.count(GFONT_CSS), 1, '背景有重抓');
  eq(await sw.bodyOf(GFONT_CSS), '@font-face 新', '快取已換新');
});

test('跨網域字體換了網址參數：不會像本站 ?v= 那樣去清同路徑的舊項目', async () => {
  const sw = boot(), other = 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC';
  await sw.seed(other, '別的字體組合');
  sw.net.set(GFONT_CSS, ok('css'));
  await sw.get(GFONT_CSS);
  same(await sw.cached(), [GFONT_CSS, other].sort(), '兩份都在');
});

/* ---------- 七、連網失敗 ---------- */

test('斷網、有快取：頁面、沒帶版本號的檔、字體樣式都照樣回快取，背景更新失敗不出錯', async () => {
  const sw = boot();
  sw.net.offline = true;
  const w = sw.openWindow(BASE + 'index.html');
  for (const url of [BASE + 'index.html', BASE + 'img/cover.png', GFONT_CSS]) {
    await sw.seed(url, '離線 ' + url);
    const r = await sw.get(url);
    eq(r.error, undefined, url + ' 沒有錯誤'); eq(r.res.body, '離線 ' + url, url + ' 回快取');
    eq(await sw.bodyOf(url), '離線 ' + url, url + ' 快取還在');
  }
  same(w.got, [], '沒有誤報有新版本');
});

test('斷網、沒有快取：頁面與檔案都沒有後備畫面，錯誤直接傳給瀏覽器，也不留下任何快取', async () => {
  const sw = boot();
  sw.net.offline = true;
  for (const url of [BASE + 'index.html', BASE + 'js/student.js?v=101', BASE + 'img/cover.png', GFONT_FILE]) {
    const r = await sw.get(url);
    eq(r.handled, true, url + ' 由 sw 接手'); eq(r.res, undefined, url + ' 沒有回應');
    eq(r.error && r.error.name, 'TypeError', url + ' 連網錯誤原樣傳出');
  }
  same(await sw.cached(), [], '快取是空的');
});

test('伺服器回錯誤（404、500）而且沒有快取：錯誤回應照樣交給頁面，但不存', async () => {
  const sw = boot();
  for (const [url, status] of [[BASE + 'index.html', 500], [BASE + 'js/nope.js?v=1', 404], [BASE + 'img/nope.png', 404]]) {
    sw.net.set(url, new FakeResponse('err', { status }));
    eq((await sw.get(url)).res.status, status, url + ' 回應狀態');
  }
  same(await sw.cached(), [], '快取是空的');
});

/* ---------- 八、看不到狀態碼的回應（opaque）不存 ---------- */

test('看不到狀態碼的 opaque 回應不存：宙黑體樣式這一次拿到什麼就交給頁面，下一次開頁會再連網，不會被一份壞的卡住', async () => {
  const sw = boot();
  // 跨網域又沒帶 crossorigin 的請求，回應是 opaque：就算其實是 CDN 的錯誤頁，sw 也分不出來
  sw.net.set(ZEV_CSS, opaque());
  eq((await sw.get(ZEV_CSS)).res.type, 'opaque', '第一次：opaque 照樣交給頁面');
  same(await sw.cached(), [], '但不存進快取');
  // CDN 恢復正常（網頁的 <link> 帶 crossorigin，拿到看得到狀態碼的回應）就存，之後才當成固定內容
  sw.net.set(ZEV_CSS, ok('@font-face 正常'));
  eq((await sw.get(ZEV_CSS)).res.body, '@font-face 正常', '下一次重新連網，拿到正常的');
  eq(sw.net.count(ZEV_CSS), 2, '有再連網');
  same(await sw.cached(), [ZEV_CSS], '正常的才存');
  eq((await sw.get(ZEV_CSS)).res.body, '@font-face 正常', '之後回快取'); eq(sw.net.count(ZEV_CSS), 2, '不再連網');
});

test('宙黑體樣式看得到狀態碼之後：CDN 回錯誤（503）不存，下一次開頁再試', async () => {
  const sw = boot();
  sw.net.set(ZEV_CSS, new FakeResponse('Service Unavailable', { status: 503, type: 'cors' }));
  eq((await sw.get(ZEV_CSS)).res.status, 503, '錯誤回應照樣交給頁面');
  same(await sw.cached(), [], '不存');
  sw.net.set(ZEV_CSS, new FakeResponse('@font-face 正常', { type: 'cors' }));
  eq((await sw.get(ZEV_CSS)).res.body, '@font-face 正常', '下一次拿到正常的');
  same(await sw.cached(), [ZEV_CSS], '存進快取');
});

test('Google 字體樣式背景重抓到 opaque 回應：不存，原本好的那一份留著', async () => {
  const sw = boot();
  await sw.seed(GFONT_CSS, '@font-face 好的');
  sw.net.set(GFONT_CSS, opaque());
  eq((await sw.get(GFONT_CSS)).res.body, '@font-face 好的', '這一次回好的');
  eq(sw.net.count(GFONT_CSS), 1, '背景有重抓');
  eq(await sw.bodyOf(GFONT_CSS), '@font-face 好的', '快取沒被 opaque 蓋掉');
  eq((await sw.get(GFONT_CSS)).res.body, '@font-face 好的', '下一次開頁還是好的');
});

test('預先快取遇到 opaque 回應也不存', async () => {
  const sw = boot();
  sw.net.set(ZEV_CSS, opaque()); sw.net.set(GFONT_CSS, opaque());
  await sw.message({ type: 'pdc-precache', urls: [ZEV_CSS, GFONT_CSS] });
  same(await sw.cached(), [], '快取是空的');
});

test('網頁裡跨網域的字體樣式 <link> 都帶 crossorigin="anonymous"（sw.js 才看得到狀態碼）；連到同一個來源的 preconnect 也帶 crossorigin', () => {
  for (const f of ['index.html', 'teacher.html', 'qr.html']) {
    const html = fs.readFileSync(root + f, 'utf8');
    const sheets = html.match(/<link rel="stylesheet" href="https:\/\/[^>]*>/g) || [];
    if (f !== 'qr.html') eq(sheets.length, 2, f + ' 的跨網域樣式數量（Google 字體、宙黑體）');
    for (const tag of sheets) eq(/ crossorigin="anonymous">$/.test(tag), true, f + '：' + tag.slice(0, 70) + '… 要帶 crossorigin="anonymous"');
    for (const tag of html.match(/<link rel="preconnect"[^>]*>/g) || []) eq(/ crossorigin>$/.test(tag), true, f + '：' + tag + ' 要帶 crossorigin');
  }
});

test('qr.html 用本站的 QR 程式（js/vendor），不連其他網域的程式；qrcode 的用法和原本一樣畫得出 SVG', () => {
  const html = fs.readFileSync(root + 'qr.html', 'utf8');
  const srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  same(srcs, ['js/vendor/qrcode-1.4.4.min.js'], 'qr.html 載入的程式');
  eq(/cdnjs/.test(html), false, '不再連 cdnjs');
  // 照 qr.html 裡的寫法實際跑一次
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(root + 'js/vendor/qrcode-1.4.4.min.js', 'utf8'), ctx);
  const call = html.match(/const qr = qrcode\(0, "M"\); qr\.addData\(url\); qr\.make\(\); svg = qr\.createSvgTag\(\{ cellSize: 6, margin: 0, scalable: true \}\);/);
  eq(!!call, true, 'qr.html 產生 QR 的那一行沒變');
  const svg = vm.runInContext('(() => { const url = "https://school.test/class/index.html?k=abc"; let svg; ' + call[0] + ' return svg; })()', ctx);
  eq(/^<svg [^>]*viewBox="0 0 \d+ \d+"/.test(svg), true, '產生可縮放的 SVG'); eq(/<path d="M/.test(svg), true, 'SVG 裡有畫格子');
});

/* ---------- 九、預先快取（pdc-precache） ---------- */

test('預先快取：網頁交來的清單裡，頁面、本站檔、字體補存進去；Supabase 與其他網域、sw.js、不是網址的字串跳過', async () => {
  const sw = boot();
  const page = BASE + 'index.html', js = BASE + 'js/student.js?v=101', img = BASE + 'img/cover.png';
  for (const url of [page, js, img, GFONT_CSS, GFONT_FILE, ZEV_CSS, API, BASE + 'sw.js', 'https://example.com/x.js']) sw.net.set(url, ok('內容 ' + url));
  await sw.seed(BASE + 'js/student.js?v=100', '舊版');
  await sw.message({ type: 'pdc-precache', urls: [page + '?code=ABCD', js, img, GFONT_CSS, GFONT_FILE, ZEV_CSS, API, BASE + 'sw.js', 'https://example.com/x.js', '不是網址', 42] });
  same(await sw.cached(), [page, js, img, GFONT_CSS, GFONT_FILE, ZEV_CSS].sort(), '存進去的項目（舊版 student.js 已清掉）');
  same(sw.net.calls.map(c => c.url).sort(), [page, js, img, GFONT_CSS, GFONT_FILE, ZEV_CSS].sort(), '只連了該存的網址，頁面不帶參數');
});

test('預先快取：已經在快取裡的不再抓；抓不到或回錯誤的跳過，不影響清單裡其他項目', async () => {
  const sw = boot();
  const have = BASE + 'css/style.css?v=101', page = BASE + 'teacher.html', down = BASE + 'js/down.js?v=101', bad = BASE + 'js/bad.js?v=101', good = BASE + 'js/good.js?v=101';
  // 回 500 的頁面、被轉址的頁面（例如轉到登入頁）也不能存，否則之後每次開都是那一頁錯誤畫面
  const badPage = BASE + 'index.html', movedPage = BASE + 'qr.html';
  await sw.seed(have, '已存'); await sw.seed(page, '<html>已存</html>');
  sw.net.set(have, ok('不該被抓')); sw.net.set(page, ok('不該被抓'));
  sw.net.set(bad, new FakeResponse('err', { status: 500 })); sw.net.set(good, ok('good'));
  sw.net.set(badPage, new FakeResponse('<html>500</html>', { status: 500 })); sw.net.set(movedPage, new FakeResponse('<html>別頁</html>', { redirected: true }));
  await sw.message({ type: 'pdc-precache', urls: [have, page, down, bad, badPage + '?k=ABC', movedPage, good] });
  same(await sw.cached(), [have, good, page].sort(), '快取裡的項目（回 500 或被轉址的頁面沒存）');
  eq(await sw.bodyOf(have), '已存', '已存的沒被換掉'); eq(await sw.bodyOf(page), '<html>已存</html>', '頁面沒被換掉');
  same(sw.net.calls.map(c => c.url).sort(), [bad, badPage, down, good, movedPage].sort(), '只連了還沒存的，頁面不帶參數');
});

test('其他訊息（type 不對、urls 不是陣列、沒有內容）不做任何事', async () => {
  const sw = boot();
  sw.net.set(BASE + 'js/a.js?v=1', ok('a'));
  for (const data of [{ type: 'other', urls: [BASE + 'js/a.js?v=1'] }, { type: 'pdc-precache', urls: BASE + 'js/a.js?v=1' }, { type: 'pdc-precache' }, null, undefined, 'pdc-precache']) await sw.message(data);
  eq(sw.net.calls.length, 0, '沒有連網'); same(await sw.cached(), [], '快取是空的');
});
