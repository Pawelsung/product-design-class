/* 按鈕的動作名稱（data-act）對得到處理的程式：
     - 同一個 switch 裡兩個一樣的 case，後面那個永遠不會執行（「重新開放作答」曾因此失效）；動作表裡同名的鍵也一樣
     - 畫面上的按鈕都有人處理，包含名稱是組出來的（data-act="${…}"，例如底部主按鈕）
     - 反過來，沒有任何按鈕會用到的動作列在 NO_BUTTON
   動作寫成 click 監聽裡的 switch 或動作表（T_ACTIONS、S_ENTRY、S_PAGE、S_ANSWER）都查得到，搬到一半、兩種並存也可以。
   拆檔之後（js/teacher-*.js、js/student-*.js）不必改這裡：要讀哪些檔是從網頁的 <script> 找的。
   畫面上實際出現過的名稱在 tests/fixtures/html-hash.json 的 acts，由 tests/html-snapshot.test.cjs 走過每一頁時記下來。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, pageScripts, read } = require("./helpers/env.cjs");

const SIDES = {
  teacher: { html: "teacher.html", tables: ["T_ACTIONS"], least: 80 },
  student: { html: "index.html", tables: ["S_ENTRY", "S_PAGE", "S_ANSWER"], least: 40 }
};
/* 不經過主檔、由別的檔自己監聽的名稱：[檔案, 監聽時認的寫法] */
const ELSEWHERE = {
  toolsay: ["js/tools.js", `closest('[data-act="toolsay"]')`],   // 🔊
  skw: ["js/sketch-wall.js", `[data-act="skw"]`]                 // 作品牆
};
/* 有處理、但走過每一頁都看不到按鈕的動作 */
const NO_BUTTON = {
  teacher: ["create", "newform", "regroup"],   // 舊版的開課、重新分組，現在由 js/class-manager.js 的 data-cm 處理
  student: ["wsqo", "wsqou"]                   // 學習單的排序題，目前的教材沒有這種題目
};

// 主檔和從它拆出來的檔：teacher.js、teacher-class.js…
const partsOf = (side, scripts) => scripts.filter(f => new RegExp(`^js/${side}(-[\\w-]+)?\\.js$`).test(f));
const repeated = list => [...new Set(list.filter((name, i) => list.indexOf(name) !== i))];
const usedIn = src => [...new Set([...src.matchAll(/data-act="(\w+)"/g)].map(m => m[1]))];
/* click 監聽裡認得的名稱。cases：switch (a) 的 case；ifs：a === "…" 自己先處理掉的 */
function listenerNames(src) {
  const from = src.indexOf('document.addEventListener("click"');
  assert.ok(from >= 0, "找不到 click 監聽");
  const end = src.indexOf("\ndocument.addEventListener(", from + 10), body = src.slice(from, end < 0 ? undefined : end), at = body.indexOf("switch (a)");
  return {
    cases: at < 0 ? [] : [...body.slice(at).matchAll(/\bcase "(\w+)"/g)].map(m => m[1]),
    ifs: [...body.matchAll(/\ba === "(\w+)"/g)].map(m => m[1])
  };
}
/* 動作表原始碼裡最外層的鍵（縮排兩格的那幾行）。只拿來找重複的：物件建好之後，同名的只剩最後一個，看不出來 */
function tableKeys(src, table) {
  const m = new RegExp(`^const ${table} = \\{\\n([\\s\\S]*?)^\\};`, "m").exec(src);
  return m ? [...m[1].matchAll(/^ {2}(?:async )?"?(\w+)"?\s*[(:,]/gm)].map(x => x[1]) : [];
}

/* 一邊（老師頁或學生頁）的原始碼和所有處理得到的名稱；真的把網頁載起來，動作表直接問，不用猜寫法 */
const cache = {};
function load(side) {
  if (cache[side]) return cache[side];
  const { html, tables } = SIDES[side], env = createEnv({ page: html, before(e) { e.rpc.fallback({ ok: false, error: "NETWORK" }); } });
  const files = partsOf(side, pageScripts(html)), texts = files.map(read), src = texts.join("\n");
  const main = read(`js/${side}.js`), names = listenerNames(main);
  const table = Object.fromEntries(tables.map(t => [t, [...env.run(`typeof ${t} === "undefined" ? [] : Object.keys(${t})`)]]));
  return cache[side] = { files, src, table, ...names, handled: new Set([...names.cases, ...names.ifs, ...Object.values(table).flat()]) };
}

for (const [side, { html, tables, least }] of Object.entries(SIDES)) {
  test(`${side}.js：按鈕的動作名稱不重複，畫面上的按鈕都有人處理`, () => {
    const { files, src, table, cases, handled } = load(side);
    assert.ok(files.includes(`js/${side}.js`), html + " 沒有載入主檔");
    assert.ok(handled.size >= least, `只認出 ${handled.size} 個動作，寫法改了就更新這個測試`);
    assert.deepEqual(repeated(cases), [], "switch 裡重複的 case");
    for (const t of tables) assert.deepEqual(repeated(tableKeys(src, t)), [], t + " 裡重複的鍵，前面那個不會執行");
    // 搬到一半時，表裡有了就要從 switch 拿掉；同一個名稱也不能在兩張表都有
    assert.deepEqual(repeated([...new Set(cases), ...Object.values(table).flat()]), [], "同一個動作寫在兩個地方");
    const used = usedIn(src);
    assert.ok(used.length >= least / 2, `只找到 ${used.length} 種按鈕，可能漏讀了拆出來的檔`);
    assert.deepEqual(used.filter(name => !handled.has(name) && !ELSEWHERE[name]), []);
  });

  test(`${side}：走過每一頁時出現過的按鈕（含名稱是組出來的）都有人處理；沒有按鈕的動作只有已知的那幾個`, () => {
    const { handled } = load(side), seen = JSON.parse(read("tests/fixtures/html-hash.json")).acts[side];
    assert.ok(seen.length >= least, "tests/fixtures/html-hash.json 的 acts 不齊，重新產生的方法在 tests/html-snapshot.test.cjs 開頭");
    assert.deepEqual(seen.filter(name => !handled.has(name) && !ELSEWHERE[name]), []);
    assert.deepEqual([...handled].filter(name => !seen.includes(name)).sort(), NO_BUTTON[side], "多出來的是沒有按鈕會用到的動作");
  });
}

test("別的檔自己處理的名稱（ELSEWHERE），那個檔裡真的有監聽", () => {
  for (const [name, [file, text]] of Object.entries(ELSEWHERE)) assert.ok(read(file).includes(text), `${name}：${file} 裡找不到 ${text}`);
});

test("檢查自己要抓得到：switch 和動作表的名稱都讀得出來，重複的、拆出來的檔也認得", () => {
  const listener = body => `document.addEventListener("click", async e => {\n${body}\n});\ndocument.addEventListener("input", e => { switch (b) { case "pin": } });`;
  assert.deepEqual(listenerNames(listener('  if (a === "join") return;\n  switch (a) { case "open": case "end": break; case "open": break; }')), { cases: ["open", "end", "open"], ifs: ["join"] });
  assert.deepEqual(listenerNames(listener("  if (hasAct(T_ACTIONS, a)) await T_ACTIONS[a](x);")), { cases: [], ifs: [] });
  const table = `const T_ACTIONS = {\n  tab({ t }) { T.tab = t; },\n  async end(x) {\n    if (PS(x)) return;\n    await T_ACTIONS.confirmend(x);\n  },\n  resetpage: x => reset(x),\n  async tab() {}\n};\nconst other = {\n  end: 1\n};`;
  assert.deepEqual(tableKeys(table, "T_ACTIONS"), ["tab", "end", "resetpage", "tab"]);
  assert.deepEqual(repeated(tableKeys(table, "T_ACTIONS")), ["tab"]);
  assert.deepEqual(tableKeys(table, "S_ENTRY"), []);
  const scripts = ["js/teacher-class.js", "js/teacher.js", "js/student.js", "js/tools.js", "js/teacherly.js"];
  assert.deepEqual(partsOf("teacher", scripts), ["js/teacher-class.js", "js/teacher.js"]);
  assert.deepEqual(usedIn('<button data-act="go"> <button data-act="${x}"> <a data-act="go">'), ["go"]);
});
