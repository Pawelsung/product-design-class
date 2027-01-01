/* Karel 作業（一整份、一題一題開放）：學生卡片、控制台統計、示範後端的開放規則。資料庫那邊另有自己的測試。 */
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function classroom(answer) {
  const calls = [], c = { console, URL, Date, setTimeout, clearTimeout, location: { href: "https://x.test/app/?c=1" }, CODE: "1", DEVICE: "d", window: { addEventListener() {} }, document: undefined,
    esc: s => String(s ?? "").replace(/[&<>"']/g, m => "&#" + m.charCodeAt(0) + ";"), rpc: async (fn, a) => { calls.push([fn, a]); return answer; }, navigator: {} };
  vm.createContext(c); vm.runInContext(read("js/tools.js") + "\n" + read("js/tools/karel.js") + "\nthis.K = TOOLS.karel; this.clear = clearToolLocal;", c);
  return Object.assign(c, { calls });
}
const items = [{ page: "kl5-1", gate: "open", until: Date.now() + 864e5, state: "fail" }, { page: "kl6-1", gate: "open", until: null, state: "pass" }, { page: "kl7-1", gate: "locked", until: null, state: "none" }];

test("平板上的作業卡：老師開放了才出現；任務碼要按了才顯示", async () => {
  let renders = 0; const api = { S: { seat: 3 }, render() { renders++; }, toast() {} };
  const no = classroom({ ok: false, error: "NOT_OPEN" }); assert.equal(no.K.homework(api), ""); await settle(); assert.equal(no.K.homework(api), ""); assert.equal(renders, 0);
  const yes = classroom({ ok: true, key: "SECRETKEY", code: "ABCD2345", seat: 3, items }); yes.K.homework(api); await settle(); assert.equal(renders, 1);
  const card = yes.K.homework(api); assert.match(card, /開放 2 題，還有 1 題沒通過，最近的截止時間是/); assert.doesNotMatch(card, /ABCD|SECRETKEY/);
  assert.equal(yes.calls.length, 1, "重畫不會一直問伺服器");
});

test("換人登入：等回應的時候座號變了，就不顯示前一位的作業", async () => {
  const api = { S: { seat: 3 }, render() {}, toast() {} }, c = classroom({ ok: true, key: "K", code: "ABCD2345", seat: 3, items });
  c.K.homework(api); api.S.seat = 4; await settle(); assert.doesNotMatch(c.K.homework(api), /作業一/);
});

test("控制台：每個座號只算在一類，沒交的也列得出來", () => {
  const c = { document: { addEventListener() {} } }; vm.createContext(c); vm.runInContext(read("js/work-desk.js") + "\nthis.W = WorkDesk;", c);
  c.W.S = { data: { roster: [4, 1, 2, 3, 10] } };
  const by = JSON.parse(JSON.stringify(c.W.groups({ seats: [{ seat: 1, state: "pass" }, { seat: 2, state: "fail" }, { seat: 10, state: "none" }] })));
  assert.deepEqual(by, { pass: [1], fail: [2], draft: [10], none: [3, 4] });
});

test("作業頁：四題的頁面代號對得上講義和 Lab 的題號，每一題都有挑戰題", () => {
  const c = {}; vm.createContext(c); vm.runInContext(read("karel/course.js") + "\nthis.lessons = lessons;", c);
  for (const page of ["kl5-1", "kl6-1", "kl7-1", "kl8-1"]) { const l = c.lessons[+page.slice(2, -2) - 1]; assert.ok(l.extra.length && l.steps.length && l.goal, page); }
  const html = read("hw.html"); assert.match(html, /name="referrer" content="no-referrer"/); assert.match(html, /name="robots" content="noindex"/);
  assert.doesNotMatch(read("js/hw.js"), /LS\.set\([^)]*key/i, "鑰匙不能存在裝置上，公用電腦的下一個人會看到");
});

test("作業的入口跟著 Karel 課：第 1–8 節的控制台都有，別的課、沒有固定班級的課堂沒有；班級清單不另外放", () => {
  const c = { document: { addEventListener() {} } }; vm.createContext(c); vm.runInContext(read("js/work-desk.js") + "\nthis.W = WorkDesk;", c);
  for (let n = 8101; n <= 8108; n++) assert.match(c.W.entry({ lesson: n, state: { classKey: "AB C" } }), /teacher\.html\?w=AB%20C"/);
  assert.equal(c.W.entry({ lesson: 8201, state: { classKey: "A" } }), ""); assert.equal(c.W.entry({ lesson: 8105, state: {} }), ""); assert.equal(c.W.entry(null), "");
  assert.match(require("./helpers/env.cjs").partsSource("teacher"), /WorkDesk\.entry\(T\.session\)/); assert.doesNotMatch(read("js/class-manager.js"), /WorkDesk/);
});
