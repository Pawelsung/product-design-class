// js/sw-register.js：收到 sw.js 的「有新版本」（pdc-update）之後各種畫面怎麼反應。
//   投影：自動重新整理（一分鐘內只一次）
//   學生頁：登入前、等開課時自動重新整理（同一個版本只一次）；上課中、有打到一半的字時只出現提示按鈕
//   老師控制台：只出現提示按鈕
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm'), fs = require('fs');
const root = require('path').join(__dirname, '../');
const SRC = fs.readFileSync(root + 'js/sw-register.js', 'utf8');

// 一個開著的頁面。o.S＝學生頁的狀態（student.js 的 const S；不給就是老師控制台那種沒有 S 的頁面）
// o.session＝同一個分頁重新整理後還留著的 sessionStorage；o.version＝這一頁載入的版本號
function open(o = {}) {
  const store = o.session || new Map();
  const st = { reloads: 0, buttons: [], listeners: {}, winListeners: {}, registered: [], unregistered: 0, fields: o.fields || [], active: o.active || null, now: o.now || 1e12 };
  const sandbox = {
    console, Object, JSON,
    Date: { now: () => st.now },
    navigator: { serviceWorker: {
      addEventListener: (t, f) => { st.listeners[t] = f; },
      register: async f => { st.registered.push(f); }, ready: Promise.resolve({ active: null }),
      getRegistrations: async () => [{ unregister() { st.unregistered++; } }]
    } },
    location: { hostname: o.hostname || 'school.test', href: 'https://school.test/class/index.html?code=ABCD', reload: () => { st.reloads++; } },
    sessionStorage: o.noStorage ? { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } }
      : { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { if (!o.storageFull) store.set(k, String(v)); } },
    performance: { getEntriesByType: () => [] },
    document: {
      currentScript: o.noScript ? null : { src: 'https://school.test/class/js/sw-register.js' + (o.version === '' ? '' : '?v=' + (o.version || '100')) },
      body: { classList: { contains: c => c === 'screen' && !!o.screen }, appendChild: el => { st.buttons.push(el); } },
      getElementById: id => st.buttons.find(b => b.id === id) || null,
      createElement: () => ({ style: {}, addEventListener(t, f) { this['on' + t] = f; } }),
      querySelectorAll: () => st.fields,
      get activeElement() { return st.active; }
    }
  };
  sandbox.window = { addEventListener: (t, f) => { st.winListeners[t] = f; } };
  const ctx = vm.createContext(sandbox);
  // 和真的頁面一樣：student.js 用 const 宣告 S，不是 window.S
  if (o.S) vm.runInContext('const S = ' + JSON.stringify(o.S) + ';', ctx);
  vm.runInContext(SRC, ctx, { filename: 'sw-register.js' });
  st.update = data => st.listeners.message && st.listeners.message({ data: data === undefined ? { type: 'pdc-update' } : data });
  st.setS = patch => vm.runInContext('Object.assign(S, ' + JSON.stringify(patch) + ')', ctx);
  st.store = store;
  return st;
}
const student = (phase, more) => Object.assign({ phase, msg: '', seatInput: '', codeInput: '', seat: null, session: null, local: {}, status: {} }, more);
const BUTTON = '有新版本，點這裡更新';
const shows = (p, n, m) => { assert.strictEqual(p.buttons.length, n, m); if (n) assert.strictEqual(p.buttons[0].textContent, BUTTON); };

test('學生頁：輸入課堂代碼、連線中、等老師開課、選座號（都還沒打字）時收到新版通知，直接重新整理，不出現按鈕', () => {
  for (const phase of ['code', 'loading', 'waitclass', 'seat']) {
    const p = open({ S: student(phase) });
    p.update();
    assert.strictEqual(p.reloads, 1, phase + ' 自動重新整理'); shows(p, 0, phase + ' 沒有按鈕');
  }
});

test('學生頁：上課中、等老師確認登入，或狀態看不懂時，維持原本的提示按鈕，不自動重新整理', () => {
  for (const phase of ['active', 'pending', 'reset', 'ended', '', undefined]) {
    const p = open({ S: student(phase) });
    p.update();
    assert.strictEqual(p.reloads, 0, phase + ' 不自動重新整理'); shows(p, 1, phase + ' 出現按鈕');
    p.buttons[0].onclick(); assert.strictEqual(p.reloads, 1, '按了按鈕才重新整理');
  }
});

test('學生頁：正在打字或有還沒送出的草稿時不自動重新整理', () => {
  const cases = {
    '代碼打到一半': { S: student('code', { codeInput: '12' }) },
    '座號打了': { S: student('seat', { seatInput: '7' }) },
    '有還沒送出的草稿': { S: student('waitclass', { local: { 'p1:': { text: '寫到一半' } } }) },
    '畫面上有填了字的輸入框': { S: student('seat'), fields: [{ type: 'text', value: '3' }] },
    '畫面上有填了字的文字區': { S: student('waitclass'), fields: [{ type: 'textarea', value: '想法' }] },
    '游標在可以直接編輯的區塊裡': { S: student('waitclass'), active: { isContentEditable: true } }
  };
  for (const [name, o] of Object.entries(cases)) {
    const p = open(o);
    p.update();
    assert.strictEqual(p.reloads, 0, name + '：不自動重新整理'); shows(p, 1, name + '：出現按鈕');
  }
  // 空的輸入框、勾選框、隱藏欄位不算正在輸入
  const idle = open({ S: student('seat'), fields: [{ type: 'text', value: '' }, { type: 'checkbox', value: 'on' }, { type: 'hidden', value: 'x' }, { type: 'radio', value: 'a' }], active: { isContentEditable: false } });
  idle.update();
  assert.strictEqual(idle.reloads, 1, '沒有在輸入：自動重新整理');
});

test('學生頁：通知來的時候才看狀態（載入時在等開課，通知來時已經上課，就不自動重新整理）', () => {
  const p = open({ S: student('waitclass') });
  p.setS({ phase: 'active' });
  p.update();
  assert.strictEqual(p.reloads, 0); shows(p, 1);
});

test('防止重整迴圈：同一個版本只自動重新整理一次，重新整理後還是同一版又收到通知就改成按鈕', () => {
  const session = new Map();
  const first = open({ S: student('waitclass'), session, version: '100' });
  first.update();
  assert.strictEqual(first.reloads, 1, '第一次自動重新整理');
  first.update();
  assert.strictEqual(first.reloads, 1, '還沒重新載入前又收到一次，不重複重新整理'); shows(first, 1);
  // 重新整理後拿到的還是 100 版（例如快取沒換成功）：不再自動重來
  const again = open({ S: student('waitclass'), session, version: '100' });
  again.update(); again.update();
  assert.strictEqual(again.reloads, 0, '同一版不再自動重新整理'); shows(again, 1, '改成按鈕，而且只有一顆');
  // 重新整理後是 101 版，之後又出了更新的版本：可以再自動換一次
  // 主機新舊版輪流回的時候：一分鐘內不再自動第二次，改成按鈕
  const soon = open({ S: student('waitclass'), session, version: '101', now: 1e12 + 5000 });
  soon.update();
  assert.strictEqual(soon.reloads, 0, '一分鐘內換了版本也不再自動重新整理'); shows(soon, 1);
  const next = open({ S: student('waitclass'), session, version: '101', now: 1e12 + 61000 });
  next.update();
  assert.strictEqual(next.reloads, 1, '過了一分鐘、換了版本，可以再自動重新整理一次');
  // 這個分頁總共最多自動兩次
  const third = open({ S: student('waitclass'), session, version: '102', now: 1e12 + 200000 });
  third.update();
  assert.strictEqual(third.reloads, 0, '第三次起一律改成按鈕'); shows(third, 1);
});

test('防止重整迴圈：記不住有沒有重整過（sessionStorage 不能用、寫不進去）或讀不到自己的版本號，就不自動重新整理', () => {
  for (const [name, o] of Object.entries({ 'sessionStorage 被擋': { noStorage: true }, 'sessionStorage 寫不進去': { storageFull: true }, '網址沒有版本號': { version: '' }, '讀不到 currentScript': { noScript: true } })) {
    const p = open(Object.assign({ S: student('waitclass') }, o));
    p.update();
    assert.strictEqual(p.reloads, 0, name + '：不自動重新整理'); shows(p, 1, name + '：出現按鈕');
  }
});

test('老師控制台（沒有學生頁的 S）：一律只出現提示按鈕，重複通知也只有一顆', () => {
  const p = open({});
  p.update(); p.update();
  assert.strictEqual(p.reloads, 0); shows(p, 1);
  assert.strictEqual(p.buttons[0].id, 'sw-update'); assert.strictEqual(p.buttons[0].className, 'toast');
  assert.deepStrictEqual([...p.store.keys()], [], '沒有動到 sessionStorage');
});

test('投影畫面：維持原本的自動重新整理，一分鐘內只一次', () => {
  const session = new Map();
  const a = open({ screen: true, session, now: 1000000 });
  a.update();
  assert.strictEqual(a.reloads, 1); shows(a, 0);
  const b = open({ screen: true, session, now: 1000000 + 59000 });
  b.update();
  assert.strictEqual(b.reloads, 0, '一分鐘內不再重新整理'); shows(b, 0, '投影不出現按鈕');
  const c = open({ screen: true, session, now: 1000000 + 61000 });
  c.update();
  assert.strictEqual(c.reloads, 1, '過了一分鐘可以再一次');
  assert.strictEqual(session.has('pdc-auto-reload'), false, '投影不用學生頁那一套記錄');
});

test('不是 pdc-update 的訊息不理會', () => {
  const p = open({ S: student('waitclass') });
  for (const d of [null, {}, { type: 'other' }, 'pdc-update']) p.update(d);
  assert.strictEqual(p.reloads, 0); shows(p, 0);
});

test('本機預覽（localhost）：不啟用離線快取，也不聽新版通知', () => {
  for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
    const p = open({ S: student('waitclass'), hostname });
    assert.strictEqual(p.listeners.message, undefined, hostname + ' 不聽通知');
    assert.strictEqual(p.winListeners.load, undefined, hostname + ' 不註冊 sw.js');
  }
});

test('index.html 載入 sw-register.js 時帶版本號，而且排在 student.js 後面（才讀得到 S）', () => {
  const html = fs.readFileSync(root + 'index.html', 'utf8');
  const a = html.indexOf('<script src="js/student.js?v='), b = html.search(/<script src="js\/sw-register\.js\?v=[^"]+"><\/script>/);
  assert.ok(a > 0 && b > a, 'student.js 在前、sw-register.js 在後，且都帶 ?v=');
  assert.match(fs.readFileSync(root + 'js/student.js', 'utf8'), /^const S = \{\s*\n\s*phase:/m, 'student.js 的狀態仍叫 S、有 phase');
});
