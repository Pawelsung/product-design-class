// 小測：投影不截字；控制台看得到答案和每個人的作答。出場券和 Karel 實作在控制台也看得到每個人的內容。
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm"), fs = require("fs");
const root = require("path").join(__dirname, "../");
const ctx = vm.createContext({ URLSearchParams, URL, location: { search: "", href: "https://pawelsung.github.io/product-design-class/teacher.html" }, localStorage: { getItem: () => null }, document: { getElementById: () => null, querySelector: () => null, addEventListener: () => {}, body: { classList: { add: () => {} } } }, window: { addEventListener: () => {} }, setTimeout, clearTimeout, setInterval: () => {}, console });
for (const f of ["content", "catalog", "courses/g8-karel", "courses/g8-karel-l1", "common", "tools", "makeup", "class-manager", "qr-desk", ...require("./helpers/env.cjs").partNames("teacher")]) vm.runInContext(fs.readFileSync(root + "js/" + f + ".js", "utf8").replace(/\nboot\(\);/, ""), ctx);
for (const f of ["research", "karel"]) vm.runInContext(fs.readFileSync(root + "js/tools/" + f + ".js", "utf8"), ctx);
const { LESSONS, TOOLS } = vm.runInContext("({ LESSONS, TOOLS })", ctx);
const page = id => LESSONS[8101].pages.find(p => p.id === id);
const api = rows => ({ people: () => rows, seats: () => [1, 2, 3, 4], isOpen: () => true });

test("投影：題目、選項、程式都完整顯示，公布後才有答案和說明", () => {
  const p = page("kl1-guess"), rows = [{ owner: "p1", sent: { a: { 0: 0, 1: 2 } } }, { owner: "p2", sent: { a: { 0: 3, 1: 0 } } }];
  const before = TOOLS.rquiz.screen(p, {}, api(rows)), after = TOOLS.rquiz.screen(p, { published: true }, api(rows));
  for (const it of p.items) { assert.ok(before.includes(it.q), "題目不能截斷"); for (const o of it.options) assert.ok(before.includes(o), "選項不能截斷：" + o); }
  assert.ok(!before.includes(p.items[0].why) && !before.includes("✓"), "還沒公布不能露出答案");
  assert.ok(after.includes(p.items[0].why) && after.includes("✓ " + p.items[0].options[0]));
  const check = page("kl1-check");
  assert.ok(TOOLS.rquiz.screen(check, {}, api([])).includes("def turn_around():"), "題目下面的程式也要上投影");
});

test("控制台：小測看得到正確答案，還有每個選項是幾號選的", () => {
  const p = page("kl1-guess"), rows = [{ owner: "p3", sent: { a: { 0: 0, 1: 2 } } }, { owner: "p1", sent: { a: { 0: 0, 1: 0 } } }, { owner: "p2", sent: null, data: { a: { 0: 1 } } }];
  const h = TOOLS.rquiz.controls(p, {}, api(rows));
  assert.ok(h.includes("✓ " + p.items[0].options[0]) && h.includes("2 人：1、3 號"));
  assert.ok(h.includes(p.items[0].why) && h.includes("已送出 2 人"));
  assert.ok(vm.runInContext("extraOpen", ctx)(p), "進到小測就展開活動操作");
});

test("控制台：出場券看得到每個人寫了什麼，投影不顯示內容", () => {
  const p = page("kl1-exit"), rows = [{ owner: "p2", sent: { a: "for 那一行", b: "分出哪幾行屬於函式" } }];
  const h = TOOLS.rform.controls(p, {}, api(rows));
  assert.ok(h.includes("2 號") && h.includes("for 那一行") && h.includes("分出哪幾行屬於函式"));
  assert.ok(!TOOLS.rform.screen(p, {}, api(rows)).includes("for 那一行"));
  assert.ok(vm.runInContext("extraOpen", ctx)(p));
});

test("控制台：Karel 實作一眼看到誰全部通過、誰沒過、誰沒交", () => {
  const p = page("kl1-1"), rows = [{ owner: "p1", sent: { code: "def main():\n    move()", result: "1 / 1 通過" } }, { owner: "p3", sent: { code: "x", result: "0 / 1 通過　前方有牆！" } }, { owner: "p4", sent: { code: "y", result: "2 / 3 通過" } }];
  const h = TOOLS.karel.controls(p, {}, api(rows));
  assert.match(h, /全部通過 1 人<\/span> 1 號/);
  assert.match(h, /還沒通過 2 人<\/span> 3、4 號/);
  assert.match(h, /還沒交 1 人<\/span> 2 號/);
});
