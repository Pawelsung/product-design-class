/* 備課試上的兩張網頁（try.html、try-student.html）：載入清單要和正式頁一致，正式頁不能載到試上的程式。
   正式頁多了一支程式時，試上頁要一起加，不然試上會少功能或直接出錯；這裡會擋下來。
   試上實際跑起來的樣子在 tests/try-core.test.cjs。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, classroom, pageScripts, read, FakeStorage } = require("./helpers/env.cjs");

const PAIRS = [
  { real: "teacher.html", tried: "try.html", role: "teacher", extra: ["js/try.js", "js/sketch-demo.js", "js/demo.js"] },
  { real: "index.html", tried: "try-student.html", role: "student", extra: ["js/try.js", "js/demo.js"] }
];
const styles = file => [...read(file).matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(m => m[0]);
// 行內 <script>：正式頁的示範模式那一段、試上頁的本機老師資料與「少載到就停住」那兩段不比
const inlineAll = file => [...read(file).matchAll(/<script>([\s\S]*?)<\/script>\n/g)].map(m => m[1]);
const isGuard = s => s.includes("window.stop()");
const inline = file => inlineAll(file).filter(s => !s.includes("document.write") && !isGuard(s));

for (const { real, tried, role, extra } of PAIRS) {
  test(`${tried}：拿掉試上自己的程式，載入的程式與樣式和 ${real} 一模一樣（含順序、版本號）`, () => {
    assert.deepEqual(pageScripts(tried).filter(f => !extra.includes(f)), pageScripts(real));
    assert.deepEqual(styles(tried), styles(real));
    assert.deepEqual(inline(tried), inline(real));
    const versions = file => new Set(read(file).match(/v=\d{8}-\d+/g));
    assert.deepEqual(versions(tried), versions(real));
  });

  test(`${tried}：試上的程式照順序排在共用程式之後、頁面程式之前`, () => {
    const list = pageScripts(tried), at = list.indexOf(extra[0]);
    assert.deepEqual(list.slice(at, at + extra.length), extra, "三支要連在一起");
    assert.ok(list.indexOf("js/common.js") < at, "try.js 要先留住 common.js 的 rpc、包住 LS");
    // 和正式頁示範模式那一段放在同一個位置
    const html = read(real), next = pageScripts(real)[at];
    assert.ok(html.indexOf("document.write") < html.indexOf(`src="${next}`) && html.indexOf("document.write") > html.indexOf(`src="${pageScripts(real)[at - 1]}`));
  });

  test(`${tried}：標明是試上、搜尋引擎不收；老師限定資料只有本機才載`, () => {
    const html = read(tried);
    assert.match(html, new RegExp(`<html[^>]* data-try="${role}"`));
    assert.match(html, /<title>備課試上｜/);
    assert.match(html, /<meta name="robots" content="noindex">/);
    const line = html.split("\n").find(l => l.includes("demo-private.js"));
    assert.match(line, /if \(\/\^\(localhost\|127\\\.0\\\.0\\\.1\|\\\[::1\\\]\)\$\/\.test\(location\.hostname\)\) document\.write/);
    assert.equal(html.split("demo-private.js").length, 2);
  });

  /* 共用環境不跑行內程式，也沒有 window.stop，所以這裡把那一小段接在它後面那一支程式的最前面跑，stop 用替身。
     後面的程式照樣啟動（當成 stop 沒有用），確認就算這樣也連不到正式資料庫。 */
  const openBroken = (room, ls, skip, stops, search = "", hostname = "class.test") => {
    const guard = inlineAll(tried).filter(isGuard), html = read(tried);
    assert.equal(guard.length, 1);
    const next = pageScripts(tried)[pageScripts(tried).indexOf("js/demo.js") + 1];
    assert.ok(html.indexOf('src="js/demo.js') < html.indexOf("window.stop()") && html.indexOf("window.stop()") < html.indexOf(`src="${next}`), "要接在 demo.js 後面、下一支之前");
    return createEnv({
      page: tried, search, localStorage: ls, now: room.now(), realRpc: true, scripts: { skip, transform: (f, src) => f === next ? `{${guard[0]}}\n${src}` : src },
      before(e) { Object.defineProperty(e.window.location, "hostname", { value: hostname }); room.attach(e); e.window.stop = () => stops.push(1); e.fetch.on("supabase.co", { ok: true }); }
    });
  };
  const toDb = env => env.fetch.calls.map(c => c.url).filter(u => u.includes("supabase"));

  test(`${tried}：少載到 try.js 或 demo.js 就停住、說沒有載好，一次都不連正式資料庫（rpc、離開提醒、畫板都是）`, async () => {
    for (const skip of [["js/try.js"], ["js/demo.js"], ["js/try.js", "js/demo.js"]]) {
      const room = classroom({ lesson: 801 }), stops = [];
      const real = { "lesson-teacher-token": room.token, "lesson-class": "REALKEY", "lesson-code": "4321" }, ls = new FakeStorage(real);
      for (const search of ["", role === "teacher" ? "?s=session-test" : "?c=1234&seat=2"]) {
        const env = openBroken(room, ls, skip, stops, search), why = skip + " " + search;
        await room.tick(6000);
        assert.match(env.text("#try-cover"), /試上沒有載好，請重新整理/, why);
        assert.equal(env.$("#try-cover").parentNode, env.document.body);
        assert.ok(env.$("#try-cover button"), "要有重新整理的按鈕");
        for (const fn of ["lesson_create", "lesson_teacher_sessions", "lesson_save"]) {
          let out; env.run("rpc")(fn, {}).then(r => { out = r; }); await env.tick(200);
          assert.equal(out && out.error, "NETWORK", why + " " + fn);
        }
        await env.run("rpcKeep")("lesson_focus", {});
        await env.window.fetch(env.run("SB_URL") + "/functions/v1/sketch/upload", { method: "POST" }).then(() => assert.fail("畫板沒有擋"), () => {});
        assert.deepEqual(toDb(env), [], why);
      }
      assert.equal(stops.length, 2);
      for (const [k, v] of Object.entries(real)) assert.equal(ls.getJSON(k), v, k);
    }
  });

  test(`${tried}：在本機少載到 try.js（示範模式會照開），一樣停住`, async () => {
    const room = classroom({ lesson: 801 }), stops = [], env = openBroken(room, new FakeStorage(), ["js/try.js"], stops, "", "localhost");
    await room.tick(1000);
    assert.equal(env.run("window.DEMO"), true);
    assert.match(env.text("#try-cover"), /試上沒有載好/);
    assert.equal(stops.length, 1);
  });

  test(`${tried}：都載到時不會跳「沒有載好」，也不會停住`, async () => {
    const room = classroom({ lesson: 801 }), stops = [], ls = new FakeStorage({ "lesson-teacher-token": room.token });
    const env = openBroken(room, ls, [], stops); await room.tick(300);
    assert.deepEqual(stops, []);
    assert.doesNotMatch(env.document.body.textContent, /沒有載好/);
  });

  test(`${real}：正式頁不提到 try.js，也沒有試上的記號`, () => {
    assert.doesNotMatch(read(real), /try\.js|data-try|try-cover/);
    // 正式頁的連線不經過試上的檢查：common.js 載入前後是同一個 fetch
    const env = createEnv({ page: real, scripts: { until: "js/common.js" } });
    assert.equal(env.window.fetch, env.fetch.impl);
  });
}

test("js/try.js 在沒有試上記號的網頁上什麼都不做", () => {
  const env = createEnv({ page: "teacher", scripts: { until: "js/common.js" } });
  const before = env.run("[rpc, fetch, LS.get, LS.set, LS.del, LS.keys]");
  env.load("js/try.js");
  assert.equal(env.window.TRY, undefined);
  const after = env.run("[rpc, fetch, LS.get, LS.set, LS.del, LS.keys]");
  before.forEach((f, i) => assert.equal(after[i], f));
});

test("正式網站的試上：學習紀錄還沒同意的新區塊不會露出來，試上工具也不提跨班", async () => {
  const room = classroom({ lesson: 801 }), ls = new FakeStorage({ "lesson-teacher-token": room.token });
  const open = search => createEnv({ page: "try.html", search, localStorage: ls, now: room.now(), before: e => room.attach(e) });
  const list = open(""); await room.tick(800);
  const press = async (e, target) => { const job = e.click(target); await room.tick(1200); await job; };
  await press(list, '[data-cm="open"]');
  list.run("T.form.lesson = 801");
  await press(list, '[data-cm="create"]');
  const desk = open(list.location.navigations.at(-1)); await room.tick(1200);
  assert.equal(desk.run("window.DEMO"), true, "試上會開示範模式，所以不能只看 window.DEMO");
  // 老師同意、在正式網站打開之後（REC_ON 改成 true），試上才跟著有
  const on = { ...desk.run("REC_ON") };
  for (const k of ["course", "score", "compare", "history"]) assert.equal(desk.run("recOn")(k), on[k], k);
  assert.ok(desk.$('[data-demo="past"]'));
  assert.equal(!!desk.$('[data-demo="classes"]'), on.compare);
  assert.equal(/跨班/.test(desk.text("#d-demo")), on.compare);
  await press(desk, '[data-act="tab"][data-v="data"]');
  assert.match(desk.text(), /下課後：學習紀錄/);
  if (!on.score) assert.doesNotMatch(desk.text(), /成績表/);
  if (!on.compare) assert.doesNotMatch(desk.text(), /跨班/);
});
