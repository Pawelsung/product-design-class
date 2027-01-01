/* 網站、示範模式（js/demo.js）、自動測試的假課堂（tests/helpers/env.cjs 的 classroom()）三方對得起來。
   示範模式多給一個欄位、多認一個參數，就會「示範能跑、正式會壞」，畫面檢查和其他測試也跟著看不出來。

   這裡只用公開的程式比，**沒有**驗「真的資料庫認不認得」：那要在老師電腦跑 tools/check-rpc-contract.cjs。
   比的是函式名、參數名、回傳的欄位名，不比值。允許的差異寫在那支工具最上面，每一項都有原因。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../tools/check-rpc-contract.cjs");

const calls = C.siteCalls(), demo = C.demoHandlers(), room = C.roomHandlers();
const minus = (a, b) => [...a].filter(x => !b.has(x)).sort();
let params, shapes; // 走一遍要一點時間，只走一次
const sent = async () => params || (params = await C.siteParams());
const both = async () => shapes || (shapes = { room: await C.roomShapes(), demo: await C.demoShapes(new Set(room.keys())) });

test("掃描有掃到東西：網站的呼叫、兩個假伺服器的函式", () => {
  assert.ok(calls.size >= 30, "網站呼叫 " + calls.size);
  assert.ok(demo.size >= 30, "示範模式 " + demo.size);
  assert.ok(room.size >= 15, "假課堂 " + room.size);
  // 三種寫法都要認得：直接寫、單引號、包在別的函式裡（課後頁的 send、離開提醒的 rpcKeep）
  const files = fn => calls.get(fn).map(c => c.file);
  assert.ok(files("lesson_create").includes("js/class-manager.js"));
  assert.ok(files("lesson_pass_open").includes("js/pass.js"));
  assert.equal(files("lesson_focus").length, 2);
});

test("網站呼叫的每一支函式，示範模式都有；沒有的要寫明原因，原因過時了也要拿掉", () => {
  assert.deepEqual(minus(calls.keys(), demo), Object.keys(C.DEMO_MISSING).sort());
});

test("示範模式和假課堂沒有網站用不到的函式（還沒接上畫面的要寫明）", () => {
  assert.deepEqual(minus(demo.keys(), calls), Object.keys(C.DEMO_AHEAD).sort());
  assert.deepEqual(minus(room.keys(), calls), []);
});

test("兩個假伺服器讀的每個參數，網站真的有送（抓打錯字）", async () => {
  const real = await sent();
  for (const [who, list] of [["示範模式", demo], ["假課堂", room]]) for (const [fn, h] of list) {
    if (C.DEMO_AHEAD[fn]) continue;
    const keys = new Set([...calls.get(fn).flatMap(c => c.keys), ...(real.get(fn) || []).flat()]);
    // 沒有人送 p_seats（改人數）：控制台改分組時人數跟著名單走
    assert.deepEqual(minus(h.reads, keys).filter(k => !(fn === "lesson_teacher_update" && k === "p_seats")), [], who + " " + fn);
  }
});

test("實際操作送出的參數，和原始碼看到的一致；原始碼看不出來的都有走到", async () => {
  const real = await sent();
  for (const fn of ["lesson_poll", "lesson_save", "lesson_sort_submit", "lesson_draw_cards", "lesson_focus", "lesson_teacher_poll", "lesson_teacher_update", "lesson_teacher_reset"]) assert.ok(real.has(fn), "沒有走到 " + fn);
  for (const [fn, list] of calls) if (!list.some(c => c.keys.length)) assert.ok(real.has(fn), fn + " 的參數從原始碼看不出來，siteParams() 要走到它");
  for (const [fn, list] of real) {
    const seen = new Set(calls.get(fn).flatMap(c => c.keys));
    if (seen.size) assert.deepEqual(minus(list.flat(), seen), [], fn + "：實際送了原始碼裡掃不到的參數");
  }
});

test("同一套流程，示範模式和假課堂回傳的欄位一樣", async () => {
  const { demo: d, room: r } = await both();
  assert.deepEqual([...r.keys()].sort(), [...room.keys()].sort(), "假課堂的每一支都要走到");
  const known = new Set([...Object.keys(C.DEMO_EXTRA),
    "lesson_teacher_login weak",  // 假課堂的 PIN 不分長短
    "lesson_focus secs"           // 假課堂不記離開多久
  ]);
  for (const [fn, shape] of r) {
    const x = C.diff(d.get(fn), shape), skip = k => k.startsWith("private."); // 老師限定資料是內容，不是格式
    assert.deepEqual(x.extra.filter(k => !skip(k) && !known.has(fn + " " + k)), [], fn + "：只有示範模式有");
    assert.deepEqual(x.lack.filter(k => !skip(k)), [], fn + "：只有假課堂有");
    assert.deepEqual(x.kind, [], fn + "：種類不同");
  }
});

test("同一支函式的另一種回應（再送一次、還沒登入、沒有班級代號），欄位也要一樣，不能只有第一次是對的", async () => {
  const { room: r } = await both(), d = (await C.demoShapes()).cases;
  const CASES = {
    "lesson_poll 還沒登入": "ok now status session", "lesson_join 再送一次": "ok status seat", "lesson_save 再送一次": "ok dup sent_ms",
    "lesson_teacher_live 沒有班級代號": "ok key active",
    "lesson_sort_submit 再送一次": "ok orderOk descOk left", "lesson_draw_cards 再送一次": "ok cards", "lesson_pass_save 再送一次": "ok dup sent_ms updated_ms until"
  };
  const names = s => Object.keys(s.keys).sort();
  assert.deepEqual([...d.keys()].sort(), Object.keys(CASES).sort());
  for (const [what, list] of Object.entries(CASES)) assert.deepEqual(names(d.get(what)), list.split(" ").sort(), "示範模式 " + what);
  assert.deepEqual([...r.cases.keys()].sort(), Object.keys(CASES).filter(k => room.has(k.split(" ")[0])).sort());
  for (const [what, shape] of r.cases) {
    const x = C.diff(d.get(what), shape); // 假課堂沒有轉成 JSON，還沒有值的欄位（還沒登入的 seat）也在，實際上不會送出去
    assert.deepEqual([x.extra, x.lack.filter(k => !shape.keys[k] || shape.keys[k].t !== "null"), x.kind], [[], [], []], what);
  }
  assert.deepEqual(names(d.get("lesson_poll 還沒登入").keys.session), ["label", "lesson", "seats", "validSeats"]);
});

test("示範模式的每一支函式都走得到成功的回應", async () => {
  assert.deepEqual(minus(demo.keys(), await C.demoShapes()), []);
});

/* 假課堂沒有的函式，沒有另一邊可以比：成功時的欄位直接列在這裡。改回傳欄位時要連這張表一起改，
   改之前先在老師電腦跑 tools/check-rpc-contract.cjs，確認正式的也有那個欄位。 */
test("只有示範模式有的函式：成功時的欄位照這張表", async () => {
  const all = await C.demoShapes();
  const FIELDS = {
    lesson_create: "ok id code", lesson_class_save: "ok profile", lesson_class_archive: "ok profile",
    lesson_teacher_reset: "ok", lesson_teacher_close: "ok", lesson_teacher_archive: "ok", lesson_teacher_device: "ok",
    lesson_teacher_set_pin: "ok revoked", lesson_teacher_tokens_revoke: "ok count",
    lesson_sort_submit: "ok orderOk descOk left", lesson_draw_cards: "ok cards",
    lesson_work_issue: "ok key code work seat items now", lesson_work_open: "ok key work label seat items now", lesson_work_save: "ok sent_ms",
    lesson_teacher_work: "ok now label roster items", lesson_teacher_work_set: "ok now gate until", lesson_teacher_work_code: "ok rows", lesson_teacher_work_keys: "ok label list",
    lesson_teacher_pass_issue: "ok now list", lesson_pass_issue: "ok key code until now", lesson_pass_pending: "ok list now",
    lesson_pass_open: "ok now status seat group absent key until writable pages session mine grp voices", lesson_pass_save: "ok dup sent_ms updated_ms until" // dup 只有再送一次時才有
  };
  const names = s => Object.keys(s.keys).sort(), words = s => s.split(" ").sort();
  assert.deepEqual(minus(all.keys(), room), Object.keys(FIELDS).sort());
  for (const [fn, list] of Object.entries(FIELDS)) assert.deepEqual(names(all.get(fn)), words(list), fn);
  assert.deepEqual(names(all.get("lesson_teacher_pass_issue").keys.list.of), words("seat key code"));
  assert.deepEqual(names(all.get("lesson_pass_open").keys.session), words("lesson label seats groups reps ai_ops state rev"));
  assert.deepEqual(names(all.get("lesson_teacher_tokens_list").keys.items.of), words("id me label shared created_ms seen_ms"));
  assert.deepEqual(names(all.get("lesson_teacher_login")), words("ok token weak"));
  // Karel 作業
  const work = (fn, list) => names(all.get(fn).keys[list].of);
  assert.deepEqual(work("lesson_work_issue", "items"), words("page gate until state draft"));
  assert.deepEqual(work("lesson_work_open", "items"), words("page gate until state draft data sent sent_ms"));
  assert.deepEqual(work("lesson_teacher_work", "items"), words("page gate open until seats"));
  assert.deepEqual(names(all.get("lesson_teacher_work").keys.items.of.keys.seats.of), words("seat state result sent_ms updated_ms edited extra"));
  assert.deepEqual(work("lesson_teacher_work_code", "rows"), words("seat data sent sent_ms"));
  assert.deepEqual(work("lesson_teacher_work_keys", "list"), words("seat key code"));
});

test("作答回給誰，欄位就不同：學生的沒有 hidden、updated_ms，課後頁多核對版本用的時間；已知多給的不能再變多", async () => {
  const all = await C.demoShapes(), { room: r } = await both();
  const keys = (map, fn, list) => Object.keys(map.get(fn).keys[list].of.keys).sort();
  const BASE = ["attempts", "data", "page", "sent", "sent_ms"], with_ = (...more) => [...BASE, ...more].sort();
  assert.deepEqual(keys(r, "lesson_poll", "mine"), BASE);
  assert.deepEqual(keys(r, "lesson_poll", "grp"), with_("by"));
  assert.deepEqual(keys(r, "lesson_teacher_poll", "responses"), with_("owner", "hidden", "updated_ms"));
  // 示範模式扣掉已知多給的，要和上面一模一樣；已知多給的不見了，DEMO_EXTRA 也要拿掉
  const trimmed = (fn, list) => keys(all, fn, list).filter(k => !C.DEMO_EXTRA[`${fn} ${list}[].${k}`]);
  assert.deepEqual(trimmed("lesson_poll", "mine"), BASE);
  assert.deepEqual(trimmed("lesson_poll", "grp"), with_("by"));
  assert.deepEqual(trimmed("lesson_teacher_poll", "responses"), with_("owner", "hidden", "updated_ms"));
  assert.deepEqual(trimmed("lesson_pass_open", "mine"), with_("updated_ms"));
  assert.deepEqual(trimmed("lesson_pass_open", "grp"), with_("by"));
  for (const k of Object.keys(C.DEMO_EXTRA)) {
    const [, fn, list, field] = /^(\w+) (\w+)\[\]\.(\w+)$/.exec(k);
    assert.ok(keys(all, fn, list).includes(field), k + " 已經沒有多給，從 DEMO_EXTRA 拿掉");
  }
});

/* ---------- 掃描規則自己的測試：故意弄錯要抓得到 ---------- */
test("讀網站的呼叫：直接寫、變數、Object.assign、展開、沒有參數；只是比較名稱的不算", () => {
  const src = `
    rpc("lesson_a", { p_x: f(1, { p_no: 2 }), p_y, "p_z": "a,b}" });
    const args = { p_x: 1, p_y: [1, 2] };
    rpc('lesson_b', args, 5000);
    send("lesson_c", Object.assign({ p_x: 1 }, more));
    rpc("lesson_d", { ...args, p_q: 1 }); rpc("lesson_e");
    rpc("lesson_f", this.args());
    if (fn === "lesson_g") return;`;
  assert.deepEqual(C.callsIn(src).map(c => [c.fn, c.keys, c.whole]), [
    ["lesson_a", ["p_x", "p_y", "p_z"], true], ["lesson_b", ["p_x", "p_y"], false], ["lesson_c", ["p_x"], false],
    ["lesson_d", ["p_q"], false], ["lesson_e", [], true], ["lesson_f", [], false]]);
  assert.equal(C.callsIn(src)[1].line, 4);
  // 檔案自己包一層的：固定送的那幾個也算
  const desk = `const D = { async call(fn, more) { const r = await rpc(fn, Object.assign({ p_token: T.token, p_x: 1 }, more)); },
    go() { D.call("lesson_h"); D.call("lesson_i", { p_y: 1 }); rpc("lesson_j", { p_z: 1 }); } };`;
  assert.deepEqual(C.callsIn(desk).map(c => [c.fn, c.keys, c.whole]), [["lesson_h", ["p_token", "p_x"], true], ["lesson_i", ["p_token", "p_x", "p_y"], true], ["lesson_j", ["p_z"], true]]);
});

test("讀假伺服器：參數、錯誤碼連同叫用的小工具一起算；別支函式和註解裡的不算", () => {
  const src = [
    "  function ctx(db, c, dev) {", "    if (!c) return { err: \"NO_SESSION\" };", "  }",
    "  function find(db, a) {", "    return a.p_key || a.p_code;", "  }",
    "  const H = {",
    "    lesson_a: (db, a) => {", "      // 裡面的註解", "      const c = ctx(db, a.p_code); return { error: \"CLOSED\" };", "    },",
    "    // 下一支的說明 a.p_wrong", "    lesson_b: (db, a) => find(db, a),",
    "    lesson_c(a) { return find(db, { p_key: a.p_only }); }", "  };", "  a.p_outside"
  ].join("\n");
  const got = [...C.handlersIn(src, "const H = {")].map(([fn, h]) => [fn, [...h.reads], [...h.codes].sort()]);
  assert.deepEqual(got, [["lesson_a", ["p_code"], ["CLOSED", "NO_SESSION"]], ["lesson_b", ["p_key", "p_code"], []], ["lesson_c", ["p_only"], []]]);
  assert.throws(() => C.handlersIn(src, "沒有這一行"), /找不到/);
});

test("比欄位：多的、少的、種類不同都抓得到；空的、還沒有值的、用座號當鍵的不比", () => {
  const d = (a, b) => { const x = C.diff(C.shapeOf(a), C.shapeOf(b)); return [x.extra, x.lack, x.kind]; };
  assert.deepEqual(d({ ok: true, a: 1 }, { ok: true, b: 1 }), [["a"], ["b"], []]);
  assert.deepEqual(d({ list: [{ x: 1 }, { x: 1, y: 2 }] }, { list: [{ x: 1 }] }), [["list[].y"], [], []]);
  assert.deepEqual(d({ s: { a: { b: 1 } } }, { s: { a: 1 } }), [[], [], ["s.a"]]);
  assert.deepEqual(d({ a: null, list: [], g: { 1: 2 } }, { a: { b: 1 }, list: [{ x: 1 }], g: { 1: { z: 1 } } }), [[], [], []]);
});
