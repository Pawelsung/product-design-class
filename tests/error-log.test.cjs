/* 線上錯誤記錄（js/error-log.js）：只留最近 50 筆、重複的合併、訊息截短、網址去參數、
   localStorage 壞掉不丟錯、rpc 的伺服器錯誤會記下且回傳不變、不存敏感欄位。
   執行：node --test tests/error-log.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const KEY = 'pdc-errlog:v1';

/* 假的瀏覽器環境。opt.ls：'ok'（預設）、'throw'（讀寫都丟錯）、'none'（沒有 localStorage） */
function make(opt = {}) {
  const store = new Map(), listeners = {};
  let now = 1800000000000;
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  const ls = opt.ls === 'throw'
    ? { getItem() { throw new Error('壞了'); }, setItem() { throw new Error('滿了'); }, removeItem() { throw new Error('壞了'); } }
    : { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } };
  const ctx = vm.createContext({
    console, Math, JSON, Promise, Date: FakeDate, URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    document: { currentScript: { src: 'https://class.example/js/error-log.js?v=20261222-15' } },
    location: Object.assign({ origin: 'https://class.example', pathname: '/index.html', search: '?c=123456&k=SECRETKEY' }, opt.location || {})
  });
  if (opt.ls !== 'none') ctx.localStorage = ls;
  ctx.window = ctx;
  ctx.addEventListener = (k, f) => { (listeners[k] = listeners[k] || []).push(f); };
  vm.runInContext(read('js/error-log.js'), ctx, { filename: 'error-log.js' });
  return {
    ctx, store, listeners,
    E: vm.runInContext('ERRLOG', ctx),
    tick(ms) { now += ms; },
    fire(k, ev) { (listeners[k] || []).forEach(f => f(ev)); },
    saved() { return JSON.parse(store.get(KEY) || '[]'); }
  };
}

test('環形緩衝：最多留 50 筆，丟掉最舊的', () => {
  const m = make();
  for (let i = 1; i <= 60; i++) m.E.add('error', { message: '第 ' + i + ' 個錯誤' });
  const list = m.E.list();
  assert.equal(list.length, 50);
  assert.equal(list[0].msg, '第 11 個錯誤');
  assert.equal(list[49].msg, '第 60 個錯誤');
  assert.equal(m.saved().length, 50, 'localStorage 裡也只有 50 筆');
  assert.deepEqual([...m.store.keys()], [KEY], '只寫自己的鍵');
});

test('同一則錯誤短時間內重複：合併計數，不洗掉別的紀錄', () => {
  const m = make();
  m.E.add('error', { message: '別的錯誤' });
  for (let i = 0; i < 200; i++) { m.E.add('server', { fn: 'poll', message: 'boom' }); m.tick(1000); }
  let list = m.E.list();
  assert.equal(list.length, 2);
  assert.equal(list[0].msg, '別的錯誤');
  assert.equal(list[1].n, 200);
  assert.ok(list[1].last > list[1].t, '記下最後一次出現的時間');
  // 隔很久才再出現，算新的一筆
  m.tick(5 * 60000);
  m.E.add('server', { fn: 'poll', message: 'boom' });
  list = m.E.list();
  assert.equal(list.length, 3);
  assert.equal(list[2].n, 1);
  // 訊息一樣但來源不同，不合併
  m.E.add('server', { fn: 'submit', message: 'boom' });
  assert.equal(m.E.list().length, 4);
});

test('訊息與堆疊截短，網址去掉參數', () => {
  const m = make();
  m.E.add('error', {
    message: 'x'.repeat(1000),
    source: 'https://class.example/js/student.js?v=20261222-15',
    line: 12, col: 7,
    stack: 'Error: 壞了\n    at f (https://class.example/js/student.js?v=20261222-15:12:7)\n' + 'y'.repeat(1000)
  });
  m.E.add('error', { message: '讀不到 https://class.example/index.html?c=123456&k=SECRETKEY 這一頁' });
  const [a, b] = m.E.list();
  assert.ok(a.msg.length <= 301, '訊息最多 300 字加刪節號');
  assert.ok(a.stack.length <= 301);
  assert.equal(a.src, '/js/student.js');
  assert.equal(a.line, 12);
  assert.equal(a.col, 7);
  assert.match(a.stack, /student\.js:12:7\)/, '行號還在');
  assert.doesNotMatch(a.stack, /\?v=/);
  assert.equal(b.msg, '讀不到 https://class.example/index.html 這一頁');
  const raw = JSON.stringify(m.saved());
  assert.doesNotMatch(raw, /123456|SECRETKEY/);
});

test('每筆記下時間、種類、頁面種類、版本；學生頁的頁面代號與座號拿得到才記', () => {
  // student.js 還沒載入（沒有 S）：略過頁面代號與座號，不丟錯
  const early = make();
  early.E.add('error', { message: '還沒載入 student.js' });
  const a = early.E.list()[0];
  assert.equal(a.t, 1800000000000);
  assert.equal(a.kind, 'error');
  assert.equal(a.view, 'student');
  assert.equal(a.ver, '20261222-15');
  assert.ok(!('page' in a) && !('seat' in a) && !('lesson' in a));
  // 分成兩個環境測：node:vm 的沙箱裡，先讀不到、之後才宣告的全域 const 會一直讀不到（瀏覽器沒有這個問題）
  const m = make();
  vm.runInContext('const S = { seat: 7, name: "王小明", session: { lesson: 2, label: "801", state: { page: "2-7" } } };', m.ctx);
  m.E.add('error', { message: '載入之後' });
  const b = m.E.list()[0];
  assert.equal(b.page, '2-7');
  assert.equal(b.seat, 7);
  assert.equal(b.lesson, '2');
  assert.doesNotMatch(JSON.stringify(m.saved()), /王小明|801/);
  // 還沒登入（座號是 null）、狀態不完整也不丟錯
  const n = make();
  vm.runInContext('const S = { seat: null, session: null };', n.ctx);
  n.E.add('error', { message: '登入前' });
  assert.ok(!('seat' in n.E.list()[0]) && !('page' in n.E.list()[0]));
});

test('控制台與投影分得出來，不記座號', () => {
  const c = make({ location: { pathname: '/teacher.html', search: '' } });
  vm.runInContext('const T = { token: "TEACHER-TOKEN", session: { lesson: 1, state: { page: "1-3" } } };', c.ctx);
  c.E.add('error', { message: 'a' });
  assert.equal(c.E.list()[0].view, 'console');
  assert.equal(c.E.list()[0].page, '1-3');
  assert.ok(!('seat' in c.E.list()[0]));
  assert.doesNotMatch(JSON.stringify(c.saved()), /TEACHER-TOKEN/);
  const s = make({ location: { pathname: '/teacher.html', search: '?mode=screen&s=abc' } });
  s.E.add('error', { message: 'a' });
  assert.equal(s.E.list()[0].view, 'screen');
});

test('備課試上的兩張網頁：分得出控制台、投影、學生頁，另外標出是試上；正式的頁沒有這個標記', () => {
  const views = [
    ['/try.html', '', 'console', true], ['/try.html', '?s=abc', 'console', true], ['/try.html', '?s=abc&mode=screen', 'screen', true],
    ['/class/try.html', '', 'console', true], ['/try-student.html', '?c=0123&seat=3', 'student', true],
    ['/teacher.html', '', 'console', undefined], ['/teacher.html', '?mode=screen', 'screen', undefined],
    ['/index.html', '', 'student', undefined], ['/', '', 'student', undefined], ['/retry.html', '', 'student', undefined]
  ];
  for (const [pathname, search, view, isTry] of views) {
    const m = make({ location: { pathname, search } });
    m.E.add('error', { message: 'a' });
    const e = m.E.list()[0];
    assert.equal(e.view, view, pathname + search);
    assert.equal(e.try, isTry, pathname + search);
    assert.equal('try' in e, !!isTry, pathname + search);
    assert.equal(/｜備課試上/.test(m.E.text()), !!isTry, pathname + search);
  }
});

test('試上的控制台記課堂頁面，不記座號；同一則錯誤在試上和真的上課各記一筆，不合併', () => {
  const m = make({ location: { pathname: '/try.html', search: '' } });
  vm.runInContext('const T = { session: { lesson: 1, state: { page: "1-3" } } };', m.ctx);
  // 同一台裝置剛才在正式頁也記過一樣的錯誤
  m.store.set(KEY, JSON.stringify([{ t: 1800000000000, kind: 'error', msg: 'a', view: 'console', n: 1 }]));
  m.E.add('error', { message: 'a' });
  m.E.add('error', { message: 'a' });
  const [real, tried] = m.E.list();
  assert.equal(m.E.list().length, 2);
  assert.equal(real.n, 1);
  assert.equal(tried.n, 2);
  assert.equal(tried.page, '1-3');
  assert.ok(!('seat' in tried));
});

test('不存敏感欄位：只留白名單欄位，像金鑰或憑證的字串會遮掉', () => {
  const m = make();
  m.E.add('server', {
    fn: 'student_login', message: 'bad token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF123 for 123e4567-e89b-12d3-a456-426614174000 sb_publishable_ABCDEFGHIJKLMNOP',
    name: '王小明', answer: '我的作答', token: 'TOK', code: '998877', args: { p_code: '998877' }
  });
  const e = m.E.list()[0];
  assert.deepEqual(Object.keys(e).sort(), ['fn', 'kind', 'msg', 'n', 't', 'ver', 'view']);
  const raw = JSON.stringify(m.saved());
  assert.doesNotMatch(raw, /王小明|我的作答|TOK|998877|eyJ|123e4567|sb_publishable/);
  assert.equal(e.fn, 'student_login');
});

test('localStorage 壞掉或不存在：不丟錯，這次開著的期間還查得到', () => {
  for (const ls of ['throw', 'none']) {
    const m = make({ ls });
    assert.doesNotThrow(() => { m.E.add('error', { message: 'a' }); m.E.add('error', { message: 'a' }); m.E.add('error', { message: 'b' }); });
    assert.equal(m.E.list().length, 2);
    assert.equal(m.E.list()[0].n, 2);
    assert.doesNotThrow(() => m.E.text());
    assert.doesNotThrow(() => m.E.clear());
    assert.equal(m.E.list().length, 0);
  }
  // 存的內容被弄壞也不丟錯
  const m = make();
  m.store.set(KEY, '{不是 JSON');
  assert.doesNotThrow(() => m.E.add('error', { message: 'a' }));
  m.store.set(KEY, '"字串"');
  assert.doesNotThrow(() => m.E.add('error', { message: 'b' }));
  assert.equal(m.E.list().length, 1);
});

test('奇怪的輸入不丟錯', () => {
  const m = make();
  const bad = { get message() { throw new Error('讀不到'); } };
  const noStr = { toString() { throw new Error('轉不了'); } };
  assert.doesNotThrow(() => {
    m.E.add(); m.E.add(null, null); m.E.add('error', 'just a string'); m.E.add({}, 42);
    m.E.add('error', bad); m.E.add('error', { message: noStr, source: noStr, stack: noStr });
    m.E.add('Bad Kind!', { message: 'x' });
  });
  assert.ok(m.E.list().some(x => x.msg === 'just a string'));
  assert.ok(m.E.list().some(x => x.kind === 'other'));
});

test('攔 window 的 error、unhandledrejection 與檔案載入失敗', () => {
  const m = make();
  assert.ok(m.listeners.error && m.listeners.unhandledrejection);
  const err = new Error('x is not defined');
  m.fire('error', { message: 'Uncaught ReferenceError: x is not defined', filename: 'https://class.example/js/teacher.js?v=1', lineno: 99, colno: 3, error: err });
  m.fire('unhandledrejection', { reason: new Error('沒接住') });
  m.fire('unhandledrejection', { reason: 'plain reason' });
  m.fire('unhandledrejection', {});
  m.fire('error', { target: { tagName: 'SCRIPT', src: 'https://class.example/js/tools.js?v=1' } });
  assert.doesNotThrow(() => { m.fire('error', null); m.fire('unhandledrejection', null); });
  const list = m.E.list();
  assert.deepEqual(list.slice(0, 5).map(x => x.kind), ['error', 'promise', 'promise', 'promise', 'resource']);
  assert.equal(list[0].src, '/js/teacher.js');
  assert.equal(list[0].line, 99);
  assert.equal(list[1].msg, '沒接住');
  assert.equal(list[2].msg, 'plain reason');
  assert.equal(list[4].src, '/js/tools.js');
});

test('list 回傳的是副本；clear 清空；text 回傳純文字', () => {
  const m = make();
  m.E.add('server', { fn: 'poll', message: 'boom' });
  m.E.add('server', { fn: 'poll', message: 'boom' });
  m.E.list()[0].msg = '被改了';
  assert.equal(m.E.list()[0].msg, 'boom');
  const t = m.E.text();
  assert.equal(typeof t, 'string');
  assert.match(t, /共 1 筆/);
  assert.match(t, /poll：boom/);
  assert.match(t, /共 2 次/);
  assert.match(t, /學生頁/);
  assert.match(t, /版本 20261222-15/);
  m.E.clear();
  assert.equal(m.E.list().length, 0);
  assert.ok(!m.store.has(KEY));
  assert.match(m.E.text(), /共 0 筆/);
});

/* ---------- common.js 的 rpc() ---------- */
const rpcSrc = read('js/common.js').split('/* 連不上時重試的間隔')[0];
function withRpc(m, fetchImpl) {
  m.ctx.fetch = fetchImpl;
  vm.runInContext(rpcSrc, m.ctx, { filename: 'common.js' });
  return vm.runInContext('rpc', m.ctx);
}
const reply = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
const plain = v => JSON.parse(JSON.stringify(v));

test('rpc：伺服器錯誤會記一筆，回傳值和原本一樣', async () => {
  const m = make();
  const rpc = withRpc(m, reply(400, { message: 'column "x" does not exist', code: '42703' }));
  const r = await rpc('student_submit', { p_code: '998877', p_data: { answer: '我的作答' } });
  assert.deepEqual(plain(r), { ok: false, error: 'SERVER', detail: 'column "x" does not exist' });
  const list = m.E.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'server');
  assert.equal(list[0].fn, 'student_submit');
  assert.equal(list[0].msg, 'column "…" does not exist', '記錄裡引號內的字遮掉；rpc 回傳的 detail 不變');
  assert.doesNotMatch(JSON.stringify(m.saved()), /998877|我的作答|sb_publishable/);
});

test('rpc：成功、已知的錯誤代碼、網路失敗都不記，回傳不變', async () => {
  const m = make();
  assert.deepEqual(plain(await withRpc(m, reply(200, { ok: true, now: 5 }))('poll', {})), { ok: true, now: 5 });
  for (const code of ['TEACHER_AUTH', 'NOT_ACTIVE', 'NO_SESSION']) {
    const mm = make();
    assert.deepEqual(plain(await withRpc(mm, reply(400, { message: code }))('x', {})), { ok: false, error: code, detail: code });
    assert.equal(mm.E.list().length, 0);
  }
  const n = make();
  assert.deepEqual(plain(await withRpc(n, async () => { throw new Error('offline'); })('poll', {})), { ok: false, error: 'NETWORK' });
  assert.equal(m.E.list().length, 0);
  assert.equal(n.E.list().length, 0);
});

test('rpc：沒有載入 error-log.js，或它壞掉，rpc 照常回傳', async () => {
  const mk = () => vm.createContext({ console, JSON, Promise, AbortController, setTimeout, clearTimeout, fetch: reply(500, 'Internal Server Error') });
  const a = mk();
  vm.runInContext(rpcSrc, a);
  assert.deepEqual(plain(await vm.runInContext('rpc', a)('x', {})), { ok: false, error: 'SERVER', detail: 'Internal Server Error' });
  const b = mk();
  vm.runInContext('const ERRLOG = { add() { throw new Error("壞了"); } };', b);
  vm.runInContext(rpcSrc, b);
  assert.deepEqual(plain(await vm.runInContext('rpc', b)('x', {})), { ok: false, error: 'SERVER', detail: 'Internal Server Error' });
});

/* ---------- 網頁載入順序 ---------- */
test('index.html、teacher.html 都載入 error-log.js，排在其他本站程式之前，版本號和其他檔案一樣', () => {
  for (const f of ['index.html', 'teacher.html']) {
    const html = read(f);
    const own = [...html.matchAll(/<script src="(js\/(?!vendor\/)[^"?]+)\?v=([^"]+)"/g)].map(x => [x[1], x[2]]);
    assert.equal(own[0][0], 'js/error-log.js', f + '：error-log.js 要最先載入');
    assert.equal(new Set(own.map(x => x[1])).size, 1, f + '：版本號要一致');
    assert.ok(html.indexOf('js/error-log.js') < html.indexOf('js/common.js'));
  }
});

test('這一輪不加任何畫面入口：學生頁、控制台的程式沒有用到 ERRLOG', () => {
  const { pageParts } = require('./helpers/env.cjs');
  for (const f of [...pageParts('student'), ...pageParts('teacher'), 'js/records.js', 'js/class-manager.js']) assert.doesNotMatch(read(f), /ERRLOG/, f);
});

test('伺服器訊息與字串型的 Promise 理由：只留第一行，括號、引號、大括號裡的內容遮掉', () => {
  const m = make();
  m.E.add('server', { fn: 'lesson_submit', message: 'duplicate key: Key (name)=(王小明) already exists\nDETAIL: 第二行 王小明' });
  m.E.add('server', { fn: 'lesson_submit', message: 'invalid input syntax for type json: {"answer":"我的作答"}' });
  m.fire('unhandledrejection', { reason: '存檔失敗 "我的作答" 「王小明」' });
  const raw = JSON.stringify(m.saved());
  assert.doesNotMatch(raw, /王小明|我的作答|第二行/);
  assert.equal(m.E.list()[0].msg, 'duplicate key: Key (…)=(…) already exists');
  assert.ok(m.E.list().every(x => x.msg.length <= 121));
});

test('圖片內容與相對網址的參數不記：data:、blob: 只留種類，?c= ?k= 的值遮掉', () => {
  const m = make();
  m.fire('error', { target: { tagName: 'IMG', src: 'data:image/png;base64,HANDWRITING' } });
  m.fire('error', { target: { tagName: 'IMG', src: 'blob:https://class.example/abc-def' } });
  m.E.add('error', { message: 'index.html?c=123456&k=SECRETKEY failed, img data:image/png;base64,HANDWRITING' });
  const raw = JSON.stringify(m.saved());
  assert.doesNotMatch(raw, /HANDWRITING|abc-def|123456|SECRETKEY/);
  assert.deepEqual(m.E.list().slice(0, 2).map(x => x.src), ['data:', 'blob:']);
});

test('別的分頁清空記錄後，這一頁不會把舊記錄帶回來', () => {
  const m = make();
  m.E.add('error', { message: 'a' });
  m.store.delete(KEY);
  assert.equal(m.E.list().length, 0);
});
