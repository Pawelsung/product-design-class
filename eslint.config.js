/* ESLint 設定（只在檢查時用：npm run lint。網站本身不需要安裝任何東西）。

   只開「會抓到真錯誤」的規則，不開任何排版格式規則。

   這個專案是瀏覽器全域腳本，不是模組：每支 js 用 <script> 依序載入，彼此靠全域變數溝通
   （T、S、LESSONS、TOOLS、rpc、ERRLOG…）。所以 no-undef 需要知道「別支檔案宣告了哪些全域」。

   ── 跨檔全域怎麼維護 ──
   不用手動列清單。每次跑 lint 都會重新算一遍：
     1. scanGlobals() 收集每支檔案宣告的全域：最外層的 const／let／var／function／class 名稱，
        加上寫成 window.名稱 = …（或 self.／globalThis.／root.）的名稱。
        root 是手寫畫板那幾支檔案的寫法：(function (root) { … root.SK = SK; })(globalThis)
     2. loadContexts() 讀專案根目錄每個 .html 的 <script src="js/…">，知道每一頁載入哪些檔；
        有載 js/course-loader.js 的頁，再讀 js/course-index.js 的 COURSE_BUNDLES，
        知道每一包課程會動態載入哪些教材與工具檔；學生頁登入後才載的畫板程式
        （js/course-loader.js 的 SKETCH）也各算一種情境。
     3. 每支檔案看得到的全域＝所有「有載入它」的情境裡都宣告了的名稱（交集）：
        - 只有學生頁載的檔（js/student.js）看不到老師頁才有的 T、refresh…；反過來也一樣。
        - 兩頁都載的共用檔（common.js、tools.js、focus.js…）和工具檔、教材檔，
          只能直接用兩頁都有的全域（rpc、LESSONS、TOOLS…）。
        - 工具檔只看得到「每一包有它的課程」都會載入的其他工具／教材的全域。
        - 還沒掛到任何一頁的新檔案，只看得到學生頁和老師頁一開始都有的全域。
   新增一支 js、一個全域函式、一個頁面、一包課程，都不用改這個檔。
   要手動處理的情況：
     - 共用檔或工具檔要用「另一頁才有」的全域：程式裡一定要有防護（typeof X !== "undefined"、
       或只有那一頁會呼叫的函式），然後在 GUARDED 加一條並寫原因。
     - 第三方檔案提供的全域（qrcode、PDFLib、CodeMirror、loadPyodide）：加到 VENDOR_GLOBALS
       （寫上檔案路徑，哪一頁有載、或哪支腳本裡提到這個路徑，那一頁才看得到）。
     - 新增一個放網站腳本的資料夾：加到 SITE_FILES。
     - 新增第三方檔案：加到最下面的 ignores。
   限制：
     - 學生頁或老師頁（MAIN_PAGES）有載的檔只看這兩頁。sketch-preview.html 這種獨立預覽頁只借用
       一部分共用檔（例如只載 common.js、沒載 content.js），共用檔在那一頁缺的全域 lint 不報；
       只有預覽頁自己載的檔（js/sketch-preview.js）才用預覽頁的載入清單算。
     - 不看載入順序：同一頁後面才載入的檔宣告的全域，前面的檔也算看得到。
     - GUARDED 的例外是整支檔案有效，不是只限有防護的那幾行。
     - 測試檔（tests/）和主控台檢查腳本（tools/*-check.js）不分頁面，看得到主站全部的全域。
     - 頁面裡直接寫的 <script>…</script> 不檢查，它宣告的全域也不算。
     - js/demo-private.js 只在老師電腦（不進版本庫）；檔案不在時它宣告的全域就當作沒有。

   ── 規則出現 error 時 ──
   先判斷是設定漏了（漏宣告的全域）還是真的程式錯誤。真的錯誤而暫時不能改程式時，
   在最下面「已知問題」那一段把那條規則對那個檔降為 warn，並寫上原因。 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const espree = require("espree");
const globals = require("globals");

const ROOT = __dirname;

// 網站自己的腳本（會被 <script> 載入，或由 course-loader 動態載入）
const SITE_FILES = ["js/*.js", "js/tools/*.js", "js/courses/*.js"];
// Karel Lab 是獨立的頁面（karel/index.html、karel/notes.html），全域和主站分開算
const KAREL_FILES = ["karel/app.js", "karel/course.js", "karel/notes.js"];
// 開發用、貼進瀏覽器主控台跑的檢查腳本：看得到主站全部的全域
const CONSOLE_FILES = ["tools/screen-check.js", "tools/ui-check.js"];

// 第三方檔案（已排除、不檢查）提供給網站用的全域
const VENDOR_GLOBALS = [
  { file: "js/vendor/qrcode-1.4.4.min.js", name: "qrcode" },
  { file: "js/vendor/pdf-lib-1.17.1.min.js", name: "PDFLib" }
];
// 主要的兩頁：學生頁與老師頁。這兩頁有載的檔，看得到的全域只由這兩頁決定；
// 還沒掛到任何一頁的新檔案，只看得到這兩頁都有的全域
const MAIN_PAGES = ["index.html", "teacher.html"];
const KAREL_VENDOR_GLOBALS = ["CodeMirror"];

function listFiles(patterns) {
  const out = [];
  for (const pattern of patterns) {
    const dir = path.dirname(pattern), base = path.basename(pattern);
    if (!base.includes("*")) { if (fs.existsSync(path.join(ROOT, pattern))) out.push(pattern); continue; }
    const ext = base.replace("*", "");
    let names = [];
    try { names = fs.readdirSync(path.join(ROOT, dir)); } catch { /* 資料夾不存在就略過 */ }
    for (const name of names.sort()) if (name.endsWith(ext)) out.push(dir + "/" + name);
  }
  return out;
}

function patternNames(node, out) {
  if (!node) return;
  if (node.type === "Identifier") out.push(node.name);
  else if (node.type === "ObjectPattern") node.properties.forEach(p => patternNames(p.type === "RestElement" ? p.argument : p.value, out));
  else if (node.type === "ArrayPattern") node.elements.forEach(e => patternNames(e, out));
  else if (node.type === "AssignmentPattern") patternNames(node.left, out);
  else if (node.type === "RestElement") patternNames(node.argument, out);
}

// 找出 window.X = …、self.X = …、globalThis.X = …、root.X = …（任何深度）
function windowAssignments(node, out) {
  if (!node || typeof node.type !== "string") return;
  if (node.type === "AssignmentExpression" && node.left.type === "MemberExpression" && !node.left.computed &&
      node.left.object.type === "Identifier" && ["window", "self", "globalThis", "root"].includes(node.left.object.name) &&
      node.left.property.type === "Identifier") out.push(node.left.property.name);
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "loc" || key === "range") continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach(child => windowAssignments(child, out));
    else if (value && typeof value === "object") windowAssignments(value, out);
  }
}

function scanGlobals(patterns) {
  const names = new Set();
  for (const file of listFiles(patterns)) {
    let ast;
    try { ast = espree.parse(fs.readFileSync(path.join(ROOT, file), "utf8"), { ecmaVersion: "latest", sourceType: "script" }); }
    catch { continue; }   // 語法錯的檔案 ESLint 自己會報，這裡不用擋
    const found = [];
    for (const node of ast.body) {
      if (node.type === "VariableDeclaration") node.declarations.forEach(d => patternNames(d.id, found));
      else if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") found.push(node.id.name);
    }
    windowAssignments(ast, found);
    found.forEach(name => names.add(name));
  }
  return names;
}

const asGlobals = names => Object.fromEntries([...names].map(name => [name, "writable"]));
const readText = file => { try { return fs.readFileSync(path.join(ROOT, file), "utf8"); } catch { return ""; } };

// ── 哪一頁載入哪些檔 ──
// 專案根目錄的每個 .html：<script src="js/…"> 就是那一頁一開始載入的檔案（always）；作業頁（hw.html）另外載 karel/course.js。
// 用 document.write 寫出來的那幾支（結尾是 <\/script>，示範模式，只在本機預覽載入）算「不一定有」（maybe）。
function pageScripts(html) {
  const always = [], maybe = [];
  for (const m of readText(html).matchAll(/<script\b[^>]*?\bsrc="((?:js|karel)\/[^"?]+\.js)(?:\?[^"]*)?"[^>]*>(<\\\/script>)?/g))
    if (!m[1].startsWith("js/vendor/")) (m[2] ? maybe : always).push(m[1]);
  return { always, maybe };
}
// js/course-index.js 的 COURSE_BUNDLES：course-loader 依課程動態載入的每一包（教材加它用到的工具）
function courseBundles() {
  const out = [];
  for (const m of readText("js/course-index.js").matchAll(/"scripts":\[([^\]]*)\]/g)) {
    const scripts = [...m[1].matchAll(/"([^"]+\.js)"/g)].map(x => "js/" + x[1]);
    if (scripts.length) out.push(scripts);
  }
  return out;
}
// 第三方檔案給的全域：頁面直接載入，或那一頁的某支腳本裡寫了它的路徑（qr-desk.js 要用時才載 pdf-lib）
function vendorGlobals(html, scripts) {
  const text = readText(html) + scripts.map(readText).join("\n");
  return VENDOR_GLOBALS.filter(v => text.includes(v.file)).map(v => v.name);
}

// js/course-loader.js 的 SKETCH：學生頁登入後才載入的畫板程式（老師頁一開始就載了工具，不走這裡）
function sketchBundle() {
  // scripts 是畫板本體，tool 是最後才載的工具（清單最後一支）
  const m = /const SKETCH = \{[^}]*scripts: \[([^\]]*)\][^}]*tool: "([^"]+\.js)"/.exec(readText("js/course-loader.js"));
  return m ? [...[...m[1].matchAll(/"([^"]+\.js)"/g)].map(x => x[1]), m[2]].map(f => "js/" + f) : [];
}

/* 載入情境：一頁「一開始載入的檔」算一個情境（plain）；有示範模式的頁，加上示範模式那幾支再算一個；
   有載 course-loader.js 的頁，上面每一個再配上每一包課程各算一個；
   一開始沒有載畫板工具的頁（學生頁），以上每一個再各多一個「畫板程式也載好了」的情境。
   每支檔案看得到的全域＝所有「有載入它」的情境裡，都宣告了的名稱（交集）。 */
function loadContexts() {
  const bundles = courseBundles(), sketch = sketchBundle(), contexts = [];
  for (const html of fs.readdirSync(ROOT).filter(name => name.endsWith(".html")).sort()) {
    const { always, maybe } = pageScripts(html);
    if (!always.length) continue;
    const starts = maybe.length ? [always, [...always, ...maybe]] : [always];
    for (const start of starts) {
      const sets = [start];
      if (always.includes("js/course-loader.js")) {
        for (const bundle of bundles) sets.push([...start, ...bundle]);
        // 老師頁一開始就載了畫板工具（清單最後一支），不會再走 ensureSketch；它沒有、也不需要 js/sketch.js
        if (sketch.length && !always.includes(sketch[sketch.length - 1])) for (const files of [...sets]) sets.push([...files, ...sketch]);
      }
      for (const files of sets) contexts.push({ html, plain: files === always, files: new Set(files), vendor: vendorGlobals(html, files) });
    }
  }
  return contexts;
}

const declaredBy = new Map();   // 檔名 → 它宣告的全域
const declared = file => { if (!declaredBy.has(file)) declaredBy.set(file, scanGlobals([file])); return declaredBy.get(file); };
const contextGlobals = context => new Set([...[...context.files].flatMap(file => [...declared(file)]), ...context.vendor]);
const intersect = sets => sets.slice(1).reduce((acc, set) => new Set([...acc].filter(name => set.has(name))), new Set(sets[0]));

const CONTEXTS = loadContexts();
const CONTEXT_GLOBALS = CONTEXTS.map(contextGlobals);
// 還沒有任何一頁載入的檔（新寫的、還沒掛上去的）：只看得到學生頁和老師頁一開始都有的全域
const SHARED_GLOBALS = intersect(CONTEXT_GLOBALS.filter((_, i) => CONTEXTS[i].plain && MAIN_PAGES.includes(CONTEXTS[i].html)));
// 學生頁或老師頁有載的檔，只看這兩頁；其他頁（sketch-preview.html 那種只借用一部分共用檔的獨立預覽）
// 只決定「只有它自己載」的檔看得到什麼。不然 common.js 會因為預覽頁沒載 content.js 而幾乎什麼都不能用。
function visibleGlobals(file) {
  const using = CONTEXTS.map((c, i) => ({ c, i })).filter(({ c }) => c.files.has(file));
  const main = using.filter(({ c }) => MAIN_PAGES.includes(c.html));
  const sets = (main.length ? main : using).map(({ i }) => CONTEXT_GLOBALS[i]);
  return sets.length ? intersect(sets) : SHARED_GLOBALS;
}

/* ── 例外：這支檔案在某些頁看不到、但有防護才用的全域 ──
   no-undef 只放過 typeof X 那一個字，防護之後的 X.… 照樣報，所以逐條列在這裡。
   每一條都要寫清楚「為什麼不會在沒有它的那一頁執行到」。寫之前先確認真的有防護；
   沒有防護就是真的錯，要改程式，或列到最下面的「已知問題」。
   清單要短（測試限制 40 條以內）；用不到的條目測試會抓出來。 */
const TEACHER_ONLY_HALF = "只在 FocusTeacher 那一半用；FocusTeacher 只有老師頁的 js/teacher.js 和 js/teacher-*.js 會呼叫（學生頁用的是 FocusStudent）";
const SKETCH_STUDENT_ONLY = "只有學生端的函式會用到（student、studentMount、studentClick，以及只有 js/student.js 會呼叫的 clearToolLocal 收尾）；老師頁沒有載 js/sketch.js，也不會走到這些函式";
const GUARDED = {
  "js/demo.js": {
    T: "DEMO_TOOLS.panel 只有 js/teacher-class.js 會呼叫；另一處在 [data-demo] 按鈕的點擊處理裡，那些按鈕只出現在老師控制台的示範工具",
    curP: "同上，[data-demo=sim] 按鈕只在老師控制台",
    refresh: "同上，[data-demo] 按鈕只在老師控制台",
    recOn: "只在 DEMO_TOOLS.panel 裡用（只有 js/teacher-class.js 會呼叫），而且先判斷 typeof recOn === \"function\""
  },
  "js/error-log.js": {
    S: "包在 try { … } catch 裡，而且先判斷 w.view === \"student\"；讀不到就不記課堂資訊",
    T: "包在 try { … } catch 裡，而且先判斷不是學生頁"
  },
  "js/focus.js": { T: TEACHER_ONLY_HALF, st: TEACHER_ONLY_HALF, canPoll: TEACHER_ONLY_HALF },
  "js/sketch-rules.js": {
    SK: "fit() 先判斷 typeof SK !== \"undefined\"，沒有就用自己的 fitLocal（老師頁沒有載 js/sketch.js）"
  },
  "js/sketch-wall.js": {
    SKDEMO: "先判斷 window.DEMO && typeof SKDEMO !== \"undefined\"；js/sketch-demo.js 只在本機預覽與獨立預覽頁才載入"
  },
  "js/sw-register.js": {
    S: "studentIdle() 先判斷 typeof S === \"undefined\" 就回傳 false，而且整段包在 try 裡"
  },
  "js/student-preview.js": {
    SK: "先判斷 typeof SK !== \"undefined\"；畫板程式是登入後才載，載好以後才換成不存檔的版本",
    SKAPI: "同上，先判斷 typeof SKAPI !== \"undefined\""
  },
  "js/teacher-class.js": {
    DEMO_TOOLS: "先判斷 if (window.DEMO_TOOLS)；js/demo.js 只在本機預覽才載入"
  },
  "js/tools/karel.js": {
    CODE: "hwAsk() 先判斷 typeof DEVICE === \"undefined\" 就停；CODE 和 DEVICE 都在 js/student.js，只有學生頁有",
    DEVICE: "同上，就是用它判斷是不是學生頁"
  },
  "js/tools/research.js": {
    runPagers: "先判斷 typeof runPagers === \"function\"（投影的翻頁，只有老師頁有）",
    refresh: "先判斷 typeof refresh === \"function\"（老師頁重新抓資料）"
  },
  "js/tools/sketch.js": {
    SK: SKETCH_STUDENT_ONLY,
    CODE: "code() 先判斷 typeof CODE !== \"undefined\"，沒有就回傳空字串",
    DEVICE: "device() 先判斷 typeof DEVICE !== \"undefined\"，沒有就回傳空字串",
    effPageId: "先判斷 typeof effPageId !== \"function\"",
    SKWALL: "先判斷 typeof SKWALL !== \"undefined\"（作品牆只有老師頁有）"
  }
};

// 網站腳本依「看得到的全域」分組，每組一段設定
function siteConfigs() {
  const groups = new Map();
  for (const file of listFiles(SITE_FILES)) {
    const names = [...new Set([...visibleGlobals(file), ...Object.keys(GUARDED[file] || {})])].sort();
    const key = names.join(",");
    if (!groups.has(key)) groups.set(key, { files: [], names });
    groups.get(key).files.push(file);
  }
  // module：有幾支檔案結尾是 if (typeof module !== "undefined") module.exports = …，讓測試可以直接 require
  return [...groups.values()].map(group => ({
    files: group.files,
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.browser, ...asGlobals(group.names), module: "readonly" } }
  }));
}

// 測試與主控台檢查腳本：不分頁面，看得到主站全部的全域
const SITE_GLOBALS = asGlobals([...scanGlobals(SITE_FILES), ...VENDOR_GLOBALS.map(v => v.name)]);
const KAREL_GLOBALS = asGlobals([...scanGlobals(KAREL_FILES), ...KAREL_VENDOR_GLOBALS]);
const CONSOLE_GLOBALS = asGlobals(scanGlobals(CONSOLE_FILES));   // 例如 UICheck、screenCheck

// 只開抓錯的規則。排版、命名、風格一律不管。
const RULES = {
  "no-undef": "error",
  "no-dupe-keys": "error",
  "no-dupe-args": "error",
  "no-dupe-else-if": "error",
  "no-duplicate-case": "error",
  "no-unreachable": "error",
  "no-func-assign": "error",
  "no-const-assign": "error",
  "no-class-assign": "error",
  "no-import-assign": "error",
  // 同一支檔案裡重複宣告才算錯。builtinGlobals 關掉：這個專案本來就是各檔在最外層宣告全域，
  // 上面掃出來的全域清單也包含自己宣告的那些，開著會把每個宣告都當成重複。
  "no-redeclare": ["error", { builtinGlobals: false }],
  "use-isnan": "error",
  "valid-typeof": "error",
  "no-unsafe-negation": "error",
  "no-cond-assign": "error",
  "no-self-assign": "error",
  "no-sparse-arrays": "error",
  "getter-return": "error",
  // 只提醒，不擋。vars: "local"：最外層的宣告是給別支檔案用的全域，不算沒用到。
  "no-unused-vars": ["warn", { vars: "local", args: "none", caughtErrors: "none" }]
};

module.exports = [
  {
    // 第三方檔案、產生出來的資料夾、只放在老師電腦的檔案
    ignores: [
      "node_modules/**",
      "js/vendor/**",
      "karel/pyodide/**",
      "karel/codemirror/**",
      "karel/lucide-static/**",
      "backend/**",
      "db/**",
      "graphify-out/**",
      ".claude/**"
    ]
  },
  {
    linterOptions: { reportUnusedDisableDirectives: "warn" },
    rules: RULES
  },
  {
    // 還不存在的新檔案（下面 siteConfigs() 只列得出已經存在的檔）。
    // 已經存在的檔要排除：同一支檔案符合兩段設定時全域會合併，這一段的全域會漏給它們。
    files: SITE_FILES,
    ignores: listFiles(SITE_FILES),
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.browser, ...asGlobals(SHARED_GLOBALS), module: "readonly" } }
  },
  ...siteConfigs(),
  {
    files: CONSOLE_FILES,
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.browser, ...SITE_GLOBALS } }
  },
  {
    files: KAREL_FILES,
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.browser, ...KAREL_GLOBALS } }
  },
  {
    // Karel 的 Web Worker：用 importScripts 載入 pyodide
    files: ["karel/worker.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.worker, loadPyodide: "readonly" } }
  },
  {
    files: ["sw.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: { ...globals.serviceworker } }
  },
  {
    // 測試、建置工具、這個設定檔本身：Node（CommonJS）。
    // 測試會把網站的全域掛到 globalThis 再用（globalThis.SKDEMO = require(…)），所以也看得到網站的全域。
    files: ["tests/**/*.cjs", "tools/**/*.cjs", "eslint.config.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "commonjs", globals: { ...SITE_GLOBALS, ...globals.node } }
  },
  {
    // 用 Playwright 開真瀏覽器的檢查工具：page.evaluate(() => …) 裡面那段是在網頁裡跑的，
    // 所以同一支檔案同時有 Node 和瀏覽器、網站的全域。
    files: ["tools/*-browser.cjs", "tools/ui-check-run.cjs"],
    languageOptions: { globals: { ...globals.browser, ...SITE_GLOBALS, ...CONSOLE_GLOBALS, ...globals.node } }
  }

  // ── 已知問題（真的程式錯誤、暫時降為 warn）寫在這下面 ──
];

// 給 tests/lint-config.test.cjs 檢查用（不可列舉，ESLint 讀設定時看不到）
Object.defineProperty(module.exports, "pageGlobals", {
  value: { GUARDED, contexts: CONTEXTS.map(c => ({ html: c.html, files: [...c.files] })), visible: file => [...visibleGlobals(file)].sort(), siteFiles: () => listFiles(SITE_FILES) }
});
