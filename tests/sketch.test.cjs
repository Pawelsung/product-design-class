/* 共用畫板（js/sketch.js）的純邏輯：尺寸、草稿鍵、復原重做、照片點選與擺放。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const SK = require("../js/sketch.js");

test("縮圖尺寸：長邊縮到上限、維持比例、小圖不放大", () => {
  assert.deepEqual(SK.fit(4000, 3000, 2048), { w: 2048, h: 1536 });
  assert.deepEqual(SK.fit(3000, 4000, 320), { w: 240, h: 320 });
  assert.deepEqual(SK.fit(200, 100, 320), { w: 200, h: 100 });
  assert.deepEqual(SK.fit(0, 0, 320), { w: 0, h: 0 });
  assert.deepEqual(SK.SIZES, { thumb: 320, mid: 800, full: 2048 });
  const doc = SK.newDoc();
  assert.deepEqual([SK.outSize(doc, 320).w, SK.outSize(doc, 320).h], [320, 240]);
  assert.deepEqual([SK.outSize(doc, 2048).w, SK.outSize(doc, 2048).h], [2048, 1536]);
});

test("草稿鍵：課堂、身分、題目、欄位、活動任何一個不同就不同；缺身分不給鍵", () => {
  const base = { session: "c1", owner: "s7", page: "1-6", part: "why", activity: "a1" };
  const k = SK.draftKey(base);
  for (const f of Object.keys(base)) assert.notEqual(SK.draftKey(Object.assign({}, base, { [f]: base[f] + "x" })), k, f);
  assert.notEqual(SK.draftKey({ session: "c1", owner: "s7", page: "1-6" }), SK.draftKey({ session: "c1", owner: "s8", page: "1-6" }));
  // 分隔符號出現在內容裡也不會撞鍵
  assert.notEqual(SK.draftKey({ session: "a|b", owner: "s1", page: "p" }), SK.draftKey({ session: "a", owner: "b|s1", page: "p" }));
  assert.equal(SK.draftKey({ session: "c1", page: "1-6" }), null);
  assert.equal(SK.draftKey(null), null);
});

test("復原與重做：筆跡和照片都回得來，新動作會清掉重做", () => {
  const doc = SK.newDoc(), h = new SK.History();
  assert.equal(h.undo(doc), false);
  h.mark(doc); doc.strokes.push({ t: "pen", c: "#000", z: 4, p: [1, 1, 5, 5] });
  h.mark(doc); doc.imgs.push(SK.placeImage(doc, "k1", 800, 600));
  h.mark(doc); doc.imgs[0].x += 100;
  const x = doc.imgs[0].x;
  assert.ok(h.undo(doc)); assert.equal(doc.imgs[0].x, x - 100);
  assert.ok(h.undo(doc)); assert.equal(doc.imgs.length, 0); assert.equal(doc.strokes.length, 1);
  assert.ok(h.redo(doc)); assert.equal(doc.imgs.length, 1);
  h.mark(doc); doc.strokes.push({ t: "hl", c: "#ff0", z: 40, p: [0, 0, 9, 9] });
  assert.equal(h.redo(doc), false);
  assert.ok(h.undo(doc)); assert.ok(h.undo(doc)); assert.ok(h.undo(doc));
  assert.ok(SK.isEmpty(doc));
});

test("照片：放進紙裡不超過六成、小圖不放大；點選取最上面那張，轉過也點得到", () => {
  const doc = SK.newDoc();
  const big = SK.placeImage(doc, "a", 2048, 1536); doc.imgs.push(big);
  assert.ok(big.w * big.s <= doc.w * .6 + 1e-6 && big.h * big.s <= doc.h * .6 + 1e-6);
  const small = SK.placeImage(doc, "b", 200, 100); doc.imgs.push(small);
  assert.equal(small.s, 1);
  assert.equal(SK.hitImage(doc, small.x, small.y).key, "b");
  assert.equal(SK.hitImage(doc, big.x - big.w * big.s / 2 + 5, big.y).key, "a");
  assert.equal(SK.hitImage(doc, 2, 2), null);
  const tall = { id: "t", key: "t", w: 400, h: 100, x: 800, y: 600, s: 1, r: Math.PI / 2 };
  const d2 = SK.newDoc(); d2.imgs.push(tall);
  assert.ok(SK.hitImage(d2, 800, 600 + 180));   // 轉 90 度後，長邊變成上下
  assert.equal(SK.hitImage(d2, 800 + 180, 600), null);
  assert.ok(Math.abs(SK.snapAngle(Math.PI / 2 + .03) - Math.PI / 2) < 1e-9);
  assert.equal(SK.snapAngle(.5), .5);
  assert.ok(SK.clampScale(doc, big, 1e-6) * Math.max(big.w, big.h) >= 60 - 1e-6);
});

test("下筆：太密的點不存；複製出來的作品改了不影響原本的", () => {
  const p = [];
  assert.ok(SK.addPoint(p, 10, 10)); assert.equal(SK.addPoint(p, 10.5, 10.5), false); assert.ok(SK.addPoint(p, 14, 10));
  assert.deepEqual(p, [10, 10, 14, 10]);
  const doc = SK.newDoc(); doc.strokes.push({ t: "pen", c: "#000", z: 4, p });
  const c = SK.cloneDoc(doc); c.strokes[0].p.push(1, 1);
  assert.equal(doc.strokes[0].p.length, 4);
});

test("畫板的樣式不指定字體，也不放進離線公用快取清單以外的地方載入正式頁", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "sketch.css"), "utf8");
  assert.doesNotMatch(css, /font-family|--font\s*:/);
  for (const f of ["index.html", "teacher.html"]) assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /sketch/, `${f} 還不該載入畫板（要先給老師看預覽）`);
});
