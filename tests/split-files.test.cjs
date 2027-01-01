/* 從 js/teacher.js、js/student.js 拆出來的檔（js/teacher-*.js、js/student-*.js）要守的規則：
     - 載入當下只宣告函式和資料：不掛監聽、不排計時器、不碰畫面、不讀主檔的 T、S（主檔還沒載入，一讀整支就停住）
     - 網頁裡排在主檔前面；四張課堂網頁都要有
   要檢查哪些檔是從網頁的 <script> 找的，以後再拆一支也不用改這裡。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { pageScripts, pageParts, read } = require("./helpers/env.cjs");

const PAGES = { teacher: ["teacher.html", "try.html"], student: ["index.html", "try-student.html"] };
/* 在什麼都沒有的地方載入一支檔：碰到畫面、監聽、計時器、主檔的變數都會丟錯。回傳錯誤訊息，沒事回 null */
function loadAlone(src) {
  const trap = name => () => { throw new Error("載入時叫用了 " + name); };
  const wall = name => new Proxy({}, { get: (o, k) => typeof k === "symbol" ? undefined : trap(name + "." + k)(), set: (o, k) => trap(name + "." + String(k))() });
  const box = { document: wall("document"), window: wall("window"), localStorage: wall("localStorage") };
  for (const f of ["addEventListener", "setTimeout", "setInterval", "requestAnimationFrame", "fetch", "matchMedia"]) box[f] = trap(f);
  try { vm.runInContext(src, vm.createContext(box)); return null; } catch (e) { return e.message; }
}

for (const [side, pages] of Object.entries(PAGES)) {
  const main = `js/${side}.js`, parts = pageParts(side).filter(f => f !== main);
  test(`${side}：拆出來的檔載入當下只宣告`, () => {
    for (const f of parts) assert.equal(loadAlone(read(f)), null, f);
  });
  test(`${side}：拆出來的檔排在主檔正前面，每一張網頁都有、順序一樣`, () => {
    for (const page of pages) {
      const list = pageScripts(page), at = list.indexOf(main);
      assert.ok(at > 0, page + " 沒有載入 " + main);
      assert.deepEqual(list.filter(f => parts.includes(f)), parts, page);
      if (parts.length) assert.ok(list.indexOf(parts.at(-1)) < at, page + "：要在主檔前面");
    }
  });
}

test("檢查的方法自己要抓得到：監聽、計時器、讀主檔的變數、碰畫面；只宣告的不算", () => {
  assert.equal(loadAlone("const A = { x: 1 };\nfunction b() { return T.tab + document.title; }\nconst c = () => setTimeout(b, 1);"), null);
  for (const [bad, why] of [["document.addEventListener('click', () => {});", /document\.addEventListener/], ["setInterval(() => {}, 1000);", /setInterval/],
    ["if (T.mode === 'screen') {}", /T is not defined/], ["const app = document.getElementById('app');", /getElementById/], ["window.X = 1;", /window\.X/]]) assert.match(loadAlone(bad), why, bad);
});
