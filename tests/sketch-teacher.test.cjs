/* 作品牆接進老師控制台與投影的那一層（js/sketch-wall.js 的 SKWALL.live）：
   課堂資料怎麼變成牆、公布與撤下怎麼寫回課堂狀態、臨時畫板開關不動到原本那一頁。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
globalThis.SKRULES = require("../js/sketch-rules.js");
globalThis.SKDEMO = require("../js/sketch-demo.js");
const { live, tool } = require("../js/sketch-wall.js");

const row = (owner, v, ms, text = "") => ({ owner, sent: { text, sk: v ? { v, w: 1600, h: 1200 } : null }, sent_ms: ms });
const page = { id: "sk-1", title: "畫電路", prompt: "畫出來" };
const snap = (x, rows, extra) => live.snapshot(Object.assign({ page, x, rows, seats: [1, 2, 3, 4, 5], absent: [] }, extra));

test("作答資料變成牆：只算已送出的，只交文字的也算一份", () => {
  const s = snap({ open: true }, [row("p3", 2, 300), row("p1", 1, 100), row("p2", 0, 200, "我用寫的"), { owner: "p4", sent: null }, row("g1", 1, 50)]);
  assert.deepEqual(s.works.map(w => w.id), ["p1v1", "p2v0", "p3v2"]);
  assert.equal(s.works[1].noimg, true);
  assert.equal(s.open, true);
  assert.deepEqual([s.published, s.wall, s.zoom], [[], false, null]);
  assert.equal(SKDEMO.rules.missing(s).length, 2);
});

test("小組題：一組一份，稱呼是第幾組", () => {
  const s = live.snapshot({ page: { id: "r1", scope: "g" }, x: { open: true }, rows: [row("g2", 1, 10), row("p3", 1, 5)], seats: [1, 2, 3] });
  assert.deepEqual(s.works.map(w => w.owner), ["g2"]);
  assert.equal(s.unit, "g");
  assert.equal(SKDEMO.rules.label(s.works[0], null, false), "第 2 組");
});

test("挑幾張公布：固定當下的版本，之後重交投影不變；撤下就清掉", () => {
  const x = { open: true };
  assert.throws(() => live.publish(x, []));
  live.publish(x, [{ owner: "p1", v: 1 }, { owner: "p3", v: 2 }]);
  assert.equal(x.published, true);
  let s = snap(x, [row("p1", 3, 900), row("p3", 2, 300)]);
  assert.deepEqual(s.published, ["p1v1", "p3v2"]);
  assert.equal(s.publishedWorks[0].ver, 1, "p1 重交到第 3 版，投影還是公布時的第 1 版");
  live.unpublish(x);
  assert.equal(x.published, false);
  assert.deepEqual(snap(x, [row("p1", 3, 900)]).published, []);
  assert.equal(live.sk({ sk: { shown: [1, 2, 3, 4, 5, 6].map(n => ({ owner: "p" + n, v: 1 })) } }).shown.length, 4, "最多 4 張");
});

test("還沒公布時，投影那一包裡沒有任何公布的作品", () => {
  const x = { open: true, sk: { mode: "wall", shown: [{ owner: "p1", v: 1 }], zoom: "p1" } };
  const s = snap(x, [row("p1", 1, 100)]);
  assert.deepEqual([s.published, s.publishedWorks, s.wall, s.zoom], [[], [], false, null]);
  assert.deepEqual(SKDEMO.rules.screenWorks(s), []);
});

test("全班作品牆：位置和匿名代號固定，重交不換位置，後交補在後面", () => {
  const x = { open: true };
  let rows = [row("p3", 1, 100), row("p1", 1, 200)];
  live.publishWall(x, live.order(live.works(rows, "p"), []));
  assert.deepEqual(x.sk.order, ["p3", "p1"]);
  rows = [row("p3", 2, 900), row("p1", 1, 200), row("p5", 1, 500)];   // 3 號重交、5 號後交
  let s = snap(x, rows);
  assert.equal(s.wall, true);
  const rank = o => s.works.find(w => w.owner === o).rank;
  assert.deepEqual([rank("p3"), rank("p1"), rank("p5")], [0, 1, 2]);
  assert.deepEqual(live.unlisted(s.works, x.sk.order), ["p5"]);
  live.addOrder(x, ["p5", "p3"]);
  assert.deepEqual(x.sk.order, ["p3", "p1", "p5"], "補進去只會加在後面，不重複");
  live.setAnon(x, true);
  s = snap(x, rows);
  assert.equal(SKDEMO.rules.wallLabel(s.works.find(w => w.owner === "p3"), null, true), "作品 A");
  assert.equal(SKDEMO.rules.wallLabel(s.works.find(w => w.owner === "p5"), null, true), "作品 C");
  live.zoom(x, "p5");
  assert.equal(snap(x, rows).zoom, "p5v1");
  live.setMode(x, "pick");
  assert.deepEqual([x.published, x.sk.zoom, x.sk.order.length], [false, null, 3], "換投放方式會先撤下，順序留著");
});

test("臨時畫板：開關都不動原本那一頁；連開兩次各有編號、互不覆寫", () => {
  const s = { page: "1-2", pages: { "1-2": { open: true, openedAt: 5, published: false } }, timer: { end: 99 } };
  const before = JSON.stringify(s.pages["1-2"]);
  const a = live.adhocOpen(s, { title: " 畫電路 ", prompt: "畫出來", now: 1000 });
  assert.match(a, /^sk-\d+$/);
  assert.deepEqual([s.sketch, s.page, s.pages[a].open, s.pages[a].title, s.pages[a].from], [a, "1-2", true, "畫電路", "1-2"]);
  assert.deepEqual(live.adhocPage(s), { id: a, type: "sketch", adhoc: true, time: "", title: "畫電路", prompt: "畫出來", from: "1-2" });
  live.publishWall(s.pages[a], ["p1"]);
  const first = JSON.stringify(Object.assign({}, s.pages[a], { open: false, ended: true }));
  assert.equal(live.adhocClose(s), a);
  assert.equal(s.sketch, null);
  assert.equal(live.adhocPage(s), null);
  assert.equal(JSON.stringify(s.pages["1-2"]), before);
  assert.deepEqual(s.timer, { end: 99 });
  const b = live.adhocOpen(s, { now: 1000 });   // 同一毫秒再開：編號也不會撞
  assert.notEqual(b, a);
  assert.equal(s.pages[b].title, "手寫畫板");
  assert.equal(JSON.stringify(s.pages[a]), first, "第一次的紀錄原封不動");
  const c = live.adhocOpen(s, { now: 2000 });    // 上一個還開著就再開：上一個先收件
  assert.deepEqual([s.pages[b].open, s.pages[b].ended, s.sketch], [false, true, c]);
  assert.deepEqual(live.adhocList(s).map(o => o.id), [c, b, a]);
  assert.equal(live.adhocShow(s, a), true);
  assert.deepEqual([s.sketch, s.pages[a].open, s.pages[c].open], [a, false, false], "再拿出來看不會重新收件");
  assert.equal(live.adhocShow(s, "1-2"), false);
  assert.equal(JSON.stringify(s.pages["1-2"]), before);
});

test("控制台接上畫板：載入順序對、入口在底部固定列、四個分頁沒動", () => {
  const html = fs.readFileSync(path.join(__dirname, "../teacher.html"), "utf8"), js = fs.readFileSync(path.join(__dirname, "../js/teacher.js"), "utf8");
  const at = f => html.indexOf(f);
  for (const f of ["css/sketch-wall.css", "js/sketch-api.js", "js/sketch-rules.js", "js/sketch-wall.js", "js/tools/sketch.js"]) assert.ok(at(f) > 0, f);
  // 預覽用的假資料（js/sketch-demo.js）只在本機示範模式才寫出來，正式網站不下載
  assert.doesNotMatch(html, /^<script src="js\/sketch-demo\.js/m);
  assert.match(html, /document\.write\('<script src="js\/sketch-demo\.js/);
  assert.ok(at("js/sketch-rules.js") < at("js/sketch-wall.js") && at("js/sketch-wall.js") < at("js/tools/sketch.js") && at("js/tools.js") < at("js/tools/sketch.js") && at("js/tools/sketch.js") < at("js/teacher.js"));
  assert.match(js, /\[\["class", "上課"\], \["group", "分組"\], \["login", "登入"\], \["data", "資料"\]\]|上課[\s\S]{0,80}分組[\s\S]{0,80}登入[\s\S]{0,80}資料/);
  const status = js.slice(js.indexOf('<div class="nb-status">'), js.indexOf('<div class="nb-go">'));
  assert.match(status, /data-act="sheet" data-v="sketch"/, "「畫板」入口在底部固定列的狀態那一行");
  assert.equal(tool.publish, false);
  assert.equal(typeof tool.dock, "function");
  assert.match(tool.screen({ id: "sk-1" }), /data-skw-kind="screen"/);
});
