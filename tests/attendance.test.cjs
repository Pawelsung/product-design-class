/* 上課中改出缺席：晚到能回原組、缺席只換受影響那組的代表、作答與其他組不動。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..");
const plain = x => JSON.parse(JSON.stringify(x));

function setup(lesson = 2) {
  const el = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {} }, app = { ...el }, calls = [], clicks = [];
  const ctx = vm.createContext({
    document: { ...el, addEventListener(type, fn, cap) { if (type === "click" && !cap) clicks.push(fn); }, hasFocus: () => true, body: { classList: { add() {}, remove() {} }, appendChild() {} }, head: { appendChild() {} }, createElement: () => ({ dataset: {}, setAttribute() {}, remove() {}, style: {}, classList: { add() {} } }), getElementById: id => id === "app" ? app : null },
    window: { scrollY: 0, scrollTo() {}, addEventListener() {} }, URL, URLSearchParams, console, navigator: {},
    location: { search: "", hostname: "example.invalid", pathname: "/teacher.html", href: "https://example.invalid/teacher.html" },
    setInterval() {}, setTimeout() {}, clearTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} })
  });
  const run = s => vm.runInContext(s, ctx), html = fs.readFileSync(path.join(ROOT, "teacher.html"), "utf8");
  for (const [, f] of html.matchAll(/^<script src="(js\/[^"?]+)/gm)) if (!/vendor|sw-register|qr-desk/.test(f)) run(fs.readFileSync(path.join(ROOT, f), "utf8"));
  const T = run("T"), groups = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2 };
  const roles = plain(run("buildRoles")(groups, lesson)), page = run(`LESSONS[${lesson}].pages[0].id`);
  Object.assign(T, { token: "t", sid: "s", phase: "console", priv: { notes: {} }, devices: [], responses: [],
    session: { lesson, code: "1234", rev: 1, seats: 5, active: true, class_label: "測試班", groups, reps: roles.reps, ai_ops: roles.ai,
      state: { page, pages: {}, roster: [1, 2, 3, 4, 5], absent: [], baseGroups: { ...groups }, focus: { off: true } } } });
  const toasts = []; ctx.toast = m => toasts.push(m); ctx.refresh = async () => {};
  ctx.rpc = async (fn, a) => { calls.push([fn, plain(a)]); return { ok: true, rev: (a.p_rev || 0) + 1 }; };
  const click = async data => { for (const fn of clicks) await fn({ preventDefault() {}, target: { closest: q => q === "[data-act]" ? { dataset: data } : null } }); };
  return { T, run, ctx, app, calls, toasts, click, set: (n, here) => run(`setAttendance(${n},${here})`) };
}

test("缺席移出分組與人數；回來時回到原本的組，其他組不動", async () => {
  const { T, set, calls } = setup(), before = plain(T.session);
  await set(4, false);
  assert.deepEqual(plain(T.session.groups), { 1: 1, 2: 1, 3: 1, 5: 2 });
  assert.equal(T.session.seats, 4);
  assert.deepEqual(plain(T.session.state.absent), [4]);
  const a = calls[0][1];
  assert.ok(a.p_state && a.p_groups && a.p_reps && a.p_ai && a.p_seats === 4 && a.p_rev === 1, "同一次寫入");
  for (const slot of Object.keys(before.reps)) { assert.equal(T.session.reps[slot][1], before.reps[slot][1]); assert.equal(T.session.reps[slot][2], 5); }
  await set(4, true);
  assert.equal(T.session.groups[4], 2);
  assert.equal(T.session.seats, 5);
  assert.deepEqual(plain(T.session.state.absent), []);
});

test("缺席的人是代表才換人，代表和 AI 操作員不會落到不在組裡的人", async () => {
  for (const lesson of [1, 2, 11, 12, 801]) for (const seat of [1, 2, 3]) {
    const { T, set } = setup(lesson), old = plain(T.session);
    await set(seat, false);
    for (const [slot, r] of Object.entries(T.session.reps)) {
      assert.ok([1, 2, 3].includes(+r[1]) && +r[1] !== seat, `${lesson} ${slot}`);
      if (+old.reps[slot][1] !== seat) assert.equal(+r[1], +old.reps[slot][1]);
    }
    if (old.ai_ops[1]) { assert.notEqual(+T.session.ai_ops[1], seat); assert.ok([1, 2, 3].includes(+T.session.ai_ops[1])); }
  }
});

test("整組都缺席再回來，組別和代表都恢復", async () => {
  const { T, set } = setup();
  await set(4, false); await set(5, false);
  assert.ok(Object.values(T.session.reps).every(r => !(2 in r)));
  await set(5, true);
  assert.equal(T.session.groups[5], 2);
  assert.ok(Object.values(T.session.reps).every(r => r[2] === 5));
});

test("上課中重新分組、原本的組不在了，晚到的補到人最少的組", async () => {
  const { T, set } = setup();
  await set(5, false);
  T.session.groups = { 1: 1, 2: 1, 3: 3, 4: 1 };
  await set(5, true);
  assert.equal(T.session.groups[5], 3);
});

test("點綠色先開選單不直接改；選改成缺席才登出平板，選登出平板不動出席", async () => {
  const { T, run, calls, click, app } = setup();
  T.devices = [{ device: "d1", seat: 1, status: "active" }, { device: "d2", seat: 2, status: "active" }];
  for (const tab of ["login", "class"]) {
    T.tab = tab; T.sheet = null; run("render(true)");
    await click({ act: "attend", v: "1" });
    assert.equal(calls.length, 0); assert.equal(T.sheet, "seat:1");
    assert.equal((app.innerHTML.match(/<dialog/g) || []).length, 1);
    assert.match(app.innerHTML, /登出平板[\s\S]*改成缺席/);
  }
  await click({ act: "dev", d: "d1", v: "logout" });
  assert.deepEqual(calls.map(c => c[0]), ["lesson_teacher_device"]); assert.equal(T.session.groups[1], 1); assert.equal(T.sheet, null);
  calls.length = 0;
  await click({ act: "setatt", v: "2", on: "" });
  assert.deepEqual(calls.map(c => c[0]), ["lesson_teacher_update", "lesson_teacher_device"]);
  assert.equal(calls[1][1].p_device, "d2"); assert.equal(T.session.groups[2], undefined); assert.equal(T.sheet, null);
  await click({ act: "attend", v: "3" }); // 沒有平板：點一下就切換
  assert.equal(T.session.groups[3], undefined);
});

test("同座號第二台平板等待允許：號碼有標記，選單裡能允許", async () => {
  const { T, run, calls, click } = setup();
  T.devices = [{ device: "d1", seat: 1, status: "active" }, { device: "d9", seat: 1, status: "pending" }];
  assert.match(run("loginTab()"), /class="on ask"/);
  T.tab = "login"; run("render(true)"); await click({ act: "attend", v: "1" });
  assert.match(run("loginTab()"), /data-d="d9" data-v="allow"/);
  await click({ act: "dev", d: "d9", v: "allow" });
  assert.deepEqual([calls[0][1].p_device, calls[0][1].p_action], ["d9", "allow"]);
});

test("最後一位不能改缺席；舊課堂沒有名單也能改回來", async () => {
  const { T, set, calls } = setup();
  T.session.state = { page: T.session.state.page, pages: {}, focus: { off: true } };
  for (const n of [1, 2, 3, 4]) await set(n, false);
  const n = calls.length; await set(5, false);
  assert.equal(calls.length, n);
  await set(1, true);
  assert.equal(T.session.groups[1], 1);
});

test("調整分組存檔前，出席名單變了就不覆蓋", async () => {
  const { run, T, calls } = setup();
  run("CM.beginSessionEdit()");
  T.session.groups = { 1: 1, 2: 1, 3: 1, 4: 2 };
  await run("CM.saveSession()");
  assert.equal(calls.length, 0);
});

test("座號格只放號碼，缺席、已登入、待登入分開；開課設定不再有缺席", () => {
  const { T, run } = setup();
  T.session.groups = { 1: 1, 2: 1, 3: 1, 4: 2 };
  T.devices = [{ device: "d1", seat: 1, status: "active" }];
  for (const h of [run("loginTab()"), run("classTab(curP())")]) {
    assert.match(h, /data-v="1" class="on"[^>]*>1</); assert.match(h, /data-v="2" class="wait"[^>]*>2</); assert.match(h, /data-v="5" class="off"[^>]*>5</);
  }
  assert.doesNotMatch(run("CM.view(CM.form())"), /請假|data-cm="absent"/);
});
