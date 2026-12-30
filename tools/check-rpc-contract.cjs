/* 對照三方：網站呼叫的函式 ↔ 示範模式（js/demo.js）↔ 真的資料庫。只在老師電腦跑，改過資料庫或示範模式之後跑一次：

     node tools/check-rpc-contract.cjs --db /Users/老師/專案資料夾/db
     node tools/check-rpc-contract.cjs --db … --sql 草稿.sql      連還沒裝上去的草稿一起看（可以給好幾個）

   資料庫檔的位置：--db 資料夾，或環境變數 PDC_DB_DIR，都沒給就找專案裡的 db/。讀裡面的 functions.sql。
   資料庫檔不公開，GitHub 上沒有：找不到就印「略過」，結束碼 0。
   只印函式名、參數名、欄位名、錯誤碼，不印 SQL 原文，也不寫任何檔案。結果不要貼到 PR 或 issue。

   結束碼：0 沒有問題，1 有「問題」。「提醒」「看不出來」不算失敗：
     問題      示範模式能跑、正式會壞的差異（參數資料庫不認得、示範多回了欄位、資料庫沒有這支…）
     提醒      示範模式比較簡單的地方（沒有模擬的檢查、少回的欄位），多半不必補。
               只存在資料庫裡的錯誤碼、欄位不要為了補齊而寫進公開的 js/demo.js
     看不出來  回傳內容是組出來的，用文字規則讀不懂，要自己看

   前半（讀網站、讀示範模式、實際走一遍）tests/rpc-contract.test.cjs 也在用；
   讀 SQL 的部分用自己編的假 SQL 測（tests/rpc-contract-tool.test.cjs）。 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const NAME = "lesson_[a-z0-9_]+";

/* ---------- 已知、允許的差異。差異不見了要從這裡刪掉，tests/rpc-contract.test.cjs 會提醒 ---------- */
// 網站有呼叫、示範模式沒有
const DEMO_MISSING = {
  lesson_poll_v2: "「沒變就不傳」的開關預設關，示範模式一律走 lesson_poll",
  lesson_teacher_poll_v2: "精簡輪詢的開關預設關，示範模式一律走 lesson_teacher_poll",
  lesson_teacher_history: "較長的課堂清單還沒打開，沒有時會退回 lesson_teacher_sessions"
};
// 示範模式有、網站還沒有呼叫
const DEMO_AHEAD = {
  lesson_pass_issue: "課後頁：平板自己領連結，之後才接上畫面",
  lesson_pass_pending: "課後頁：下次上課的提醒，之後才接上畫面"
};
// 網站有呼叫，但功能還沒打開，資料庫可能還沒裝
const DB_LATER = [...Object.keys(DEMO_MISSING), ...Object.keys(DEMO_AHEAD), "lesson_teacher_pass_issue", "lesson_pass_open", "lesson_pass_save"];
// 示範模式多回的欄位。網站的程式沒有用到，但既有測試在看
const DEMO_EXTRA = {
  "lesson_poll mine[].owner": "tests/try-core.test.cjs 用 resp() 找學生自己的作答",
  "lesson_poll grp[].owner": "同上",
  "lesson_pass_open mine[].owner": "和 lesson_poll 共用同一個寫法",
  "lesson_pass_open grp[].owner": "同上",
  "lesson_teacher_poll responses[].by": "tests/makeup-demo.test.cjs 用它確認是誰補交的"
};

/* ---------- 文字掃描的小工具（JS 和 SQL 共用） ---------- */
/* 從 i 開始是引號就跳到引號後面。SQL 的反斜線不是跳脫字元；'' 會當成兩個相連的字串，結果一樣 */
function skipQuote(text, i, sql) {
  const q = text[i];
  if (q !== "'" && q !== '"' && (sql || q !== "`")) return i;
  for (let k = i + 1; k < text.length; k++) {
    if (!sql && text[k] === "\\") k++;
    else if (text[k] === q) return k + 1;
  }
  return text.length;
}
/* 逐字走過最外層（不進括號、不進引號）；fn 回 true 就停，回傳停下的位置，沒停回 -1 */
function walkTop(text, fn, sql, from = 0) {
  let depth = 0;
  for (let i = from; i < text.length;) {
    const j = skipQuote(text, i, sql);
    if (j > i) { i = j; continue; }
    const c = text[i];
    if (depth === 0 && fn(c, i)) return i;
    if ("([{".includes(c)) depth++; else if (")]}".includes(c)) depth = Math.max(0, depth - 1);
    i++;
  }
  return -1;
}
/* text[i] 是左括號，回傳對應右括號後面的位置 */
function closeOf(text, i, sql) {
  let depth = 0;
  for (let k = i; k < text.length;) {
    const j = skipQuote(text, k, sql);
    if (j > k) { k = j; continue; }
    if ("([{".includes(text[k])) depth++;
    else if (")]}".includes(text[k]) && --depth === 0) return k + 1;
    k++;
  }
  return text.length;
}
function split(text, mark, sql) {
  const out = []; let at = 0;
  walkTop(text, (c, i) => { if (c === mark) { out.push(text.slice(at, i)); at = i + 1; } return false; }, sql);
  out.push(text.slice(at));
  return out.map(s => s.trim()).filter(Boolean);
}

/* ---------- 網站：js/ 裡呼叫了哪些函式、送了哪些參數 ---------- */
/* 物件文字 { a: 1, b, ...c } 的鍵；有展開就看不完整 */
function literalKeys(text) {
  const parts = split(text.slice(1, closeOf(text, 0) - 1), ",");
  return { keys: parts.filter(p => !p.startsWith("...")).map(p => /^["']?([A-Za-z_$][\w$]*)/.exec(p)?.[1]).filter(Boolean), whole: !parts.some(p => p.startsWith("...")) };
}
function argKeys(expr, before) {
  if (expr.startsWith("{")) return literalKeys(expr);
  const m = /^Object\.assign\(\s*(?=\{)/.exec(expr);
  if (m) return { keys: literalKeys(expr.slice(m[0].length)).keys, whole: false };
  if (/^\w+$/.test(expr)) { // 變數：找前面最近一次宣告。之後可能再加欄位，所以不當成完整的
    const at = [...before.matchAll(new RegExp(`(?:const|let|,)\\s*${expr}\\s*=\\s*(?=\\{|Object\\.assign\\()`, "g"))].at(-1);
    if (at) return { keys: argKeys(before.slice(at.index + at[0].length), "").keys, whole: false };
  }
  return { keys: [], whole: false };
}
/* 一支檔案裡的呼叫：[{ fn, keys, whole, line }]。只認「括號後面接著函式名」的寫法，單純比較名稱的不算。
   檔案自己包一層、固定幾個參數的（js/work-desk.js 的 call(fn, more)：rpc(fn, Object.assign({ p_token… }, more))），那幾個參數一起算 */
function callsIn(src) {
  const out = [], wrap = /\bcall\((\w+), \w+\) \{[^}]*?\brpc\(\1, Object\.assign\(\s*(?=\{)/.exec(src);
  const fixed = wrap ? literalKeys(src.slice(wrap.index + wrap[0].length)).keys : [];
  for (const m of src.matchAll(new RegExp(`\\(\\s*(["'])(${NAME})\\1\\s*([,)])`, "g"))) {
    const line = src.slice(0, m.index).split("\n").length;
    const more = /\.call$/.test(src.slice(0, m.index)) ? fixed : [];
    if (m[3] === ")") { out.push({ fn: m[2], keys: [...more], whole: true, line }); continue; }
    const args = split(src.slice(m.index + 1, closeOf(src, m.index) - 1), ","), a = argKeys(args[1] || "{}", src.slice(0, m.index));
    out.push({ fn: m[2], line, keys: [...more, ...a.keys], whole: a.whole });
  }
  return out;
}
/* 整個網站：Map 函式名 → [{ file, line, keys, whole }]。示範模式自己、外部套件不算 */
function siteCalls(root = ROOT) {
  const out = new Map();
  const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).forEach(e => {
    const file = dir + "/" + e.name;
    if (e.isDirectory()) { if (e.name !== "vendor") walk(file); return; }
    if (!file.endsWith(".js") || /^js\/demo(-private)?\.js$/.test(file)) return;
    for (const c of callsIn(fs.readFileSync(path.join(root, file), "utf8"))) out.set(c.fn, (out.get(c.fn) || []).concat({ file, ...c }));
  });
  walk("js");
  return out;
}

/* ---------- 假伺服器：有哪些函式、各讀了哪些參數、會回哪些錯誤碼 ---------- */
/* 讀的是原始碼文字：open 那一行到收尾的 };，每支函式縮排固定多兩格。
   函式裡叫用的小工具（ctx、can、student…）也算進去 */
function handlersIn(src, open) {
  const at = src.indexOf(open); if (at < 0) throw new Error("找不到「" + open + "」，寫法改過的話這裡要一起改");
  const pad = /[^\n]*$/.exec(src.slice(0, at))[0].length, end = src.indexOf("\n" + " ".repeat(pad) + "};", at);
  const block = src.slice(at, end), heads = [...block.matchAll(new RegExp(`^ {${pad + 2}}(${NAME})(?=[:(])`, "gm"))];
  // 小工具都縮排兩格；第一行以 { 結尾的，一直到同樣縮排的 }
  const tools = [...src.matchAll(/^ {2}(?:function (\w+)\(|const (\w+) = (?:\w+ => )?(?:\w+|\([^()]*\)) => ).*$/gm)]
    .map(m => ({ name: m[1] || m[2], text: m[0].endsWith("{") ? src.slice(m.index, src.indexOf("\n  }", m.index)) : m[0] }));
  const reads = text => [...text.matchAll(/\ba\.(p_\w+)/g)].map(m => m[1]);
  const codes = text => [...text.matchAll(/"([A-Z]{4,}(?:_[A-Z]+)*|[A-Z]{2,}(?:_[A-Z]+)+)"/g)].map(m => m[1]);
  return new Map(heads.map((h, i) => {
    const text = block.slice(h.index, heads[i + 1]?.index).replace(new RegExp(`^ {${pad + 2}}/[/*][\\s\\S]*`, "m"), ""); // 下一支函式前面的註解不算
    const used = tools.filter(t => new RegExp(`\\b${t.name}\\(`).test(text));
    // 小工具要拿到整包參數 a 才算它讀的；codes 不管怎麼叫都算
    const whole = used.filter(t => new RegExp(`\\b${t.name}\\((?:db, )?a\\)`).test(text) || /^ {2}const \w+ = fn => a =>/.test(t.text));
    return [h[1], { reads: new Set([text, ...whole.map(t => t.text)].flatMap(reads)), codes: new Set([text, ...used.map(t => t.text)].flatMap(codes)) }];
  }));
}
const demoHandlers = (root = ROOT) => handlersIn(fs.readFileSync(path.join(root, "js/demo.js"), "utf8"), "const H = {");
const roomHandlers = (root = ROOT) => handlersIn(fs.readFileSync(path.join(root, "tests/helpers/env.cjs"), "utf8"), "room.handlers = {");

/* ---------- 回傳的樣子：只看欄位名，不看值 ----------
   { t: "object", keys }、{ t: "array", of }、{ t: "map" }（用座號、頁代號當鍵的，不比）、{ t: "null" }、{ t: "value" }、{ t: "?" } 看不出來 */
function shapeOf(v) {
  if (v === null || v === undefined) return { t: "null" };
  if (Array.isArray(v)) return { t: "array", of: v.map(shapeOf).reduce(merge, { t: "null" }) };
  if (typeof v !== "object") return { t: "value" };
  const keys = Object.keys(v);
  if (keys.every(k => /^\d/.test(k))) return { t: "map" };
  return { t: "object", keys: Object.fromEntries(keys.map(k => [k, shapeOf(v[k])])) };
}
const vague = s => s.t === "null" || s.t === "?";
function merge(a, b) {
  if (vague(a)) return b.t === "null" ? a : b;
  if (vague(b)) return a;
  if (a.t === "array" && b.t === "array") return { t: "array", of: merge(a.of, b.of) };
  if (a.t === "object" && b.t === "object") {
    const keys = { ...a.keys };
    for (const [k, v] of Object.entries(b.keys)) keys[k] = keys[k] ? merge(keys[k], v) : v;
    return { t: "object", keys };
  }
  return a.t === "map" ? b : a;
}
/* 兩邊的差異：extra 只有 a 有、lack 只有 b 有、kind 種類不同、unknown 是 b 看不出來而 a 有內容的地方。路徑像 session.state、mine[].owner */
function diff(a, b, at = "", out = { extra: [], lack: [], kind: [], unknown: [] }) {
  const here = at || "（整個回應）";
  if (b.t === "?") { if (a.t === "object" || a.t === "array") out.unknown.push(here); return out; }
  if (a.t === "?" || a.t === "null" || b.t === "null" || a.t === "map" || b.t === "map") return out;
  if (a.t !== b.t) { out.kind.push(here); return out; }
  if (a.t === "array") return diff(a.of, b.of, at + "[]", out);
  if (a.t !== "object") return out;
  const sub = k => at ? at + "." + k : k;
  for (const k of Object.keys(a.keys)) if (b.keys[k]) diff(a.keys[k], b.keys[k], sub(k), out); else out.extra.push(sub(k));
  for (const k of Object.keys(b.keys)) if (!a.keys[k]) out.lack.push(sub(k));
  return out;
}

/* ---------- 實際走一遍 ---------- */
/* 本機預覽的一個分頁（示範模式只在 localhost 啟用）。call(函式, 參數) 直接問示範模式 */
function openDemo(o = {}) {
  const { createEnv } = require("../tests/helpers/env.cjs");
  const env = createEnv({ page: "teacher", scripts: { until: "js/course-loader.js" }, ...o,
    before(e) { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); } });
  env.load("js/demo.js");
  env.call = async (fn, args) => {
    const waiting = env.run("rpc")(fn, args);
    await env.tick(60); // 示範模式每次回應前會等一下
    return JSON.parse(JSON.stringify(await waiting));
  };
  return env;
}
/* 同一堂課的一套流程。ask(函式, 參數) 問其中一個假伺服器，回傳 Map 函式名 → 成功時的樣子（走過好幾次就合在一起）。
   only：只走這些函式（自動測試的假課堂沒有開課、排序這些）。
   同一支函式有兩種回應時（同一次再送一遍、還沒登入…），合在一起會看不出其中一種少了欄位，所以另外記在 .cases：「函式名 情況」→ 樣子 */
const LESSON = { lesson: 12, label: "對照班", groups: { 1: 1, 2: 1, 3: 2 }, reps: { "1-5": { 1: 1 }, "2-7a": { 1: 1 } } };
const STATE = { draftId: "d1", classKey: "K1", profileId: "c1", page: "1-6", roster: [1, 2, 3], absent: [], focus: { free: {} },
  pages: { "1-5": { open: true }, "1-6": { open: true, at: 1 }, "2-7": { open: true } } };
async function walkServer(ask, session, only) {
  const shapes = new Map(), T = { p_token: session.token, p_id: session.id }, D = { p_code: session.code, p_device: "contract-device-1" };
  const cases = shapes.cases = new Map();
  const go = async (fn, args, when) => {
    if (only && !only.has(fn)) return {};
    const r = await ask(fn, args);
    if (r && r.ok === false) throw new Error(`${fn} 沒有成功：${r.error}`);
    shapes.set(fn, merge(shapes.get(fn) || { t: "null" }, shapeOf(r)));
    if (when) cases.set(fn + " " + when, shapeOf(r));
    return r;
  };
  const save = { ...D, p_page: "1-6", p_kind: "p", p_part: null, p_value: { choice: "A" }, p_slot: null };
  await go("lesson_teacher_login", { p_pin: "12345", p_label: "Mac・Chrome", p_shared: false, p_device: "t" });
  await go("lesson_teacher_tokens_list", { p_token: T.p_token });
  await go("lesson_teacher_tokens_revoke", { p_token: T.p_token, p_id: "demo-phone" });
  await go("lesson_teacher_set_pin", { p_token: T.p_token, p_new: "24681357", p_device: "t" });
  await go("lesson_teacher_sessions", { p_token: T.p_token });
  await go("lesson_course_names", { p_token: T.p_token, p_id: "g9-design", p_name: "產品" });
  await go("lesson_teacher_live", { ...T, p_mode: "force" });
  await go("lesson_find", { p_key: "K1" });
  await go("lesson_poll", D, "還沒登入");
  await go("lesson_join", { ...D, p_seat: 1 });
  await go("lesson_join", { ...D, p_seat: 1 }, "再送一次");
  await go("lesson_save", { ...save, p_send: false, p_req: "r1" });
  await go("lesson_save", { ...save, p_send: true, p_req: "r2" });
  await go("lesson_save", { ...save, p_send: true, p_req: "r2" }, "再送一次");
  await go("lesson_teacher_write", { ...T, p_page: "1-8", p_owner: "g1", p_part: null, p_value: { a: "x" }, p_set_sent: true, p_hidden: false });
  await go("lesson_sort_submit", { ...D, p_order: ["規劃"], p_desc: ["B"], p_req: "r3" });
  await go("lesson_sort_submit", { ...D, p_order: ["規劃"], p_desc: ["B"], p_req: "r3" }, "再送一次");
  await go("lesson_draw_cards", { ...D, p_swap: null, p_reason: null, p_req: "r4" });
  await go("lesson_draw_cards", { ...D, p_swap: null, p_reason: null, p_req: "r4" }, "再送一次");
  await go("lesson_poll", D);
  await go("lesson_focus", { ...D, p_away: true, p_kind: "hidden", p_page: "1-6", p_free: false });
  await go("lesson_teacher_focus", { ...T, p_log: true });
  await go("lesson_teacher_poll", { ...T, p_with_private: true });
  await go("lesson_teacher_set_notes", { p_token: T.p_token, p_page: "1-6", p_lines: [{ t: "提詞", c: "" }] });
  const classes = await go("lesson_classes", { p_token: T.p_token });
  if (classes[0]) {
    await go("lesson_class_save", { p_token: T.p_token, p_profile: classes[0], p_rev: classes[0].rev });
    // Karel 作業跟著班級：先開放一題，平板領連結，回家打開、存、繳交，老師再看
    const W = { p_token: T.p_token, p_class_key: classes[0].class_key, p_work: "karel-1" };
    await go("lesson_teacher_work_set", { ...W, p_page: "kl5-1", p_open: true, p_until: session.until });
    await ask("lesson_teacher_update", { ...T, p_rev: null, p_state: { ...STATE, classKey: W.p_class_key } });
    const mine = await go("lesson_work_issue", { ...D, p_work: W.p_work });
    await go("lesson_work_open", { p_key: null, p_code: mine.code, p_client: "contract-client-1" });
    const sent = { code: "x", result: "1 / 1 通過", at: 1, extra: { c1: { code: "y", result: "0 / 1 通過", at: 1 } } };
    await go("lesson_work_save", { p_key: mine.key, p_page: "kl5-1", p_value: sent, p_send: true, p_req: "r6" });
    await go("lesson_work_open", { p_key: mine.key, p_code: null, p_client: "contract-client-1" });
    await go("lesson_teacher_work", W);
    await go("lesson_teacher_work_code", { ...W, p_page: "kl5-1" });
    await go("lesson_teacher_work_keys", { ...W, p_renew: null });
    await ask("lesson_teacher_update", { ...T, p_rev: null, p_state: STATE });
    await go("lesson_class_archive", { p_token: T.p_token, p_id: classes[0].id, p_archived: true });
  }
  const { rev } = (await ask("lesson_teacher_poll", { ...T, p_with_private: false })).session;
  await go("lesson_teacher_update", { ...T, p_rev: rev, p_state: { ...STATE, makeup: { at: 1, until: session.until, pages: ["1-7"], review: true } } });
  const list = (await go("lesson_teacher_pass_issue", { ...T, p_seats: [1] })).list || [];
  await go("lesson_pass_issue", D);
  await go("lesson_pass_open", { p_key: (list[0] || {}).key, p_code: null, p_client: null });
  const late = { p_key: (list[0] || {}).key, p_page: "1-7", p_part: null, p_value: { a: 1 }, p_send: true, p_req: "r5", p_seen: null };
  await go("lesson_pass_save", late);
  await go("lesson_pass_save", late, "再送一次");
  await go("lesson_pass_pending", D);
  // 沒有班級代號的課堂（舊的，或沒有存班級）：這一支只回一部分的欄位
  await ask("lesson_teacher_update", { ...T, p_rev: null, p_state: { ...STATE, classKey: null } });
  await go("lesson_teacher_live", { ...T, p_mode: "check" }, "沒有班級代號");
  await go("lesson_teacher_device", { ...T, p_device: D.p_device, p_action: "logout" });
  await go("lesson_teacher_reset", { ...T, p_page: null, p_state: null, p_logout: true });
  await go("lesson_teacher_close", { ...T, p_active: false });
  await go("lesson_teacher_archive", T);
  return shapes;
}
/* 示範模式每支函式成功時的樣子 */
async function demoShapes(only) {
  const desk = openDemo(), a = { p_token: "demo", p_lesson: LESSON.lesson, p_label: LESSON.label, p_seats: 3, p_groups: LESSON.groups, p_reps: LESSON.reps, p_ai: {}, p_state: STATE };
  const old = await desk.call("lesson_create", { ...a, p_state: { ...STATE, makeup: { at: 1, until: desk.now() + 1e9, pages: ["1-7"], review: true } } }); // 較早的一堂：lesson_pass_pending 才有東西
  await desk.tick(1000);
  const s = await desk.call("lesson_create", a);
  const shapes = await walkServer(desk.call, { token: "demo", id: s.id, code: s.code, until: desk.now() + 1e9 }, only);
  if (!only || only.has("lesson_create")) shapes.set("lesson_create", merge(shapeOf(old), shapeOf(s)));
  return shapes;
}
/* 自動測試的假課堂（tests/helpers/env.cjs 的 classroom()） */
async function roomShapes() {
  const { classroom } = require("../tests/helpers/env.cjs"), room = classroom({ ...LESSON, seats: 3, state: STATE });
  const ask = async (fn, args) => room.handlers[fn](args); // 不轉成 JSON：還沒有值（undefined）的欄位也算有
  return walkServer(ask, { token: room.token, id: room.session.id, code: room.session.code, until: room.now() + 1e9 }, new Set(Object.keys(room.handlers)));
}
/* 真的開學生頁、控制台操作一輪，記下實際送出的參數：Map 函式名 → [送過的參數名]。
   補原始碼看不出來的地方（參數是變數、別的函式組的） */
async function siteParams() {
  const { classroom, openStudent, openTeacher } = require("../tests/helpers/env.cjs"), out = new Map();
  const note = env => env.rpc.calls.forEach(c => out.set(c.fn, (out.get(c.fn) || []).concat([Object.keys(c.args || {})])));
  const pages = Object.fromEntries(["1-1d", "1-5", "2-7"].map(id => [id, { open: true }]));
  const room = classroom({ lesson: 1, seats: 6, reps: { "1-5": { 1: 1 }, "2-7a": { 1: 1 } }, state: { classKey: "K1", page: "1-1d", pages, focus: {} } });
  const kid = await openStudent({ room, seat: 1 }), desk = await openTeacher({ room });
  kid.rpc.on("lesson_sort_submit", { ok: true });
  desk.rpc.on("lesson_teacher_reset", { ok: true }).on("lesson_teacher_close", { ok: true });
  await kid.click('[data-act="vote"]');
  kid.setHidden(true); await kid.flush(); kid.setHidden(false); await kid.flush();
  room.setPage("1-5", { open: true }); await room.tick(3000);
  for (const b of kid.$$('[data-act="pick"]').map(x => x.getAttribute("data-n"))) await kid.click(`[data-act="pick"][data-n="${b}"]`);
  for (let i = 0; i < 6; i++) await kid.choose("#sd-" + i, "ABCDEF"[i]);
  await kid.click('[data-act="sortsend"]');
  await desk.act("end"); // 收件：控制台寫課堂狀態
  await desk.act("resetpage"); await desk.act("resetpage");
  await room.tick(1500);
  const kid2 = classroom({ lesson: 2, seats: 6, page: "2-7", reps: { "2-7a": { 1: 1 } } }), s2 = await openStudent({ room: kid2, seat: 1 });
  s2.rpc.on("lesson_draw_cards", { ok: true, cards: [1, 2] });
  await s2.act("draw");
  // 控制台的 Karel 作業：四支函式的參數是 WorkDesk.call() 組的
  const page = "kl5-1", work = await openTeacher({ search: "?w=K1", before(e) {
    e.rpc.on("lesson_classes", [{ id: "c1", class_key: "K1", label: "對照班", roster: [1], rev: 1 }]).on("lesson_teacher_sessions", [])
      .on("lesson_teacher_work", { ok: true, now: e.now(), label: "對照班", roster: [1], items: [{ page, gate: "locked", open: false, until: null, seats: [{ seat: 1, state: "none" }] }] })
      .on("lesson_teacher_work_set", { ok: true, now: e.now(), gate: "open", until: null }).on("lesson_teacher_work_code", { ok: true, rows: [] }).on("lesson_teacher_work_keys", { ok: false, error: "NO_CLASS" });
  } });
  for (const wd of ["go", "code", "print"]) await work.click(`[data-wd="${wd}"]`);
  [kid, desk, s2, work].forEach(note);
  return out;
}

/* ---------- 讀 SQL ---------- */
/* 拿掉註解，引號裡面的不動 */
function stripSql(sql) {
  let out = "";
  for (let i = 0; i < sql.length;) {
    const j = skipQuote(sql, i, true);
    if (j > i) { out += sql.slice(i, j); i = j; }
    else if (sql.startsWith("--", i)) { const k = sql.indexOf("\n", i); i = k < 0 ? sql.length : k; }
    else if (sql.startsWith("/*", i)) { const k = sql.indexOf("*/", i); i = k < 0 ? sql.length : k + 2; out += " "; }
    else out += sql[i++];
  }
  return out;
}
/* Map 函式名 → { params: [{ name, need }], body }。同名的以後面的為準（草稿會蓋掉現在的） */
function parseSql(text) {
  const sql = stripSql(text), out = new Map();
  for (const m of sql.matchAll(/\bcreate\s+(?:or\s+replace\s+)?function\s+(?:\w+\.)?(\w+)\s*(?=\()/gi)) {
    const at = m.index + m[0].length, end = closeOf(sql, at, true);
    const params = split(sql.slice(at + 1, end - 1), ",", true).filter(p => !/^out\s/i.test(p))
      .map(p => ({ name: /^(?:(?:in|inout|variadic)\s+)?(\w+)/i.exec(p)[1], need: !/\bdefault\b|=/i.test(p) }));
    const q = /^[\s\S]*?\bas\s+(\$\w*\$)/i.exec(sql.slice(end)), from = q ? end + q[0].length : 0, to = q ? sql.indexOf(q[1], from) : -1;
    out.set(m[1], { params, body: to < 0 ? "" : sql.slice(from, to) });
  }
  return out;
}
/* 最外層的關鍵字在哪裡（沒有回 -1） */
function wordAt(text, word, from = 0) {
  const re = new RegExp(`^${word}\\b`, "i");
  return walkTop(text, (c, i) => (i === 0 || /\W/.test(text[i - 1])) && re.test(text.slice(i, i + word.length + 1)), true, from);
}
/* 一支函式裡的 return，回傳 { ok: 成功時的樣子, all 讀到幾個 return } */
function sqlShape({ body }) {
  const lines = split(body, ";", true), vars = new Map();
  const put = (name, expr) => vars.set(name.toLowerCase(), (vars.get(name.toLowerCase()) || []).concat(expr));
  for (const s of lines) {
    const set = /(?:^|\s)(\w+)(?:\s+(?:int|integer|bigint|boolean|text|jsonb|uuid|timestamptz))?\s*:=\s*([\s\S]+)$/i.exec(s);
    if (set) put(set[1], set[2]);
    const into = wordAt(s, "into"), sel = into < 0 ? -1 : wordAt(s, "select");
    if (sel < 0 || sel > into) continue;
    const names = /^into\s+(?:strict\s+)?(\w+(?:\s*,\s*\w+)*)/i.exec(s.slice(into));
    const exprs = split(s.slice(sel + 6, into), ",", true);
    if (names) names[1].split(",").forEach((n, i) => { if (exprs[i]) put(n.trim(), exprs[i]); });
  }
  const seen = new Set();
  const known = list => list.reduce((a, b) => vague(a) ? (vague(b) && a.t === "?" ? a : b) : vague(b) ? a : merge(a, b), { t: "null" });
  function read(raw) {
    let e = raw.trim();
    while (/::\s*\w+(?:\[\])?$/.test(e)) e = e.replace(/::\s*\w+(?:\[\])?$/, "").trim();
    if (e[0] === "(" && closeOf(e, 0, true) === e.length) return read(e.slice(1, -1));
    if (/^null$/i.test(e)) return { t: "null" };
    if (/^(?:true|false|-?[\d.]+)$/i.test(e) || e[0] === "'" && skipQuote(e, 0, true) === e.length) return /^'(?:\{\}|\[\])'$/.test(e) ? { t: "null" } : { t: "value" };
    if (/^select\b/i.test(e)) { const f = wordAt(e, "from"); return read(split(e.slice(6, f < 0 ? undefined : f), ",", true)[0] || "null"); }
    if (/^case\b/i.test(e)) {
      const cuts = []; for (let i = 0; (i = walkTop(e, (c, k) => /\W/.test(e[k - 1] || " ") && /^(?:when|then|else|end)\b/i.test(e.slice(k, k + 5)), true, i)) >= 0; i++) cuts.push(i);
      return known(cuts.filter(i => /^(?:then|else)/i.test(e.slice(i))).map(i => read(e.slice(i + 4, cuts.find(k => k > i)))));
    }
    const call = /^(\w+)\s*(?=\()/.exec(e);
    if (call && closeOf(e, call[0].length, true) === e.length) {
      const name = call[1].toLowerCase(), args = split(e.slice(call[0].length + 1, -1), ",", true);
      if (name === "coalesce") return known(args.map(read));
      if (name === "jsonb_agg") { const o = wordAt(args[0], "order"); return { t: "array", of: read(o < 0 ? args[0] : args[0].slice(0, o)) }; }
      if (name === "jsonb_build_array") return { t: "array", of: args.map(read).reduce(merge, { t: "null" }) };
      if (name === "jsonb_build_object") {
        const keys = {};
        for (let i = 0; i < args.length; i += 2) { const k = /^'(\w+)'$/.exec(args[i]); if (!k) return { t: "?" }; keys[k[1]] = read(args[i + 1] || "null"); }
        return { t: "object", keys };
      }
      return { t: "?" };
    }
    const v = e.toLowerCase();
    if (!vars.has(v) || seen.has(v)) return { t: "?" };
    seen.add(v); const r = known(vars.get(v).map(read)); seen.delete(v);
    return r;
  }
  const backs = lines.map(s => /(?:^|\s)return\s+([\s\S]+)$/i.exec(s)).filter(Boolean).map(m => m[1]);
  // 失敗的回應（'ok', false）不算
  const good = backs.filter(e => !/^jsonb_build_object\s*\(\s*'ok'\s*,\s*false\b/i.test(e)).map(read);
  return good.length ? good.reduce((a, b) => a.t === "?" ? a : b.t === "?" ? b : merge(a, b)) : { t: "?" };
}
/* 這支函式（連同它叫用的）會出現的錯誤碼 */
function sqlCodes(fns, name, seen = new Set()) {
  if (seen.has(name)) return new Set();
  seen.add(name);
  const { body } = fns.get(name), out = new Set([...body.matchAll(/'([A-Z][A-Z_]{2,})'/g)].map(m => m[1]));
  for (const m of body.matchAll(/\b(\w+)\s*\(/g)) if (fns.has(m[1])) sqlCodes(fns, m[1], seen).forEach(c => out.add(c));
  return out;
}

/* ---------- 對照 ----------
   fns parseSql 的結果；calls siteCalls()；params siteParams()；demo demoHandlers()；shapes demoShapes()；later 還沒裝也沒關係的函式 */
function compare({ fns, calls, params = new Map(), demo, shapes, later = DB_LATER, extra = DEMO_EXTRA }) {
  const problems = [], notes = [], unknown = [], list = a => [...a].join("、");
  const names = [...new Set([...calls.keys(), ...demo.keys()])].sort();
  const used = new Set([...demo.values()].flatMap(h => [...h.codes])), never = new Set(); // 整個示範模式都沒有的錯誤碼，合成一行講
  for (const fn of names) {
    const db = fns.get(fn), site = calls.get(fn) || [], h = demo.get(fn);
    if (!db) {
      if (later.includes(fn)) notes.push(`${fn}：資料庫還沒有（功能還沒打開）`);
      else problems.push(`${fn}：資料庫沒有這支函式`);
      continue;
    }
    if (!h && !DEMO_MISSING[fn]) problems.push(`${fn}：示範模式沒有`);
    const has = new Set(db.params.map(p => p.name)), need = db.params.filter(p => p.need).map(p => p.name);
    const sites = site.map(c => ({ at: `${c.file}:${c.line}`, keys: c.keys, whole: c.whole })).concat((params.get(fn) || []).map(keys => ({ at: "實際操作時", keys, whole: true })));
    const said = new Set(), say = s => { if (!said.has(s)) { said.add(s); problems.push(s); } };
    for (const c of sites) {
      const bad = c.keys.filter(k => !has.has(k)), miss = c.whole ? need.filter(k => !c.keys.includes(k)) : [];
      if (bad.length) say(`${fn}：網站送了資料庫不認得的參數 ${list(bad)}（${c.at}）`);
      if (miss.length) say(`${fn}：網站少送了必填的參數 ${list(miss)}（${c.at}）`);
    }
    if (!h) continue;
    const bad = [...h.reads].filter(k => !has.has(k)); if (bad.length) problems.push(`${fn}：示範模式讀了資料庫沒有的參數 ${list(bad)}`);
    const codes = sqlCodes(fns, fn), fake = [...h.codes].filter(c => !codes.has(c)), skip = [...codes].filter(c => !h.codes.has(c) && (used.has(c) || !never.add(c)));
    if (fake.length) (site.length ? problems : notes).push(`${fn}：示範模式的錯誤碼資料庫不會回 ${list(fake)}`);
    if (skip.length) notes.push(`${fn}：示範模式沒有模擬的錯誤碼 ${list(skip)}`);
    const mine = shapes.get(fn); if (!mine) { unknown.push(`${fn}：示範模式沒有走到成功的回應`); continue; }
    const d = diff(mine, sqlShape(db));
    const more = d.extra.filter(k => !extra[`${fn} ${k}`]), fine = d.extra.filter(k => extra[`${fn} ${k}`]);
    if (more.length) problems.push(`${fn}：示範模式多回了欄位 ${list(more)}`);
    if (d.kind.length) problems.push(`${fn}：欄位的種類不同 ${list(d.kind)}`);
    if (fine.length) notes.push(`${fn}：示範模式多回了欄位 ${list(fine)}（已知）`);
    if (d.lack.length) notes.push(`${fn}：示範模式少回了欄位 ${list(d.lack)}`);
    if (d.unknown.length) unknown.push(`${fn}：${list(d.unknown)}`);
  }
  if (never.size) notes.push(`整個示範模式都沒有模擬的錯誤碼：${list(never)}`);
  for (const fn of later) if (fns.has(fn)) notes.push(`${fn}：資料庫已經有了，可以從 DB_LATER 拿掉`);
  return { problems, notes, unknown, others: [...fns.keys()].filter(n => !names.includes(n)).length };
}

/* ---------- 指令 ---------- */
function options(argv, env) {
  const o = { db: env.PDC_DB_DIR || path.join(ROOT, "db"), sql: [] };
  for (let i = 0; i < argv.length; i += 2) {
    if (!["--db", "--sql"].includes(argv[i]) || !argv[i + 1]) throw new Error("用法：node tools/check-rpc-contract.cjs [--db 資料夾] [--sql 草稿檔]…");
    if (argv[i] === "--db") o.db = argv[i + 1]; else o.sql.push(argv[i + 1]);
  }
  return o;
}
async function main(argv = process.argv.slice(2), env = process.env, print = console.log) {
  const o = options(argv, env), file = path.join(o.db, "functions.sql");
  if (!fs.existsSync(file)) { print("沒有資料庫檔，略過（用 --db 指到老師電腦上的 db 資料夾）"); return 0; }
  const fns = parseSql([file, ...o.sql].map(f => fs.readFileSync(f, "utf8")).join("\n"));
  const calls = siteCalls(), demo = demoHandlers();
  const r = compare({ fns, calls, demo, params: await siteParams(), shapes: await demoShapes() });
  print(`網站呼叫 ${calls.size} 支、示範模式 ${demo.size} 支、資料庫 ${fns.size} 支（其中 ${r.others} 支網站和示範模式都沒有直接用到）`);
  for (const [title, list] of [["問題", r.problems], ["提醒", r.notes], ["看不出來，要自己看", r.unknown]]) print(`\n【${title}】${list.length ? "\n" + list.map(s => "  " + s).join("\n") : "沒有"}`);
  return r.problems.length ? 1 : 0;
}

module.exports = { DEMO_MISSING, DEMO_AHEAD, DEMO_EXTRA, callsIn, siteCalls, handlersIn, demoHandlers, roomHandlers, shapeOf, merge, diff, openDemo, demoShapes, roomShapes, siteParams, parseSql, sqlShape, sqlCodes, compare, main };
if (require.main === module) main().then(code => { process.exitCode = code; }, e => { console.error(e.message); process.exitCode = 2; });
