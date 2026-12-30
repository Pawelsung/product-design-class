/* 「哪一頁載入哪些檔」寫在好幾個地方，這裡確認它們彼此一致：
     index.html、teacher.html、try.html、try-student.html、sketch-preview.html、qr.html（<script>、<link>）
     js/course-loader.js 的 SKETCH（學生登入後才載的畫板）、js/course-index.js 的 COURSE_BUNDLES（進課堂才載的教材與工具）
     tools/build-course-index.cjs 開頭的目錄檔清單、sw.js 的快取規則、eslint.config.js 的載入情境、測試共用環境的讀法
   不寫死清單，都是從檔案讀出來互相比，所以新增一支程式時，只要每個地方都加了就會過。
   已經在別處檢查的不重複：試上頁和正式頁的清單（try-pages）、教材索引與下載清單（course-loader、course-content）、
   畫板登入後才載的行為（loading）、每支腳本至少有一頁載入（lint-config）、版本號一致（version-check）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createEnv, pageScripts, read } = require("./helpers/env.cjs");
const fixture = require("./course-fixture.cjs");

const ROOT = path.join(__dirname, "..");
const exists = file => fs.existsSync(path.join(ROOT, file));
const PAGES = fs.readdirSync(ROOT).filter(f => f.endsWith(".html")).sort();   // 專案根目錄的每一張網頁
const STUDENT = ["index.html", "try-student.html"], TEACHER = ["teacher.html", "try.html"], CLASS_PAGES = [...STUDENT, ...TEACHER];
const HOMEWORK = "hw.html";   // Karel 作業頁：回家用自己的連結開，不進課堂，只借用一部分共用檔
const VERSIONED = [...CLASS_PAGES, HOMEWORK];   // 帶版本號、有離線快取、有本機示範模式的網頁
const PRIVATE = "js/demo-private.js";   // 只在老師電腦，不進版本庫

/* 網頁裡提到的每一支程式與樣式，照出現的順序（註解不算；document.write 寫出來的也算，demo: true） */
const refs = page => refsIn(read(page));
function refsIn(source) {
  const html = source.replace(/<!--[\s\S]*?-->/g, ""), out = [];
  for (const m of html.matchAll(/<(script|link)\b([^>]*)>(<\\\/script>)?/g)) {
    if (m[1] === "link" && !/\brel="stylesheet"/.test(m[2])) continue;
    const url = (/\b(?:src|href)="([^"]+)"/.exec(m[2]) || [])[1];
    if (url) out.push({ url, file: url.replace(/[?#].*$/, ""), kind: m[1] === "script" ? "js" : "css", demo: !!m[3], own: !/^https?:/.test(url) });
  }
  return out;
}
const demoScripts = page => refs(page).filter(r => r.demo).map(r => r.file);
const ownStyles = page => refs(page).filter(r => r.own && r.kind === "css").map(r => r.file);
const common = (a, b) => a.filter(x => b.includes(x));

// 學生登入後真的跑一次畫板載入，記下載了哪些（不抄 course-loader.js 裡的清單）
let sketchLoad;
const loadSketch = () => sketchLoad ||= (async () => {
  const env = createEnv({ page: "student", before(e) { e.rpc.fallback({ ok: false, error: "NO_SESSION" }); } });
  const before = env.scripts.length, done = env.run("CourseLoader.ensureSketch()");
  await env.flush();
  assert.equal(await done, true, "畫板載不起來");
  return { scripts: env.scripts.slice(before), styles: [...env.styles] };
})();

/* ---------- 網頁本身 ---------- */

test("每一張網頁提到的本站程式與樣式都在，同一頁不重複載入", () => {
  assert.ok(CLASS_PAGES.every(p => PAGES.includes(p)) && PAGES.includes("sketch-preview.html"));
  for (const page of PAGES) {
    const files = refs(page).filter(r => r.own).map(r => r.file);
    assert.ok(files.length, page + " 讀不到載入清單");
    assert.deepEqual(files.filter(f => f !== PRIVATE && !exists(f)), [], page + " 載入了不存在的檔案");
    assert.deepEqual(files.filter((f, i) => files.indexOf(f) !== i), [], page + " 重複載入（最外層的 const 會重複宣告，整支停住）");
  }
});

test("課堂的四張網頁和作業頁：自己的程式與樣式每一支都帶版本號（漏一支，更新時新舊會混著用），第三方檔不帶", () => {
  for (const page of VERSIONED) for (const r of refs(page).filter(x => x.own))
    assert.equal(/\?v=\d{8}-\d+$/.test(r.url), !r.file.startsWith("js/vendor/"), `${page}：${r.url}`);
  // 其餘的網頁不在 tools/pages.sh 的清單裡，一支都不帶
  for (const page of PAGES.filter(p => !VERSIONED.includes(p))) for (const r of refs(page).filter(x => x.own)) assert.doesNotMatch(r.url, /\?v=/, `${page}：${r.url}`);
});

test("學生頁和老師頁共用的程式，載入的先後順序一樣；畫板預覽頁借用的也照同樣的順序", async () => {
  const student = pageScripts("index.html"), teacher = pageScripts("teacher.html");
  assert.ok(common(student, teacher).length > 10);
  assert.deepEqual(common(student, teacher), common(teacher, student));
  const preview = pageScripts("sketch-preview.html"), sketch = await loadSketch();
  assert.deepEqual(common(preview, teacher), common(teacher, preview), "sketch-preview.html 和 teacher.html");
  assert.deepEqual(common(ownStyles("sketch-preview.html"), ownStyles("teacher.html")), common(ownStyles("teacher.html"), ownStyles("sketch-preview.html")), "樣式");
  const late = [...student, ...sketch.scripts];
  assert.deepEqual(common(preview, late), common(late, preview), "sketch-preview.html 和學生頁（登入後）");
});

test("離線快取的註冊（sw-register.js）排在四張課堂網頁和作業頁的最後一支；預覽頁和 QR 頁不註冊", () => {
  for (const page of VERSIONED) assert.equal(pageScripts(page).at(-1), "js/sw-register.js", page);
  for (const page of PAGES.filter(p => !VERSIONED.includes(p))) assert.ok(!pageScripts(page).includes("js/sw-register.js"), page);
});

test("示範模式：老師頁只比學生頁多了畫板假資料；試上頁載的是同一批，多一支 try.js", () => {
  const student = demoScripts("index.html"), teacher = demoScripts("teacher.html");
  assert.ok(student.includes("js/demo.js") && student.includes(PRIVATE));
  assert.deepEqual(teacher.filter(f => !student.includes(f)), ["js/sketch-demo.js"]);
  assert.deepEqual(common(teacher, student), student);
  // try-pages.test.cjs 比的是 <script src>，看不到正式頁用 document.write 寫的這幾支：正式頁多加一支時在這裡擋
  for (const [real, tried] of [["index.html", "try-student.html"], ["teacher.html", "try.html"]]) {
    const extra = [...demoScripts(tried), ...pageScripts(tried).filter(f => !pageScripts(real).includes(f))];
    assert.deepEqual(extra.filter(f => f !== "js/try.js").sort(), [...demoScripts(real)].sort(), tried);
    // demo.js 要用到前面幾支（老師限定資料、畫板假資料），兩邊都排最後
    assert.equal(demoScripts(real).at(-1), "js/demo.js", real);
    assert.equal(extra.at(-1), "js/demo.js", tried);
  }
});

test("示範模式只在本機載入：四張課堂網頁和作業頁用 document.write 寫的那一行，條件都是同一個，正式網域進不去", () => {
  const conds = VERSIONED.map(page => {
    const lines = read(page).split("\n").filter(l => l.includes("document.write("));
    assert.equal(lines.length, 1, page + " 應該只有一行");
    const m = /if \(\/(.+)\/\.test\(location\.hostname\)\) document\.write\(/.exec(lines[0]);
    assert.ok(m, page + " 的條件讀不出來");
    return m[1];
  });
  assert.deepEqual([...new Set(conds)], [String.raw`^(localhost|127\.0\.0\.1|\[::1\])$`]);
});

test("網頁會連的字型網域，畫面檢查（tools/ui-check-run.cjs 的 FONTS）都有放行；漏了會用備用字型量，誤報一堆問題", () => {
  const m = /^const FONTS = \/(.+)\/;$/m.exec(read("tools/ui-check-run.cjs"));
  assert.ok(m, "讀不到 FONTS，寫法改了就更新這個測試");
  const allowed = new RegExp(m[1]), found = new Set();
  // <link> 全部都看：fonts.gstatic.com 只出現在 preconnect，真正的字型檔是樣式檔裡面再去抓的
  for (const page of PAGES) for (const [, url] of read(page).replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)="(https?:[^"]+)"/g)) {
    found.add(new URL(url).origin);
    assert.match(new URL(url).origin + "/", allowed, `${page}：${url}`);
  }
  assert.ok(found.size >= 3, [...found].join("、"));
});

test("比對的函式自己要抓得到：少一支、順序調換、註解掉的、document.write 寫的", () => {
  const page = (...files) => files.map(f => `<script src="${f}?v=20260101-1"></script>`).join("\n");
  const list = html => refsIn(html).map(r => r.file), a = list(page("a.js", "b.js", "c.js"));
  assert.deepEqual(a, ["a.js", "b.js", "c.js"]);
  const missing = list(page("a.js", "c.js")), swapped = list(page("b.js", "a.js", "c.js"));
  assert.notDeepEqual(missing, a);
  assert.deepEqual(common(a, missing), common(missing, a), "只是少一支，共用的順序還是一樣");
  assert.notDeepEqual(common(a, swapped), common(swapped, a), "順序調換要看得出來");
  assert.deepEqual(list(`<!-- ${page("a.js")} -->` + page("b.js")), ["b.js"]);
  const [demo, css, out] = refsIn(`<script>document.write('<script src="demo.js"><\\/script>')</script><link rel="preconnect" href="https://x.test"><link rel="stylesheet" href="a.css"><script src="https://x.test/y.js"></script>`);
  assert.deepEqual([demo.file, demo.demo, css.file, css.kind, out.own], ["demo.js", true, "a.css", "css", false]);
});

/* ---------- 手寫畫板 ---------- */

test("畫板：老師頁一開始就有工具和它要的程式，但不載學生端的畫布（js/sketch.js、css/sketch.css）；兩邊合起來是同一套", async () => {
  const sketch = await loadSketch();
  assert.deepEqual(sketch.styles, ["css/sketch.css"]);
  assert.equal(sketch.scripts.at(-1), "js/tools/sketch.js", "工具最後才載");
  for (const page of TEACHER) {
    const list = pageScripts(page);
    // 學生登入後載的每一支，老師頁除了畫布以外都有，而且先後一樣
    assert.deepEqual(sketch.scripts.filter(f => !list.includes(f)), ["js/sketch.js"], page);
    assert.deepEqual(common(list, sketch.scripts), common(sketch.scripts, list), page);
    assert.ok(!refs(page).some(r => r.file === "css/sketch.css"), page + " 用的是 css/sketch-wall.css");
    assert.ok(ownStyles(page).includes("css/sketch-wall.css"), page);
  }
  for (const page of STUDENT) assert.deepEqual(refs(page).filter(r => /sketch/.test(r.file)).map(r => r.file), [], page + " 登入後才載");
  // 預覽頁自己載畫布和樣式，用的是同一份檔案
  assert.ok(pageScripts("sketch-preview.html").includes("js/sketch.js"));
  assert.ok(ownStyles("sketch-preview.html").includes("css/sketch.css"));
});

/* ---------- 產生索引的工具 ---------- */

test("tools/build-course-index.cjs 開頭讀的目錄檔，和網頁一開始載入的同一批、同樣順序", () => {
  const src = read("tools/build-course-index.cjs"), m = /for \(const file of \[([^\]]*)\]\) run\(file\)/.exec(src);
  assert.ok(m, "讀不到目錄檔清單，寫法改了就更新這個測試");
  const base = [...m[1].matchAll(/"([^"]+)"/g)].map(x => "js/" + x[1]);
  for (const page of CLASS_PAGES) assert.deepEqual(pageScripts(page).filter(f => /^js\/(content\.js|catalog\.js|courses\/)/.test(f)), base, page);
});

/* ---------- sw.js ---------- */

test("sw.js 的快取規則認得每一頁真的會載的檔：都會存；帶版本號的當成固定內容，沒帶的會在背景更新", async () => {
  const base = "https://class.test/class/";
  const ctx = vm.createContext({ self: { addEventListener() {} }, location: new URL(base + "sw.js"), URL });
  vm.runInContext(read("sw.js"), ctx);
  const rule = name => vm.runInContext(name, ctx), isPage = rule("isPage"), isAsset = rule("isAsset"), isFixed = rule("isFixed");
  const sketch = await loadSketch();
  for (const page of PAGES) {
    assert.ok(isPage(new URL(page, base)) && !isAsset(new URL(page, base)), page);
    // 動態載入的（畫板、教材、工具）網址會沿用 course-loader.js 自己的 ?v=
    const late = pageScripts(page).includes("js/course-loader.js")
      ? [...sketch.scripts, ...sketch.styles, ...bundles().flat()].map(f => ({ url: f + "?v=20260101-1", own: true })) : [];
    for (const r of [...refs(page), ...late]) {
      const u = new URL(r.url, base);
      assert.ok(isAsset(u) && !isPage(u), `${page}：sw.js 不會存 ${r.url}，斷網時這一頁會少東西`);
      if (r.own) assert.equal(isFixed(u), u.searchParams.has("v"), `${page}：${r.url}`);
    }
  }
});

test("宙黑體每一頁用同一個固定版本（sw.js 存過就不再問，版本不同會各存一份）", () => {
  const used = new Map();
  for (const page of PAGES) for (const r of refs(page)) if (/zev-hei-tc/.test(r.url)) used.set(page, r.url);
  assert.deepEqual([...used.keys()], [...VERSIONED, "sketch-preview.html"].sort());
  assert.equal(new Set(used.values()).size, 1, [...used].map(x => x.join("：")).join("\n"));
  const version = /@(\d+\.\d+\.\d+)\//.exec([...used.values()][0]);
  assert.ok(version, "網址要寫明版本號，不能用 latest");
  assert.ok(read("sw.js").includes(version[1]), "sw.js 的說明寫的版本要一起改");
});

/* ---------- 測試環境與 lint 的讀法 ---------- */

// 真的執行 js/course-index.js 拿到的下載清單
function bundles() {
  const ctx = vm.createContext({});
  vm.runInContext(read("js/course-index.js"), ctx);
  return Object.values(JSON.parse(vm.runInContext("JSON.stringify(COURSE_BUNDLES)", ctx))).map(b => b.scripts.map(f => "js/" + f)).filter(list => list.length);
}

test("測試共用環境讀到的載入清單，和網頁裡寫的一樣（每一張網頁）；舊的 course-fixture.cjs 也一樣", () => {
  for (const page of PAGES) assert.deepEqual(pageScripts(page), refs(page).filter(r => r.kind === "js" && !r.demo).map(r => r.file), page);
  for (const page of CLASS_PAGES) {
    const ran = [];
    fixture.entry(code => { const m = /^document\.currentScript = \{src: "https:\/\/example\.invalid\/([^?"]+)/.exec(code); if (m) ran.push(m[1]); }, page);
    assert.deepEqual(ran, pageScripts(page).filter(f => !/vendor|sw-register|qr-desk/.test(f)), page);
  }
});

let pageGlobals = null;
try { ({ pageGlobals } = require("../eslint.config.js")); } catch (err) { if (err.code !== "MODULE_NOT_FOUND") throw err; /* 還沒 npm install，跳過（GitHub 上會跑） */ }

test("eslint.config.js 的載入情境：一開始載的、示範模式、每一包教材、登入後的畫板，都和網頁真的會載的一樣", { skip: pageGlobals ? false : "還沒 npm install，跳過" }, async () => {
  const sketch = (await loadSketch()).scripts, packs = bundles();
  const key = files => [...new Set(files)].sort().join(" ");
  for (const page of PAGES) {
    const start = pageScripts(page).filter(f => !f.startsWith("js/vendor/")), demo = demoScripts(page);
    const starts = demo.length ? [start, [...start, ...demo]] : [start], want = [];
    if (start.length) for (const list of starts) {
      const sets = [list];
      if (start.includes("js/course-loader.js")) {
        for (const pack of packs) sets.push([...list, ...pack]);
        if (STUDENT.includes(page)) for (const files of [...sets]) sets.push([...files, ...sketch]);
      }
      want.push(...sets);
    }
    assert.deepEqual(pageGlobals.contexts.filter(c => c.html === page).map(c => key(c.files)).sort(), want.map(key).sort(), page);
  }
  assert.ok(!pageGlobals.contexts.some(c => TEACHER.includes(c.html) && c.files.includes("js/sketch.js")), "老師頁沒有 js/sketch.js");
});

test("第三方檔（js/vendor/）：每一支都有地方用到，eslint.config.js 的 VENDOR_GLOBALS 剛好列出全部", () => {
  const onDisk = fs.readdirSync(path.join(ROOT, "js/vendor")).filter(f => f.endsWith(".js")).map(f => "js/vendor/" + f).sort();
  const listed = [...read("eslint.config.js").matchAll(/\{ file: "(js\/vendor\/[^"]+)", name: "\w+" \}/g)].map(m => m[1]).sort();
  assert.deepEqual(listed, onDisk);
  const own = fs.readdirSync(path.join(ROOT, "js")).filter(f => f.endsWith(".js")).map(f => "js/" + f);
  const text = [...PAGES, ...own].map(read).join("\n"), used = new Set(text.match(/js\/vendor\/[\w.-]+\.js/g));
  assert.deepEqual([...used].sort(), onDisk);
});
