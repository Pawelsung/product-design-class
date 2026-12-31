/* 投影上一題比畫面還高時的排法（js/tools/research.js 的 fitScreen），和畫面檢查工具有沒有量到輪播的每一批
   （tools/ui-check.js 的 measure）。簡易 DOM 沒有版面，這裡給一套假的尺寸：每一題在各種排法下有多高、圖有多寬，
   看程式挑了哪一種。真的放不放得下由 tools/ui-check-run.cjs 用 Chrome 量。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { classroom, openTeacher } = require("./helpers/env.cjs");

const BOX = 300;
const layoutOf = bar => bar.parentElement.classList.contains("two") ? "two" : bar.classList.contains("side") ? "side" : bar.classList.contains("wide") ? "wide" : "normal";
const svgOf = bar => bar.querySelector(".rsl-fig svg");

const has = (el, c) => !!el.classList && el.classList.contains(c);

/* 元素的類別是所有分頁共用的，假尺寸照分頁（document）分開記，才不會漏到別的測試。
   sizes：每一題 { normal, wide, side, two }（高度）＋ fig: { normal, wide, side }（圖寬，不寫是 200）；
   圖每縮小 1px，上下排的高度就少 1px。沒寫的排法當成 999（放不下）。 */
const LAYOUT = new WeakMap();
const barsOf = el => el.ownerDocument.querySelectorAll(".rs-bars > .rs-bar");
const sizeOf = bar => LAYOUT.get(bar.ownerDocument)[[...barsOf(bar)].indexOf(bar)];
const figWidth = bar => parseFloat(svgOf(bar).style.width) || ((sizeOf(bar).fig || {})[layoutOf(bar)] ?? 200);
const height = bar => {
  const s = sizeOf(bar), svg = svgOf(bar);
  return (s[layoutOf(bar)] ?? 999) - (svg && svg.style.width ? ((s.fig || {}).wide ?? 200) - parseFloat(svg.style.width) : 0);
};
function fakeLayout(Element) {
  const rect = (top, w, h) => ({ x: 0, y: top, left: 0, top, width: w, height: h, right: w, bottom: top + h }), real = Element.prototype.getBoundingClientRect;
  const prop = (name, value) => { const old = Object.getOwnPropertyDescriptor(Element.prototype, name); Object.defineProperty(Element.prototype, name, { ...old, get() { return LAYOUT.has(this.ownerDocument) ? value(this) : old.get.call(this); } }); };
  prop("offsetHeight", el => has(el, "rs-bar") ? height(el) : 0);
  prop("clientHeight", el => has(el, "rs-bars") ? BOX : 0);
  prop("scrollHeight", el => { if (!has(el, "rs-bars")) return 0; const h = [...barsOf(el)].map(height); return has(el, "two") ? Math.max(...h) : h.reduce((a, b) => a + b, 0); });
  Element.prototype.getBoundingClientRect = function () {
    if (!LAYOUT.has(this.ownerDocument)) return real.call(this);
    if (has(this, "rs-bars")) return rect(0, 900, BOX);
    if (has(this, "rs-bar")) { let top = 0; for (const b of barsOf(this)) { if (b === this) break; if (!b.hidden) top += height(b); } return rect(top, 900, height(this)); }
    const bar = this.tagName.toLowerCase() === "svg" && this.closest(".rs-bar");
    return bar ? rect(0, figWidth(bar), 100) : real.call(this);
  };
}
let faked = false;
async function screen(lesson, page, sizes) {
  const room = classroom({ lesson, page, pageState: { published: true, ended: true }, seats: 6 });
  const env = await openTeacher({ room, mode: "screen" });
  const bars = () => env.$$(".rs-bars > .rs-bar");
  assert.equal(bars().length, sizes.length, "題數和假尺寸對不上");
  if (!faked) { faked = true; fakeLayout(env.$(".rs-bars").constructor); }
  LAYOUT.set(env.document, sizes);
  env.window.getComputedStyle = () => ({ fontSize: "20px", fontFamily: "", getPropertyValue: () => "" });
  const fit = () => env.run("toolOf(curP()).screenMount(curP(), {}, {})");
  fit();
  return { env, bars, fit, how: () => bars().map(layoutOf), figs: () => bars().map(b => svgOf(b) ? svgOf(b).style.width || "" : "") };
}
const small = { normal: 100, wide: 90, side: 80, two: 100 };

test("每一題都放得下：排法和圖都不動", async () => {
  const s = await screen(8103, "kl3-check", [small, { normal: 260, wide: 250, side: 100 }, small]);
  assert.deepEqual(s.how(), ["normal", "normal", "normal"]);
  assert.deepEqual(s.figs(), ["", "", ""]);
});

test("剛好和框一樣高也算放得下，不換排法", async () => {
  const s = await screen(8103, "kl3-check", [small, { normal: BOX, wide: BOX + 5, side: 100 }, small]);
  assert.deepEqual(s.how(), ["normal", "normal", "normal"]);
});

test("有圖有程式的一題比框高：只有那一題改成圖和程式並排，圖不另外縮", async () => {
  const s = await screen(8103, "kl3-check", [small, { normal: 311, wide: 400, side: 100, fig: { normal: 200, side: 176 } }, small]);
  assert.deepEqual(s.how(), ["normal", "side", "normal"]);
  assert.deepEqual(s.figs(), ["", "", ""]);
  s.fit();                                             // 視窗改大小、字型載好會再排一次
  assert.deepEqual(s.how(), ["normal", "side", "normal"], "再排一次結果一樣");
});

test("並排後圖會小於七成：改成上下排，把圖縮到剛好放得下", async () => {
  const s = await screen(8103, "kl3-check", [small, { normal: 340, wide: 325, side: 100, fig: { normal: 200, wide: 200, side: 130 } }, small]);
  assert.deepEqual(s.how(), ["normal", "wide", "normal"]);
  assert.deepEqual(s.figs(), ["", "170px", ""], "325 要少 24 才放得下：200 的 85%");
});

test("圖縮到六成還是放不下：圖恢復原本大小，排法照原本的", async () => {
  const s = await screen(8103, "kl3-check", [small, { normal: 640, wide: 600, side: 500 }, { normal: 600, wide: 640, side: 500 }]);
  assert.deepEqual(s.how(), ["normal", "wide", "normal"]);
  assert.deepEqual(s.figs(), ["", "", ""]);
});

test("兩題並列時有一題比框高：不並列（公布後的說明才看得到）；都放得下就照樣並列", async () => {
  const cut = await screen(8102, "kl2-check", [{ normal: 200, wide: 210, two: 260 }, { normal: 210, wide: 220, two: 359 }]);
  assert.deepEqual(cut.how(), ["normal", "normal"]);
  const ok = await screen(8102, "kl2-check", [{ normal: 200, wide: 210, two: 260 }, { normal: 210, wide: 220, two: 290 }]);
  assert.deepEqual(ok.how(), ["two", "two"]);
});

test("畫面檢查：輪播的每一批都量，第 2 批被切也抓得到；量完停在原來那一批", async () => {
  const s = await screen(8103, "kl3-check", [{ normal: 200, wide: 210 }, { normal: 640, wide: 650 }, { normal: 200, wide: 210 }]);
  const { env } = s, Element = env.$(".rs-bars").constructor;
  Element.prototype.getClientRects = function () { return this.closest("[hidden]") ? [] : [this.getBoundingClientRect()]; };
  env.window.innerWidth = 1366; env.window.innerHeight = 768;
  env.window.getComputedStyle = () => ({ fontSize: "40px", visibility: "visible", opacity: "1", color: "rgb(0, 0, 0)", position: "static", display: "block", overflow: "visible", overflowX: "visible", overflowY: "visible",
    textOverflow: "clip", backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", borderTopWidth: "0px", borderBottomWidth: "0px", getPropertyValue: () => "" });
  env.document.createTreeWalker = () => ({ nextNode: () => null });
  env.window.NodeFilter = { SHOW_TEXT: 4 };
  env.run(fs.readFileSync(path.join(__dirname, "../tools/ui-check.js"), "utf8"));
  const shown = () => s.bars().map(b => !b.hidden);
  assert.equal(env.$(".rs-bars").dataset.pages, "3");
  assert.deepEqual(shown(), [true, false, false]);
  const cut = env.run('UICheck.measure("screen")').filter(i => i.type === "切字");
  assert.equal(cut.length, 1);
  assert.match(cut[0].msg, /比分頁框大 340px「2\./);
  assert.deepEqual(shown(), [true, false, false]);
});
