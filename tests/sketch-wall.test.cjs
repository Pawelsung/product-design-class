/* 手寫作品牆（M1 預覽）：未交名單、重交、截止、公布張數、匿名、投影看得到什麼、圖片不重抓。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const SKDEMO = require("../js/sketch-demo.js");
const R = SKDEMO.rules;
const ROOT = path.join(__dirname, "..");

const img = n => ({ thumb: { size: n }, mid: { size: n * 5 }, full: { size: n * 20 } });
function setup(extra) {
  const made = [];
  let t = 1000;
  const store = SKDEMO.createStore(Object.assign({ makeUrl: b => { made.push(b); return "blob:fake/" + made.length; }, now: () => (t += 1000), random: () => 0 }, extra));
  const give = (seat, text) => store.submit(seat, { text: text || "", w: 2048, h: 1536, images: img(1000 + seat) });
  return { store, made, give };
}

test("示範名單：30 個虛構座號，名字不重複，有 1～2 位缺席", () => {
  const { seats } = setup().store.state();
  assert.equal(seats.length, 30);
  assert.deepEqual(seats.map(s => s.seat), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(new Set(seats.map(s => s.name)).size, 30);
  const off = seats.filter(s => s.absent).length;
  assert.ok(off >= 1 && off <= 2);
});

test("未交名單不含缺席的人，交了就從名單消失；應交人數不算缺席", () => {
  const { store, give } = setup();
  const before = store.state(), off = before.seats.filter(s => s.absent).map(s => s.seat);
  assert.equal(R.missing(before).length, 30 - off.length);
  assert.ok(R.missing(before).every(s => !off.includes(s.seat)));
  assert.equal(R.expected(before), 30 - off.length);
  give(3);
  const after = store.state();
  assert.ok(!R.missing(after).some(s => s.seat === 3));
  assert.equal(R.missing(after).length, 30 - off.length - 1);
  assert.deepEqual(R.absent(after).map(s => s.seat), off);
});

test("重交後作品牆只留最新版，歷次版本查得到兩版", () => {
  const { store, give } = setup();
  const a = give(5, "第一次"), other = give(9), b = give(5, "改過了");
  assert.equal(a.ver, 1); assert.equal(b.ver, 2); assert.notEqual(a.id, b.id);
  const { works } = store.state();
  assert.equal(works.length, 2);
  assert.deepEqual(works.filter(w => w.seat === 5).map(w => [w.id, w.ver, w.text]), [[b.id, 2, "改過了"]]);
  assert.deepEqual(works.map(w => w.id), [other.id, b.id], "照最後交件的順序排");
  assert.deepEqual(store.history(5).map(w => w.ver), [1, 2]);
  assert.deepEqual(works[1].bytes, { thumb: 1005, mid: 5025, full: 20100 });
  assert.deepEqual(store.history(12), []);
});

test("結束收件後送出會丟出白話訊息，不會默默收下；重新開放就能交", () => {
  const { store, give } = setup();
  let calls = 0; store.subscribe(() => calls++);
  store.setOpen(false);
  assert.throws(() => give(4), e => /結束收件/.test(e.message) && !/[A-Za-z_]{4,}/.test(e.message));
  assert.equal(store.state().works.length, 0);
  assert.deepEqual(store.state().late, [4], "老師看得到截止後誰還想交");
  assert.ok(calls >= 2);
  store.setOpen(true);
  assert.deepEqual(store.state().late, []);
  assert.equal(give(4).ver, 1);
  assert.throws(() => give(99), /找不到這個座號/);
});

test("公布只能 1～4 張；公布和收件互不影響；可以撤下", () => {
  const { store, give } = setup();
  const ids = [1, 2, 3, 4, 5].map(s => give(s).id);
  assert.equal(R.canPublish([]), false);
  assert.equal(R.canPublish(ids.slice(0, 1)), true);
  assert.equal(R.canPublish(ids.slice(0, 4)), true);
  assert.equal(R.canPublish(ids), false);
  assert.equal(R.canPublish([ids[0], ids[0]]), true, "重複的算同一張");
  assert.equal(R.canCompare(ids.slice(0, 1)), false);
  assert.equal(R.canCompare(ids.slice(0, 2)), true);
  assert.equal(R.canCompare(ids), false);
  assert.throws(() => store.publish([]), /1～4 張/);
  assert.throws(() => store.publish(ids), /最多公布 4 張/);
  assert.throws(() => store.publish(["s30v9"]), /找不到/);
  assert.deepEqual(store.state().published, []);
  store.publish(ids.slice(0, 2));
  assert.deepEqual(store.state().published, ids.slice(0, 2));
  assert.equal(store.state().open, true, "公布不會順便結束收件");
  store.setOpen(false);
  assert.deepEqual(store.state().published, ids.slice(0, 2), "結束收件不會順便撤下");
  store.unpublish();
  assert.deepEqual(store.state().published, []);
});

test("投影：沒公布時一張都看不到；公布後只有指定的那幾張，而且是老師看過的那一版", () => {
  const { store, give } = setup();
  const a = give(1), b = give(2); give(3);
  assert.deepEqual(R.screenWorks(store.state()), []);
  store.publish([b.id, a.id]);
  assert.deepEqual(R.screenWorks(store.state()).map(w => w.id), [b.id, a.id]);
  const again = give(2, "公布後又重交");
  assert.deepEqual(R.screenWorks(store.state()).map(w => w.id), [b.id, a.id], "學生重交不會自己換掉投影上的圖");
  assert.ok(store.state().works.some(w => w.id === again.id));
  store.unpublish();
  assert.deepEqual(R.screenWorks(store.state()), []);
});

test("匿名標籤不含姓名和座號；不匿名才有", () => {
  const { store, give } = setup();
  const w = give(17), st = store.state(), info = R.seatInfo(st, 17);
  assert.equal(R.label(w, info, false), "17 號 " + info.name);
  for (const i of [undefined, 0, 1, 27]) {
    const s = R.label(w, info, true, i);
    assert.ok(!s.includes(info.name) && !/\d/.test(s) && !s.includes("號"), s);
  }
  assert.equal(R.label(w, info, true, 0), "作品 A");
  assert.equal(R.label(w, info, true, 3), "作品 D");
  assert.deepEqual([0, 25, 26, 27].map(R.letter), ["A", "Z", "AA", "AB"]);
});

test("同一張圖同一個尺寸第二次用快取，不重複計流量；不同尺寸、不同版本才另外算", async () => {
  const { store, made, give } = setup();
  const a = give(6);
  assert.deepEqual(store.state().net, { thumb: { n: 0, bytes: 0 }, mid: { n: 0, bytes: 0 }, full: { n: 0, bytes: 0 } }, "交件本身不算載圖");
  const u1 = store.url(a.id, "thumb"), u2 = store.url(a.id, "thumb");
  assert.equal(u1, u2); assert.equal(made.length, 1);
  assert.deepEqual(store.state().net.thumb, { n: 1, bytes: 1006 });
  store.url(a.id, "mid");
  assert.deepEqual(store.state().net.mid, { n: 1, bytes: 5030 });
  assert.equal(store.state().net.full.n, 0, "沒按清晰版就不載清晰版");
  const b = give(6);
  assert.notEqual(store.url(b.id, "thumb"), u1);
  assert.equal(store.state().net.thumb.n, 2);
  assert.equal(store.url("s01v1", "thumb"), "", "沒有的作品不給網址也不計數");
  assert.equal(store.url(a.id, "huge"), "");
  let pings = 0; store.subscribe(() => pings++);
  store.url(a.id, "full"); store.url(b.id, "full");
  await Promise.resolve(); await Promise.resolve();
  assert.equal(pings, 1, "一口氣載好幾張，只通知畫面一次");
  store.resetNet();
  assert.deepEqual(store.state().net.thumb, { n: 0, bytes: 0 });
  store.url(a.id, "thumb");
  assert.equal(store.state().net.thumb.n, 0, "載過的圖重新計算後也不會再抓一次");
});

test("全班作品牆：公布前投影是空的；公布後是全部最新版，之後才交的自動補上，重交換成新版但位置不動", () => {
  const { store, give } = setup();
  assert.equal(store.state().mode, "pick"); assert.equal(store.state().wall, false); assert.equal(store.state().zoom, null);
  assert.throws(() => store.publishWall(), /還沒有人交/);
  const a = give(4), b = give(9);
  store.setMode("wall");
  assert.deepEqual(R.screenWorks(store.state()), [], "選了作品牆但還沒按公布，投影什麼都沒有");
  store.publishWall();
  assert.equal(store.state().wall, true); assert.equal(store.state().open, true, "公布不會順便結束收件");
  assert.deepEqual(R.screenWorks(store.state()).map(w => w.id), [a.id, b.id]);
  const c = give(2);
  assert.deepEqual(R.screenWorks(store.state()).map(w => w.id), [a.id, b.id, c.id], "公布後才交的自動補在後面");
  const a2 = give(4, "重交");
  assert.deepEqual(R.screenWorks(store.state()).map(w => w.id), [a2.id, b.id, c.id], "重交換成最新版，位置不變");
  assert.deepEqual(store.state().published, [], "作品牆不會動到「挑幾張」的名單");
  store.unpublish();
  assert.equal(store.state().wall, false);
  assert.deepEqual(R.screenWorks(store.state()), []);
  assert.equal(store.state().mode, "wall", "撤下後還留在作品牆這個方式，可以再公布");
});

test("作品牆的匿名代號先到先編：別人補交、自己重交都不會讓代號跳動，也不含姓名座號", () => {
  const { store, give } = setup();
  give(17); give(3); store.publishWall(); store.setAnon(true);
  const tags = () => Object.fromEntries(R.screenWorks(store.state()).map(w => [w.seat, R.wallLabel(w, R.seatInfo(store.state(), w.seat), true)]));
  assert.deepEqual(tags(), { 17: "作品 A", 3: "作品 B" });
  give(8); give(17, "重交"); give(3, "重交");
  assert.deepEqual(tags(), { 17: "作品 A", 3: "作品 B", 8: "作品 C" });
  const st = store.state();
  for (const w of R.screenWorks(st)) { const t = R.wallLabel(w, R.seatInfo(st, w.seat), true); assert.ok(!/\d|號/.test(t) && !t.includes(R.seatInfo(st, w.seat).name), t); }
  assert.equal(R.wallLabel(st.works[0], R.seatInfo(st, st.works[0].seat), false), st.works[0].seat + " 號 " + R.seatInfo(st, st.works[0].seat).name);
});

test("投影放大：作品牆公布中才能放大；重交後放大的是新版；撤下、結束收件、換方式都會清掉", () => {
  const { store, give } = setup();
  const a = give(5), b = give(6);
  assert.throws(() => store.zoom(a.id), /先公布全班作品牆/);
  store.publish([a.id]);
  assert.throws(() => store.zoom(a.id), /先公布全班作品牆/, "「挑幾張」沒有放大這件事");
  store.unpublish(); store.publishWall();
  assert.throws(() => store.zoom("s30v9"), /找不到/);
  let n = 0; store.subscribe(() => n++);
  store.zoom(a.id); store.zoom(a.id);
  assert.equal(n, 1, "同一張再點一次不重複通知");
  assert.equal(store.state().zoom, a.id);
  assert.equal(R.screenZoom(store.state()).id, a.id);
  const a2 = give(5, "重交");
  assert.equal(store.state().zoom, a2.id, "放大中的人重交，投影換成新版");
  assert.equal(R.screenZoom(store.state()).ver, 2);
  store.zoom(b.id); assert.equal(store.state().zoom, b.id);
  store.zoom(null); assert.equal(store.state().zoom, null); assert.equal(R.screenZoom(store.state()), null);
  assert.equal(store.state().wall, true, "回到整面牆不是撤下");

  store.zoom(b.id); store.setOpen(false);
  assert.equal(store.state().zoom, null, "結束收件：回到整面牆"); assert.equal(store.state().wall, true);
  store.setOpen(true); store.zoom(b.id); store.unpublish();
  assert.equal(store.state().zoom, null); assert.equal(R.screenZoom(store.state()), null);
  store.publishWall(); store.zoom(b.id); store.setMode("pick");
  const st = store.state();
  assert.deepEqual([st.mode, st.wall, st.zoom, R.screenWorks(st).length], ["pick", false, null, 0], "換方式時投影一律先撤下");
  assert.equal(R.screenZoom({ wall: false, zoom: b.id, works: st.works }), null);
});

test("兩種投放方式互不干擾：「挑幾張」照舊固定那一版；換方式不會讓投影卡在中間", () => {
  const { store, give } = setup();
  const a = give(1), b = give(2);
  store.publish([a.id]); give(1, "重交");
  assert.deepEqual(R.screenWorks(store.state()).map(w => w.id), [a.id], "挑幾張：還是公布當下那一版");
  store.setMode("pick");
  assert.deepEqual(store.state().published, [a.id], "按同一個方式不會撤下");
  store.setMode("wall");
  assert.deepEqual([store.state().published.length, store.state().wall], [0, false]);
  store.publishWall(); store.zoom(b.id);
  store.publish([b.id]);
  const st = store.state();
  assert.deepEqual([st.mode, st.wall, st.zoom], ["pick", false, null], "改公布挑的那幾張，牆就收掉");
  assert.deepEqual(R.screenWorks(st).map(w => w.id), [b.id]);
  store.reset();
  assert.deepEqual([store.state().mode, store.state().wall, store.state().zoom], ["pick", false, null]);
  assert.equal(give(9).rank, 0, "清空後代號重新編");
});

test("訂閱：有變動才通知，取消後不再通知；state() 給的是副本", () => {
  const { store, give } = setup();
  let n = 0; const off = store.subscribe(() => n++);
  give(1); store.setAnon(true); store.setAnon(true);
  assert.equal(n, 2);
  off(); give(2);
  assert.equal(n, 2);
  const st = store.state(); st.works.length = 0; st.seats[0].absent = true; st.published.push("x");
  assert.equal(store.state().works.length, 2);
  assert.equal(store.state().seats[0].absent, false);
  assert.deepEqual(store.state().published, []);
});

test("模擬交件：一張一張交、只找還沒交且沒缺席的人；中途結束收件就停", async () => {
  const { store, give } = setup();
  give(1);
  const seen = []; store.subscribe(() => seen.push(store.state().works.length));
  assert.equal(await store.simulate(3, 0), 3);
  let st = store.state();
  assert.equal(st.works.length, 4); assert.equal(st.simulating, false);
  assert.ok(st.works.every(w => w.ver === 1 && !st.seats.find(s => s.seat === w.seat).absent));
  for (const k of [2, 3, 4]) assert.ok(seen.includes(k), "第 " + k + " 張要單獨出現過");
  assert.equal(await store.simulate(null, 0), R.expected(st) - 4);
  assert.deepEqual(R.missing(store.state()), []);

  const two = setup(), p = two.store.simulate(10, 5);
  two.store.subscribe(() => { if (two.store.state().works.length === 2) two.store.setOpen(false); });
  assert.equal(await p, 2);
  assert.equal(two.store.state().works.length, 2);
  await assert.rejects(two.store.simulate(1, 0), /重新開放收件/);
});

test("尺寸：長邊縮到指定大小、維持比例、小圖不放大", () => {
  assert.deepEqual(SKDEMO.fit(2048, 1536, 320), { w: 320, h: 240 });
  assert.deepEqual(SKDEMO.fit(1536, 2048, 800), { w: 600, h: 800 });
  assert.deepEqual(SKDEMO.fit(200, 100, 320), { w: 200, h: 100 });
  assert.deepEqual(SKDEMO.SIZES, { thumb: 320, mid: 800, full: 2048 });
});

test("樣式與畫面：不指定字體、class 用 skw- 開頭、只有縮圖會出現在作品牆", () => {
  const css = fs.readFileSync(path.join(ROOT, "css/sketch-wall.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /font-family|--font\s*:|(^|[;{\s])font\s*:/, "字體一律繼承（AGENTS.md）");
  assert.doesNotMatch(css, /outline\s*:\s*(none|0)/, "不可以拿掉鍵盤焦點框");
  const own = Array.from(css.matchAll(/\.(skw|sk)[\w-]*/g)).map(m => m[0]);
  assert.ok(own.length > 40 && own.every(c => c.startsWith(".skw-") || c === ".skw"));
  const js = fs.readFileSync(path.join(ROOT, "js/sketch-wall.js"), "utf8");
  assert.deepEqual(Array.from(js.matchAll(/w\.id \+ "\|(\w+)"/g)).map(m => m[1]), ["thumb"], "作品牆的格子只掛縮圖");
  assert.doesNotMatch(js, /<(div|span|li)[^>]*data-op=/, "能按的東西都要是 button");
  assert.match(js, /img\.src = store\.url\(w\.id, "thumb"\)/, "投影的整面牆也只用縮圖");
  assert.match(js, /store\.url\(z\.id, "full"\)/, "投影放大那一張才載清晰版");
});
