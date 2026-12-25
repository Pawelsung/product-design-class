/* 全課程畫面檢查的「已知問題」比對（tools/helpers/ui-known.cjs）與清單檔 tools/ui-check-known.json，
   和「字型有沒有載到」的判斷（tools/helpers/ui-fonts.cjs）。
   只測純函式，不開瀏覽器，也不需要安裝套件。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { FIELDS, NEVER_KNOWN, keyOf, checkKnown, compare, suggest } = require("../tools/helpers/ui-known.cjs");
const { fontTrouble, splitByFont } = require("../tools/helpers/ui-fonts.cjs");
const { loadAll } = require("./helpers/courses.cjs");

const row = (over = {}) => ({ size: "1366x768", where: "screen", lesson: 8101, page: "kl1-1", type: "小字", msg: ".row>.btn.sm「放大」 17.2pt", states: ["作答中"], ...over });
const entry = (over = {}) => { const r = row(over); return { where: r.where, size: r.size, lesson: r.lesson, page: r.page, type: r.type, key: over.key ?? keyOf(r), ...(r.type === "小字" ? { min: over.min ?? 16 } : {}), note: "測試用" }; };

test("說明裡只有數字或引號裡的字不同，算同一題；換了元素就是另一題", () => {
  assert.equal(keyOf(row({ msg: ".a>.b 左右超出 12px「小明 3 票」" })), keyOf(row({ msg: ".a>.b 左右超出 7.5px「小華 10 票」" })));
  assert.notEqual(keyOf(row({ msg: ".a>.b 左右超出 12px「x」" })), keyOf(row({ msg: ".a>.c 左右超出 12px「x」" })));
  const { fresh, known } = compare([row({ msg: ".row>.btn.sm「縮小」 16pt" })], [entry()]);
  assert.deepEqual([fresh.length, known.length], [0, 1]);
});

test("清單沒有的是新出現；尺寸、畫面、課號、頁、類型只要一項不同就不算已知", () => {
  const list = [entry()];
  for (const over of [{ size: "1024x768" }, { where: "console" }, { lesson: 8102 }, { page: "kl1-2" }, { type: "重疊" }]) {
    const { fresh, known, fixed } = compare([row(), row(over)], list);
    assert.deepEqual(fresh, [row(over)], JSON.stringify(over));
    assert.deepEqual([known.length, fixed.length], [1, 0]);
  }
});

test("清單上的小字變得比記下來的更小，算新出現；一樣大或變大還是已知", () => {
  const list = [entry({ msg: "p>.btn.sm 9.9pt", min: 9.9 })], at = pt => compare([row({ msg: `p>.btn.sm ${pt}pt` })], list);
  for (const pt of ["9.9", "12"]) assert.deepEqual([at(pt).fresh.length, at(pt).known.length, at(pt).smaller.length], [0, 1, 0], pt);
  for (const pt of ["9.8", "1.4"]) assert.deepEqual([at(pt).fresh.length, at(pt).known.length, at(pt).smaller.length, at(pt).fixed.length], [1, 0, 1, 0], pt);
  // 建議的清單不會順手把變小的收成已知
  assert.deepEqual(suggest([row({ msg: "p>.btn.sm 1.4pt" })], list), list);
  // 同一頁同一種有好幾個大小時，新加的那一筆記最小的
  assert.deepEqual(suggest([row({ msg: ".a 12pt" }), row({ msg: ".a 9pt" })], []).map(k => [k.key, k.min]), [[".a #pt", 9]]);
  // 其他類型的數字是超出多少，每次不同，照樣不比
  const wide = { type: "重疊", msg: ".a 超出 .b 12px" };
  assert.equal(compare([row({ ...wide, msg: ".a 超出 .b 30px" })], [entry(wide)]).known.length, 1);
});

test("清單有、這次沒出現的是已修好；只跑部分課、頁、尺寸時，沒檢查到的不算", () => {
  const a = entry(), b = entry({ lesson: 8102, page: "kl2-1" }), tab = entry({ where: "console", size: "390x844", page: "分頁:data" });
  assert.deepEqual(compare([], [a, b, tab]).fixed, [a, b, tab], "全部都跑了");
  const runs = [{ where: "screen", size: "1366x768", lesson: 8101 }, { where: "console", size: "390x844", lesson: 8101 }];
  assert.deepEqual(compare([], [a, b, tab], { runs }).fixed, [a, tab], "沒跑 8102");
  assert.deepEqual(compare([], [a, b, tab], { runs, only: "kl9" }).fixed, [tab], "只跑某幾頁時，控制台的分頁還是每次都看");
  assert.deepEqual(compare([], [a, b, tab], { runs: [{ where: "screen", size: "1024x768", lesson: 8101 }] }).fixed, [], "沒跑這個尺寸");
});

test("那一堂跑到一半就停：算新出現的問題，而且不會說清單上的已經修好", () => {
  const stop = row({ page: "", type: "跑不完", msg: "Timeout 120000ms exceeded" });
  const { fresh, fixed } = compare([stop], [entry(), entry({ size: "1024x768" })]);
  assert.deepEqual(fresh, [stop]);
  assert.deepEqual(fixed.map(k => k.size), ["1024x768"]);
});

test("清單寫錯會被拒絕：程式錯誤這幾類、少欄位、重複、key 還留著數字", () => {
  assert.deepEqual(NEVER_KNOWN, ["程式錯誤", "跑不完", "缺樣式", "錯誤"]);
  for (const type of NEVER_KNOWN) assert.throws(() => compare([], [entry({ type })]), new RegExp("「" + type + "」"));
  assert.throws(() => checkKnown([{ ...entry(), min: undefined }]), /要寫 min/);
  assert.throws(() => checkKnown([{ ...entry({ type: "重疊" }), min: 3 }]), /不能寫 min/);
  for (const f of FIELDS) { const k = entry(); delete k[f]; assert.throws(() => checkKnown([k]), new RegExp("少了 " + f)); }
  assert.throws(() => checkKnown([entry(), entry()]), /重複/);
  assert.throws(() => checkKnown([entry({ key: ".btn.sm 17pt" })]), /永遠對不到/);
  assert.throws(() => checkKnown({}), /陣列/);
});

test("建議的新清單：新的加上、修好的拿掉、原本的備註和這次沒跑到的留著，壞掉的四類不放", () => {
  const stay = entry(), gone = entry({ page: "kl1-2" }), skipped = entry({ lesson: 8102, page: "kl2-1" });
  const rows = [row(), row({ page: "kl1-3" }), row({ page: "kl1-3", msg: ".row>.btn.sm「別的字」 15pt" }), row({ page: "", type: "程式錯誤", msg: "x is not defined" })];
  const out = suggest(rows, [stay, gone, skipped], { runs: [{ where: "screen", size: "1366x768", lesson: 8101 }] });
  assert.deepEqual(out.map(k => k.page), ["kl1-1", "kl2-1", "kl1-3"]);
  assert.equal(out[0], stay);
  assert.doesNotThrow(() => checkKnown(out), "印出來的可以直接用");
});

test("字型有沒有載到：樣式檔或字型檔抓不到都看得出來；只是還沒用到、本站的樣式檔不算", () => {
  const link = (href, sheet = { cssRules: [1] }) => ({ href, sheet, getAttribute: () => href }), face = (family, status) => ({ family, status });
  const ask = (links, fonts) => { globalThis.document = { querySelectorAll: () => links, fonts }; try { return fontTrouble(); } finally { delete globalThis.document; } };
  const css = "https://fonts.test/a.css", zev = '"ZevHeiTC-N Web"';
  assert.deepEqual(ask([link(css), link("css/style.css", null)], [face(zev, "loaded"), face(zev, "unloaded")]), []);
  // 抓不到時 Chrome 還是會給 sheet：連不上的不准讀，伺服器回錯誤的是空的
  const noRead = { get cssRules() { throw new Error("SecurityError"); } };
  for (const sheet of [null, noRead, { cssRules: [] }]) assert.deepEqual(ask([link(css, sheet)], []), ["fonts.test 的樣式檔"]);
  assert.deepEqual(ask([link(css)], [face(zev, "error"), face(zev, "error"), face("Noto Sans TC", "loaded")]), ["ZevHeiTC-N Web"]);
});

test("字型沒載到的那一堂：版面問題另外放，不算新出現；程式錯誤照算，別堂不受影響", () => {
  const a = row({ type: "重疊", msg: ".a 超出 .b 33px" }), broken = row({ page: "", type: "程式錯誤", msg: "x is not defined" }), other = row({ lesson: 8102, type: "重疊" }), wide = row({ size: "1920x1080", type: "重疊" });
  const { sure, unsure } = splitByFont([a, broken, other, wide], [{ where: "screen", size: "1366x768", lesson: 8101, missing: ["ZevHeiTC-N Web"] }]);
  assert.deepEqual(unsure, [a]);
  assert.deepEqual(sure, [broken, other, wide]);
  assert.deepEqual(splitByFont([a], []), { sure: [a], unsure: [] });
});

test("tools/ui-check-known.json：格式正確，課號、頁、畫面和尺寸都真的存在", () => {
  const list = checkKnown(JSON.parse(fs.readFileSync(path.join(__dirname, "../tools/ui-check-known.json"), "utf8")));
  const { LESSONS } = loadAll();
  // 尺寸寫在 ui-check-run.cjs；那支一載入就會開瀏覽器，所以讀文字
  const src = fs.readFileSync(path.join(__dirname, "../tools/ui-check-run.cjs"), "utf8");
  const sizes = [...src.match(/const SIZES = (.*);/)[1].matchAll(/\["(\w+)", (\d+), (\d+)\]/g)].map(m => `${m[1]} ${m[2]}x${m[3]}`);
  assert.ok(sizes.length >= 5, "讀得到檢查的尺寸");
  for (const k of list) {
    const at = JSON.stringify(k);
    assert.deepEqual(Object.keys(k).filter(f => f !== "min"), FIELDS, at);
    assert.ok(sizes.includes(k.where + " " + k.size), "沒有這個尺寸：" + at);
    assert.ok(LESSONS[k.lesson], "沒有這一節：" + at);
    if (k.where === "console" && /^分頁:(groups|login|data)$/.test(k.page)) continue;
    assert.ok(LESSONS[k.lesson].pages.some(p => p.id === k.page), "這一節沒有這一頁：" + at);
  }
});
