// 班級固定網址接到哪一堂：示範資料庫的規則（和 db/class_live.sql 同一套）＋控制台的提示
const vm = require('vm'), fs = require('fs');
const root = require('path').join(__dirname, '../');
const store = {}, sstore = {};
const mkStore = o => ({ getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } });
const ctx = vm.createContext({
  URLSearchParams, URL, console, Date, Math, JSON,
  location: { search: '', hostname: 'localhost', href: 'http://localhost:8000/teacher.html', pathname: '/teacher.html' },
  localStorage: mkStore(store), sessionStorage: mkStore(sstore),
  document: { getElementById: () => null, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ remove() {} }), body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} } },
  window: { addEventListener: () => {} }, navigator: { userAgent: '' },
  addEventListener: () => {}, setTimeout, clearTimeout, setInterval: () => 0, fetch: () => { throw Error('no network in tests'); },
  qrcode: () => ({ addData(u) { ctx.lastQR = u; }, make() {}, createSvgTag: () => '<svg></svg>' })
});
for (const f of ['content', 'art', 'common', 'makeup', 'demo', 'class-manager', 'qr-desk', ...require("./helpers/env.cjs").partNames("teacher")])
  vm.runInContext(fs.readFileSync(root + 'js/' + f + '.js', 'utf8').replace(/\nboot\(\);/, ''), ctx);

vm.runInContext(`(async () => {
  const eq = (a, b, m) => { if (a !== b) throw Error(m + '：預期 ' + b + '，實際 ' + a); };
  const mk = async (lesson, ago) => { const r = await rpc('lesson_create', { p_token: 'demo', p_lesson: lesson, p_label: '九年 1 班', p_seats: 2, p_groups: { 1: 1, 2: 1 }, p_reps: {}, p_ai: {}, p_state: { page: LESSONS[lesson].pages[0].id, pages: {}, classKey: 'K1' } });
    const db = JSON.parse(localStorage.getItem('pdc-demo-db')); db.sessions.find(s => s.id === r.id).created_at = new Date(Date.now() - ago).toISOString(); localStorage.setItem('pdc-demo-db', JSON.stringify(db)); return r; };
  const live = (id, mode) => rpc('lesson_teacher_live', { p_token: 'demo', p_id: id, p_mode: mode });
  const find = async () => (await rpc('lesson_find', { p_key: 'K1' })).code;

  const a = await mk(2, 7200000), b = await mk(11, 3600000);
  eq(await find(), b.code, '沒有指標時接到最新的課');
  let r = await live(a.id, 'read'); eq(r.mine, false, '只查不改'); eq(await find(), b.code, '只查不改');
  r = await live(a.id, 'auto'); eq(r.claimed, true, '另一堂沒人用就自動接過來'); eq(await find(), a.code, '指標指到 A');

  await rpc('lesson_join', { p_code: a.code, p_seat: 1, p_device: 'tab-1' });
  r = await live(b.id, 'auto'); eq(r.claimed, false, 'A 有學生在用就不搶'); eq(r.busy, true, '回報忙碌'); eq(r.online, 1, '線上平板數'); eq(await find(), a.code, '還是接 A');
  r = await live(b.id, 'force'); eq(r.claimed, true, '按改接到這堂一定改'); eq(await find(), b.code, '改接到 B');

  await rpc('lesson_teacher_close', { p_token: 'demo', p_id: b.id, p_active: false });
  eq(await find(), a.code, '指標那堂結束了就退回最新還開著的');
  r = await live(b.id, 'force'); eq(r.claimed, false, '結束的課不能接'); eq(r.active, false, '回報已結束');

  // 控制台畫面
  T.sid = a.id; T.session = { id: a.id, code: a.code, lesson: 2, seats: 2, groups: { 1: 1, 2: 1 }, state: { page: '2-0', pages: {}, classKey: 'K1' }, class_label: '九年 1 班' }; T.devices = [];
  T.live = { ok: true, key: 'K1', active: true, mine: true, code: a.code, lesson: 2 };
  if (liveAlert()) throw Error('接到這堂時不該有提醒');
  loginScreen(pageById(2, '2-0')); if (!String(lastQR).endsWith('?k=K1')) throw Error('接到這堂時投影 QR 用班級網址：' + lastQR);
  if (!loginTab().includes('學生網址目前接到這堂課')) throw Error('登入分頁要寫接到這堂');
  T.live = { ok: true, key: 'K1', active: true, mine: false, code: '6471', lesson: 11, busy: true, online: 3 };
  const al = liveAlert();
  if (!al.includes('第 1 節（新版）') || !al.includes('6471') || !al.includes('3 台平板') || !al.includes('data-act="livehere"')) throw Error('接到別堂的提醒不完整：' + al);
  if (!loginTab().includes('接到另一堂')) throw Error('登入分頁要寫接到另一堂');
  loginScreen(pageById(2, '2-0')); if (!String(lastQR).endsWith('?c=' + a.code)) throw Error('接到別堂時投影 QR 要改用這堂的代碼網址：' + lastQR);
  T.live = { ok: true, key: 'K1', active: false, mine: false, code: b.code, lesson: 11 };
  if (liveAlert()) throw Error('結束的課不該跳改接提醒');
  if (!loginTab().includes('這堂課已結束')) throw Error('登入分頁要寫已結束');

  // 已結束的課：頂端提醒＋恢復這堂課
  if (endedAlert()) throw Error('開著的課不該有已結束提醒');
  T.session.active = false;
  if (!endedAlert().includes('data-act="reopenclass"')) throw Error('已結束的課要有恢復按鈕');
  r = await rpc('lesson_teacher_close', { p_token: 'demo', p_id: b.id, p_active: true }); eq(r.ok, true, '恢復結束的課');
  r = await live(b.id, 'force'); eq(r.mine, true, '恢復後班級網址接到這堂'); eq(await find(), b.code, '班級網址接到恢復的課');
  await rpc('lesson_teacher_close', { p_token: 'demo', p_id: b.id, p_active: false });
  const db2 = JSON.parse(localStorage.getItem('pdc-demo-db')); db2.sessions.find(x => x.id === a.id).code = b.code; localStorage.setItem('pdc-demo-db', JSON.stringify(db2));
  r = await rpc('lesson_teacher_close', { p_token: 'demo', p_id: b.id, p_active: true }); eq(r.error, 'CODE_IN_USE', '代碼被別堂用了就不能恢復');
  console.log('Passed: class URL follows teacher (auto / busy / force / closed fallback), console alert, login tab text, reopen ended class');
})().catch(e => { console.error(e); process.exitCode = 1; });`, Object.assign(ctx, { process }));
