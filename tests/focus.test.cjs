// 離開提醒：示範資料庫的規則（和 db/focus_alert.sql 同一套）、老師控制台／投影的顯示、學生端什麼時候算離開
const vm = require('vm'), fs = require('fs');
const root = require('path').join(__dirname, '../');
const eq = (a, b, m) => { if (a !== b) throw Error(m + '：預期 ' + b + '，實際 ' + a); };
const has = (s, part, m) => { if (!String(s).includes(part)) throw Error(m + '：找不到「' + part + '」\n' + s); };
const lacks = (s, part, m) => { if (String(s).includes(part)) throw Error(m + '：不該有「' + part + '」\n' + s); };
const mkStore = o => ({ getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } });
const fakeEl = () => ({ remove() {}, setAttribute() {}, addEventListener() {}, querySelector: () => ({ addEventListener() {}, focus() {} }), click() {}, style: {} });

/* ---------- 一、老師端（示範資料庫＋畫面） ---------- */
async function teacherSide() {
  const store = {}, sstore = {};
  const ctx = vm.createContext({
    URLSearchParams, URL, console, Date, Math, JSON, Promise,
    location: { search: '', hostname: 'localhost', href: 'http://localhost:8000/teacher.html', pathname: '/teacher.html' },
    localStorage: mkStore(store), sessionStorage: mkStore(sstore),
    document: { getElementById: () => null, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null, createElement: () => fakeEl(), body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} } },
    navigator: { userAgent: '' }, addEventListener: () => {}, setTimeout, clearTimeout, setInterval: () => 0,
    fetch: () => { throw Error('no network in tests'); }, Blob: function () {}, qrcode: () => ({ addData() {}, make() {}, createSvgTag: () => '' })
  });
  ctx.window = ctx;
  for (const f of ['content', 'catalog', 'art', 'common', 'focus', 'tools', 'makeup', 'demo', 'class-manager', 'qr-desk', ...require("./helpers/env.cjs").partNames("teacher")])
    vm.runInContext(fs.readFileSync(root + 'js/' + f + '.js', 'utf8').replace(/\nboot\(\);/, ''), ctx);
  ctx.URL.createObjectURL = () => 'blob:x'; ctx.URL.revokeObjectURL = () => {};

  const run = code => vm.runInContext(`(async () => { ${code} })()`, ctx);
  const back = (ms) => run(`const db = JSON.parse(localStorage.getItem('pdc-demo-db')); db.focus.forEach(f => { if (f.end_ms == null) f.since_ms -= ${ms}; }); localStorage.setItem('pdc-demo-db', JSON.stringify(db));`);
  await run(`
    const r = await rpc('lesson_create', { p_token: 'demo', p_lesson: 2, p_label: '九年 1 班', p_seats: 3, p_groups: { 1: 1, 2: 1, 3: 2 }, p_reps: {}, p_ai: {}, p_state: { page: '2-0', pages: {} } });
    globalThis.SID = r.id; globalThis.CODE = r.code;
    for (const [seat, dev] of [[1, 'dev-aaaaaaaaaaaaaaaa1'], [2, 'dev-aaaaaaaaaaaaaaaa2'], [3, 'dev-aaaaaaaaaaaaaaaa3']]) await rpc('lesson_join', { p_code: r.code, p_seat: seat, p_device: dev });
  `);
  const F = (dev, away, kind, page, free) => run(`globalThis.OUT = await rpc('lesson_focus', { p_code: CODE, p_device: '${dev}', p_away: ${away}, p_kind: ${kind ? `'${kind}'` : null}, p_page: '${page || '2-0'}', p_free: ${!!free} });`).then(() => ctx.OUT);
  const away = () => run(`globalThis.OUT = await rpc('lesson_teacher_focus', { p_token: 'demo', p_id: SID });`).then(() => ctx.OUT.away);
  const log = () => run(`globalThis.OUT = await rpc('lesson_teacher_focus', { p_token: 'demo', p_id: SID, p_log: true });`).then(() => ctx.OUT.log);

  // 資料庫規則
  eq((await F('dev-aaaaaaaaaaaaaaaa1', true, 'nope')).error, 'BAD_INPUT', '不認得的離開方式');
  eq((await F('dev-nobody-xxxxxxxxx', true, 'hidden')).error, 'NOT_ACTIVE', '沒登入的平板不能記');
  await F('dev-aaaaaaaaaaaaaaaa1', true, 'hidden');
  eq((await away()).length, 1, '離開後老師看得到');
  eq((await F('dev-aaaaaaaaaaaaaaaa1', false)).secs, 0, '馬上回來');
  eq((await log()).length, 0, '不到 5 秒的離開不留紀錄');
  await F('dev-aaaaaaaaaaaaaaaa1', true, 'hidden'); await back(12000);
  const r1 = await F('dev-aaaaaaaaaaaaaaaa1', false);
  if (r1.secs < 12) throw Error('回來時回報離開秒數：' + r1.secs);
  eq((await log()).length, 1, '超過 5 秒留一筆');
  eq((await away()).length, 0, '回來後不在離開名單');
  await F('dev-aaaaaaaaaaaaaaaa2', true, 'blur'); await F('dev-aaaaaaaaaaaaaaaa2', true, 'hidden');
  eq((await away()).filter(a => a.seat === 2).length, 1, '同一台連續回報離開只算一筆還開著的');
  await F('dev-aaaaaaaaaaaaaaaa3', true, 'gemini', '2-8');
  await run(`const db = JSON.parse(localStorage.getItem('pdc-demo-db')); db.devices.find(d => d.device === 'dev-aaaaaaaaaaaaaaaa2').status = 'revoked'; localStorage.setItem('pdc-demo-db', JSON.stringify(db));`);
  eq((await away()).map(a => a.seat).join(), '3', '被登出的平板不算離開中');
  eq((await F('dev-aaaaaaaaaaaaaaaa2', false)).error, 'NOT_ACTIVE', '被登出的平板回報回來');
  await run(`const db = JSON.parse(localStorage.getItem('pdc-demo-db')); db.devices.find(d => d.device === 'dev-aaaaaaaaaaaaaaaa2').status = 'active'; localStorage.setItem('pdc-demo-db', JSON.stringify(db));`);
  eq((await away()).map(a => a.seat).join(), '3', '登出時已經結束的舊紀錄，重新登入後不會復活');
  await run(`const db = JSON.parse(localStorage.getItem('pdc-demo-db')); db.sessions.find(x => x.id === SID).state.focus = { free: { '2-5': true } }; localStorage.setItem('pdc-demo-db', JSON.stringify(db));`);
  await F('dev-aaaaaaaaaaaaaaaa1', true, 'hidden', '2-5', false);
  eq((await away()).find(a => a.seat === 1).free, true, '可以離開的頁由課堂狀態決定，不看學生送來的值');

  // 控制台畫面
  const G = n => vm.runInContext(n, ctx), T = G('T'), FT = G('FocusTeacher'), now = G('Clock').now();
  T.sid = ctx.SID; T.mode = 'console';
  T.session = { id: ctx.SID, code: ctx.CODE, lesson: 2, seats: 3, groups: { 1: 1, 2: 1, 3: 2 }, state: { page: '2-0', pages: {} }, class_label: '九年 1 班' };
  T.devices = [1, 2, 3].map(seat => ({ seat, status: 'active', device: 'd' + seat, seen_ms: now }));
  FT.apply({ ok: true, away: [{ seat: 2, kind: 'hidden', page: '2-0', free: false, since_ms: now - 2000 }] });
  eq(FT.alert(), '', '離開不到 5 秒不提醒');
  eq(FT.badge(), '', '不到 5 秒標頭也不顯示');
  FT.apply({ ok: true, away: [{ seat: 2, kind: 'hidden', page: '2-0', free: false, since_ms: now - 20000 }, { seat: 3, kind: 'gemini', page: '2-8', free: false, since_ms: now - 40000 }, { seat: 1, kind: 'blur', page: '2-0', free: true, since_ms: now - 30000 }] });
  let al = FT.alert();
  has(al, '離開課堂頁面：1 人', '紅色提示人數'); has(al, '2 號', '紅色提示座號'); has(al, '切到別的畫面', '寫出離開方式');
  has(al, '3 號用 Gemini', 'Gemini 列在允許的離開'); has(al, '1 號查資料', '可以離開的頁列在允許的離開');
  has(FT.badge(), '離開 1 人', '標頭紅色小標');
  T.devices[0].seen_ms = now - 60000;
  lacks(FT.alert(), '斷線', '已經在離開名單的不再算斷線');
  FT.apply({ ok: true, away: [] });
  has(FT.alert(), '斷線：1 號', '太久沒連線又沒離開紀錄算斷線');
  T.devices[0].seen_ms = now;
  FT.apply({ ok: false });
  eq(FT.alert(), '', '讀不到離開資料就當作沒人離開');

  // 投影
  FT.apply({ ok: true, away: [{ seat: 2, kind: 'hidden', since_ms: now - 20000 }, { seat: 5, kind: 'blur', since_ms: now - 9000 }, { seat: 3, kind: 'gemini', since_ms: now - 40000 }] });
  has(FT.screen(), '2 人離開課堂頁面', '投影預設只顯示人數');
  T.session.state.focus = { show: 'seat' }; has(FT.screen(), '離開課堂頁面：2、5 號', '投影顯示座號（不含 Gemini）');
  T.session.state.focus = { show: 'off' }; eq(FT.screen(), '', '投影不顯示');
  T.session.state.focus = { off: true }; eq(FT.screen() + FT.alert() + FT.badge(), '', '整堂關閉時都不顯示');
  has(FT.settings(ctx.pageById(2, '2-0')), '打開離開提醒', '關閉時設定區可以重新打開');
  T.session.state.focus = { free: { '2-0': true } };
  has(FT.settings(ctx.pageById(2, '2-0')), 'checked', '這一頁可以離開的勾勾');
  FT.apply({ ok: true, away: [{ seat: 2, kind: 'hidden', page: '2-0', free: false, since_ms: now - 20000 }] });
  eq(FT.badge(), '', '學生離開後老師才打開這頁可以離開，也不再提醒');
  T.session.state = { page: '2-1', pages: {} }; // 封面頁（登入）沒有最下面一列，換到上課的頁
  has(ctx.screenView(), 'sc-away', '投影畫面放進離開小框');
  has(ctx.consoleView(), 'focus-alert', '控制台放進紅色提示');

  // 課後紀錄
  T.focusLog = null; has(FT.record(), '讀取離開紀錄', '還沒讀取時顯示按鈕');
  T.focusLog = [
    { seat: 4, kind: 'hidden', page: '2-1', free: false, since_ms: now - 300000, end_ms: now - 240000 },
    { seat: 4, kind: 'blur', page: '2-3', free: false, since_ms: now - 100000, end_ms: now - 90000 },
    { seat: 7, kind: 'gemini', page: '2-8', free: false, since_ms: now - 200000, end_ms: now - 80000 },
    { seat: 9, kind: 'hidden', page: '2-5', free: false, since_ms: now - 30000, end_ms: null }];
  T.focusLogSid = T.sid; T.focusLogAt = now; T.focusLogEnd = null;
  const rec = FT.record();
  has(rec, '4 號</b>　離開 2 次・共 1 分 10 秒', '每人離開次數和總時間');
  has(rec, '7 號</b>　<span class="muted">沒有離開</span>', '只用 Gemini 不算離開');
  has(rec, '允許的離開 1 次・2 分', '允許的離開另外列');
  has(rec, '還沒回來', '還沒回來的標出來');
  let csvParts;
  ctx.Blob = function (parts) { csvParts = parts; };
  FT.csv();
  const csv = csvParts.join('');
  has(csv, '座號,開始時間,回來時間,離開秒數,頁,離開方式,是否允許', 'CSV 欄位'); has(csv, '用 Gemini', 'CSV 寫離開方式'); has(csv, '課程連結', 'CSV 寫允許原因');
  eq(csv.split('\r\n').length, 5, 'CSV 一筆一行');
  T.focusLogEnd = now - 20000;
  has(FT.record(), '9 號</b>　離開 1 次・共 10 秒', '還沒回來的算到這堂課最後有平板連線的時間');
  // 開課程連結：3 分鐘內不算，超過就算離開
  FT.apply({ ok: true, away: [{ seat: 2, kind: 'link', page: '2-1', free: false, since_ms: now - 60000 }] });
  eq(FT.badge(), '', '開課程連結 3 分鐘內不算離開');
  FT.apply({ ok: true, away: [{ seat: 2, kind: 'link', page: '2-1', free: false, since_ms: now - 200000 }] });
  has(FT.badge(), '離開 1 人', '開課程連結超過 3 分鐘算離開');
}

/* ---------- 二、學生端：什麼時候算離開、回報有沒有送到 ---------- */
async function studentSide() {
  const calls = [], listeners = {}, wl = {};
  const doc = { hidden: false, focus: true, activeElement: null, hasFocus() { return this.focus; },
    addEventListener: (k, f) => { (listeners[k] = listeners[k] || []).push(f); }, querySelectorAll: () => [],
    createElement: () => fakeEl(), body: { appendChild() {} } };
  const notices = [], timers = [];
  let netDown = 0; // 接下來幾次回報要失敗
  const ctx = vm.createContext({ console, Date, Math, JSON, Promise, document: doc, navigator: {}, setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout() {} });
  ctx.window = ctx; ctx.addEventListener = (k, f) => { (wl[k] = wl[k] || []).push(f); };
  vm.runInContext(fs.readFileSync(root + 'js/common.js', 'utf8').split('/* ---------- ')[0], ctx);
  // 蓋掉 common.js 的 rpc：記下送出的內容，netDown > 0 時當作網路失敗
  ctx.DEMO = true; ctx.rpc = async (fn, args) => { if (netDown > 0) { netDown--; return { ok: false, error: 'NETWORK' }; } calls.push(args); return { ok: true }; };
  vm.runInContext(fs.readFileSync(root + 'js/focus.js', 'utf8'), ctx);
  const st = { page: '2-0', pages: {} }, S = { active: true, page: '2-0' };
  const FS = vm.runInContext('FocusStudent', ctx);
  FS.init({ ok: () => S.active, state: () => st, page: () => S.page, code: () => '1234', device: () => 'dev-1' });
  FS.notice = sec => notices.push(sec);
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  const fire = async (k, ...a) => { (listeners[k] || []).forEach(f => f(...a)); await settle(); };
  const win = async k => { (wl[k] || []).forEach(f => f()); await settle(); };
  const flush = async () => { while (timers.length) { timers.shift()(); await settle(); } };
  const last = () => calls[calls.length - 1];
  const hide = () => { doc.hidden = true; doc.focus = false; return fire('visibilitychange'); };
  const show = async () => { doc.hidden = false; doc.focus = true; await fire('visibilitychange'); await flush(); };

  // 剛打開網頁：先結束上一次留下的紀錄
  FS.sync(); await settle();
  eq(calls.length, 1, '剛打開網頁回報一次'); eq(last().p_away, false, '剛打開時結束舊紀錄');
  FS.sync(); await settle(); eq(calls.length, 1, '狀態沒變不重送');

  // 切到別的分頁
  await hide();
  eq(last().p_away, true, '切分頁算離開'); eq(last().p_kind, 'hidden', '切分頁的方式');
  FS.away.at -= 15000;
  await show();
  eq(last().p_away, false, '回來要回報'); eq(notices.length, 1, '離開超過 5 秒，回來看到提示');
  if (notices[0] < 15) throw Error('提示寫出離開秒數');

  // 快速切走又切回來：依序送出，最後伺服器的狀態是「回來」
  const q0 = calls.length;
  await (async () => { doc.hidden = true; doc.focus = false; (listeners.visibilitychange || []).forEach(f => f()); doc.hidden = false; doc.focus = true; (listeners.visibilitychange || []).forEach(f => f()); })();
  await settle(); await flush();
  eq(last().p_away, false, '快速切換後最後一次回報是回來'); if (calls.length - q0 > 2) throw Error('快速切換最多送兩次：' + (calls.length - q0));

  // 網路斷了：回報失敗會重試，輪詢時也會核對
  netDown = 1; await hide();
  const before = calls.length; await flush();
  eq(calls.length, before + 1, '失敗後重試送出'); eq(last().p_away, true, '重試送的是離開');
  netDown = 5; await show();
  netDown = 0; FS.sync(); await settle();
  eq(last().p_away, false, '網路恢復後，輪詢時補送回來');

  // Gemini 側邊欄（頁面看得見，但沒在用）
  const n0 = calls.length;
  doc.focus = false; await win('blur'); await flush();
  eq(calls.length, n0 + 1, '點了別的視窗也算離開'); eq(last().p_kind, 'blur', '方式是點了別的視窗');
  doc.focus = true; await win('focus'); eq(notices.length, 1, '馬上回來不跳提示');

  // 點頁面裡嵌入的影片
  const n1 = calls.length;
  doc.focus = false; doc.activeElement = { tagName: 'IFRAME' }; await win('blur'); await flush();
  eq(calls.length, n1, '點嵌入的影片不算離開');
  doc.activeElement = null; doc.focus = true;

  // 我們自己跳出的確認視窗（init 會把 confirm 包起來，跳出期間 quiet = Infinity）
  const n2 = calls.length;
  FS.quiet = Infinity; doc.focus = false; await win('blur'); await flush(); doc.focus = true; FS.quiet = 0;
  eq(calls.length, n2, '確認視窗跳出時不算離開');

  // 按課程的「開啟 Gemini」
  await fire('click', { target: { closest: () => ({ href: 'https://gemini.google.com/app' }) } });
  await hide();
  eq(last().p_kind, 'gemini', '從 Gemini 按鈕離開');
  FS.away.at -= 600000; await show();
  eq(notices.length, 1, '用 Gemini 回來不跳提示');

  // 課程裡的其他連結（例如 YouTube）：3 分鐘內不跳提示，超過會
  await fire('click', { target: { closest: () => ({ href: 'https://www.youtube.com/watch?v=x' }) } });
  await hide(); eq(last().p_kind, 'link', '從課程連結離開');
  FS.away.at -= 60000; await show(); eq(notices.length, 1, '看影片 1 分鐘回來不跳提示');
  await fire('click', { target: { closest: () => ({ href: 'https://www.youtube.com/watch?v=x' }) } });
  await hide(); FS.away.at -= 240000; await show(); eq(notices.length, 2, '開課程連結 4 分鐘才回來要跳提示');

  // 老師打開「這一頁可以離開」
  st.focus = { free: { '2-0': true } };
  has(FS.note(), '允許離開', '學生畫面寫這頁可以離開');
  await hide(); FS.away.at -= 60000; await show();
  eq(notices.length, 2, '可以離開的頁回來不跳提示');

  // 整堂關閉、還沒登入
  st.focus = { off: true };
  const n3 = calls.length;
  await hide(); await show();
  eq(calls.length, n3, '整堂關閉時不記錄'); eq(FS.note(), '', '整堂關閉時不顯示專注模式');
  st.focus = {}; S.active = false;
  await hide(); await show();
  eq(calls.length, n3, '還沒登入不記錄');

  // 被登出又重新登入：重新核對一次
  FS.sync(); S.active = true; FS.sync(); await settle();
  eq(calls.length, n3 + 1, '重新登入後再結束一次舊紀錄'); eq(last().p_away, false, '重新登入時送回來');
  has(FS.note(), '專注模式', '一般頁面顯示專注模式');
}

(async () => {
  await teacherSide();
  await studentSide();
  console.log('Passed: focus alert — DB rules (grace, one open row, revoked devices), console alert / badge / offline, projector modes, settings, record + CSV, student leave detection (tabs, side panel, embed, dialogs, Gemini, link 3-min cap, free page, off) and reporting (ordered queue, retry, resync after re-login)');
})().catch(e => { console.error(e); process.exitCode = 1; });
