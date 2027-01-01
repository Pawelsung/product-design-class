/* lint 設定（eslint.config.js、package.json、CI）有沒有守住幾條約定：
   - 網站是純靜態檔案，package.json 只能有檢查用的 devDependencies
   - node_modules/ 不進版本庫
   - GitHub 上真的有跑 lint，而且沒有動到原本的版本號檢查與測試
   - 設定真的抓得到錯，也認得別支檔案宣告的全域
   - 全域分頁面：只有學生頁載的檔看不到老師頁才有的全域（反過來也一樣），兩頁共用的檔只能直接用兩頁都有的
   最後一項要先 npm install 才跑得動；沒裝就跳過（GitHub 上由 lint 那個工作把關）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("package.json：不公開發佈，只有檢查用的套件，沒有網站執行時的相依", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.private, true);
  assert.equal(pkg.dependencies, undefined, "網站不需要安裝任何東西，不能有 dependencies");
  assert.ok(pkg.devDependencies.eslint, "要有 eslint");
  assert.equal(pkg.scripts.lint, "eslint .");
  assert.equal(pkg.scripts.test, "node --test tests/*.cjs");
});

test("node_modules/ 寫在 .gitignore，不會被提交", () => {
  const lines = read(".gitignore").split("\n").map(line => line.trim());
  assert.ok(lines.includes("node_modules/"));
});

test("CI：有跑 npm ci 與 npm run lint，原本的版本號檢查與測試還在", () => {
  const yml = read(".github/workflows/check-version.yml");
  assert.match(yml, /actions\/setup-node@/);
  assert.match(yml, /run: npm ci\n/);
  assert.match(yml, /run: npm run lint\n/);
  assert.match(yml, /bash tools\/check-version\.sh/);
  assert.match(yml, /run: node --test tests\/\*\.cjs\n/);
});

let ESLint = null;
try { ({ ESLint } = require("eslint")); } catch { /* 還沒 npm install */ }
const needsInstall = ESLint ? false : "還沒 npm install，跳過";

async function lint(code, filePath) {
  const eslint = new ESLint({ cwd: root });
  const [result] = await eslint.lintText(code, { filePath: path.join(root, filePath) });
  return result.messages.map(m => ({ rule: m.ruleId, error: m.severity === 2, text: m.message }));
}
const errors = async (code, filePath) => (await lint(code, filePath)).filter(m => m.error).map(m => m.rule);

test("網站腳本：打錯的名稱抓得到，兩頁都有的全域不會誤報", { skip: needsInstall }, async () => {
  assert.deepEqual(await errors("rpc.x = notDeclaredAnywhere;\n", "js/new-file.js"), ["no-undef"]);
  // rpc（common.js）、TOOLS（tools.js）、LESSONS（content.js）、ERRLOG（window.ERRLOG）：學生頁和老師頁都有
  const shared = "[rpc, TOOLS, LESSONS, ERRLOG, CourseLoader, document, localStorage];\n";
  for (const file of ["js/student.js", "js/teacher.js", "js/tools.js", "js/tools/arcade.js", "js/tools/new-tool.js", "js/courses/g8-energy-l1.js", "js/courses/new-course.js", "js/new-file.js"])
    assert.deepEqual(await errors(shared, file), [], file);
});

// 每支檔案只看得到「會載入它的每一頁都有」的全域。算法在 eslint.config.js 檔頭。
const undef = async (code, filePath) => (await lint(code, filePath)).filter(m => m.error && m.rule === "no-undef").map(m => /'([^']+)'/.exec(m.text)[1]);

test("全域分頁面：學生頁的檔用老師頁才有的全域會報 no-undef，反過來也一樣", { skip: needsInstall }, async () => {
  // T、refresh、SKWALL、qrcode、PDFLib 只有老師頁有；S、CODE 只有學生頁有
  const teacherOnly = "[T, refresh, SKWALL, qrcode, PDFLib];\n", studentOnly = "[S, CODE];\n";
  assert.deepEqual(await undef(teacherOnly, "js/student.js"), ["T", "refresh", "SKWALL", "qrcode", "PDFLib"]);
  assert.deepEqual(await undef(studentOnly, "js/student.js"), []);
  assert.deepEqual(await undef(studentOnly, "js/teacher.js"), ["S", "CODE"]);
  // 畫板程式（SK、SKAPI、SKT）學生頁登入後才載：一開頁就載的 student.js 不能直接用，畫板自己的檔可以
  assert.deepEqual(await undef("[SK, SKAPI, SKT];\n", "js/student.js"), ["SK", "SKAPI", "SKT"]);
  assert.deepEqual(await undef("[SK, SKAPI, S, CODE];\n", "js/sketch.js"), []);
  assert.deepEqual(await undef("[SK, S, T];\n", "js/tools/sketch.js"), ["S", "T"], "tools/sketch.js 兩頁都會載：只有一頁有的 S、T 不能直接用（SK 有防護，列在例外清單）");
  assert.deepEqual(await undef(teacherOnly, "js/teacher.js"), []);
  assert.deepEqual(await undef("[T, S];\n", "js/page-hints.js"), ["T"], "page-hints.js 只有學生頁載入");
  assert.deepEqual(await undef("[T, S];\n", "js/class-manager.js"), ["S"], "class-manager.js 只有老師頁載入");
});

test("全域分頁面：兩頁都載的共用檔、工具檔、教材檔、還沒掛上去的新檔，兩邊專屬的全域都不能直接用", { skip: needsInstall }, async () => {
  for (const file of ["js/common.js", "js/tools.js", "js/tools/arcade.js", "js/tools/new-tool.js", "js/courses/g8-energy-l1.js", "js/courses/new-course.js", "js/new-file.js"])
    assert.deepEqual(await undef("[T, S, refresh, CODE];\n", file), ["T", "S", "refresh", "CODE"], file);
});

test("全域分頁面：工具檔只看得到每一包有它的課程都會載入的檔", { skip: needsInstall }, async () => {
  // research.js 和 arcade.js 不在同一包課程裡：RS 是 research.js 的全域，E3K 是 g8-energy-l3.js 的
  assert.deepEqual(await undef("[RS, E3K];\n", "js/tools/arcade.js"), ["RS"]);
  assert.deepEqual(await undef("[RS, E3K];\n", "js/tools/research.js"), ["E3K"]);
  // 開課才動態載入的東西，一開始就載入的檔不能直接用
  assert.deepEqual(await undef("[RS, E3K];\n", "js/student.js"), ["RS", "E3K"]);
});

test("全域分頁面：示範模式（只在本機預覽載入）的全域，平常的檔不能直接用；獨立預覽頁與第三方全域也分頁面", { skip: needsInstall }, async () => {
  assert.deepEqual(await undef("[DEMO_TOOLS, T];\n", "js/student.js"), ["DEMO_TOOLS", "T"]);
  // demo.js 兩頁都載：T 列在例外清單（只在老師控制台的示範工具裡用），S 沒有列，照樣報
  assert.deepEqual(await undef("[T, S];\n", "js/demo.js"), ["S"]);
  // sketch-preview.html 只載 common、sketch、sketch-demo、sketch-wall、sketch-preview
  assert.deepEqual(await undef("[SK, SKDEMO, SKWALL, rpc, TOOLS, LESSONS, qrcode];\n", "js/sketch-preview.js"), ["TOOLS", "LESSONS", "qrcode"]);
  // common.js 連獨立預覽頁也載，但學生頁、老師頁有載的檔只看這兩頁，所以照樣看得到 LESSONS
  assert.deepEqual(await undef("[rpc, LESSONS, T];\n", "js/common.js"), ["T"]);
});

test("全域分頁面：頁面與課程包都讀得到，每支網站腳本至少有一頁載入", { skip: needsInstall }, () => {
  const info = require("../eslint.config.js").pageGlobals;
  const pages = [...new Set(info.contexts.map(c => c.html))];
  assert.deepEqual(pages, ["hw.html", "index.html", "sketch-preview.html", "teacher.html", "try-student.html", "try.html"]);
  const loadedBy = file => [...new Set(info.contexts.filter(c => c.files.includes(file)).map(c => c.html))];
  assert.deepEqual(loadedBy("js/student.js"), ["index.html", "try-student.html"]);
  assert.deepEqual(loadedBy("js/teacher.js"), ["teacher.html", "try.html"]);
  assert.deepEqual(loadedBy("js/tools/arcade.js"), ["index.html", "teacher.html", "try-student.html", "try.html"], "工具檔由 course-loader 動態載入，學生頁、老師頁和試上的兩頁都有");
  assert.deepEqual(loadedBy("js/courses/g7-research-w3.js"), ["index.html", "teacher.html", "try-student.html", "try.html"]);
  assert.deepEqual(loadedBy("js/try.js"), ["try-student.html", "try.html"], "試上的程式只有試上的兩頁會載");
  assert.ok(info.contexts.some(c => c.html === "index.html" && !c.files.includes("js/demo.js")), "示範模式不一定有");
  // 沒有任何一頁載入的檔多半是忘了掛上去；js/demo-private.js 只在老師電腦，有就算、沒有就略過
  assert.deepEqual(info.siteFiles().filter(file => !loadedBy(file).length), []);
});

test("全域分頁面：例外清單很短、每條有原因、每條都還用得到", { skip: needsInstall }, async () => {
  const info = require("../eslint.config.js").pageGlobals;
  const eslint = new ESLint({ cwd: root });
  let count = 0;
  for (const [file, names] of Object.entries(info.GUARDED)) {
    assert.ok(fs.existsSync(path.join(root, file)), file + " 不存在，例外可以刪掉");
    const visible = info.visible(file), source = read(file);
    for (const [name, why] of Object.entries(names)) {
      count++;
      assert.ok(typeof why === "string" && why.length >= 10, file + " 的 " + name + " 要寫原因");
      assert.ok(!visible.includes(name), file + " 本來就看得到 " + name + "，例外可以刪掉");
      assert.match(source, new RegExp("(^|[^\\w$.])" + name.replace(/\$/g, "\\$") + "\\b"), file + " 沒有用到 " + name + "，例外可以刪掉");
    }
    // 例外真的有生效：這個檔沒有 no-undef
    const [result] = await eslint.lintFiles([path.join(root, file)]);
    assert.deepEqual(result.messages.filter(m => m.ruleId === "no-undef").map(m => m.message), [], file);
  }
  assert.ok(count <= 40, "例外有 " + count + " 條，超過 40 條代表這個做法不適合了");
});

test("抓錯的規則都是 error：重複欄位、重複參數、改 const、typeof 打錯、判斷式裡寫成指定、跑不到的程式", { skip: needsInstall }, async () => {
  const code = [
    "const o = { a: 1, a: 2 };",
    "function f(p, p) { return 1; f(); }",
    "o = 3;",
    "if (typeof o === 'strng') f();",
    "if (o = 1) f();",
    "if (o === NaN) f();",
    "if (!o in f) f();",
    "o.a = o.a; var v; var v;",
    "switch (o) { case 1: break; case 1: break; }",
    "if (o) f(); else if (o) f();",
    "f([1, , 2]); f({ get g() { } });",
    "function h() {} h = 1;"
  ].join("\n");
  const found = new Set(await errors(code, "js/new-file.js"));
  for (const rule of ["no-dupe-keys", "no-dupe-args", "no-const-assign", "valid-typeof", "no-cond-assign", "use-isnan",
    "no-unsafe-negation", "no-self-assign", "no-redeclare", "no-duplicate-case", "no-dupe-else-if", "no-sparse-arrays",
    "getter-return", "no-func-assign", "no-unreachable"]) assert.ok(found.has(rule), rule + " 應該是 error");
});

test("沒用到的區域變數只是 warning；最外層的宣告是給別支檔案用的，不提醒", { skip: needsInstall }, async () => {
  const found = await lint("const sharedAcrossFiles = 1;\nfunction usedElsewhere() { const leftover = 2; }\n", "js/new-file.js");
  assert.deepEqual(found.map(m => [m.rule, m.error]), [["no-unused-vars", false]]);
  assert.match(found[0].text, /leftover/);
});

test("各種檔案用對環境：sw.js 沒有 document，測試檔有 require，Karel 頁面不認主站的全域", { skip: needsInstall }, async () => {
  assert.deepEqual(await errors("self.addEventListener('fetch', () => caches.open('x'));\n", "sw.js"), []);
  assert.deepEqual(await errors("document.title;\n", "sw.js"), ["no-undef"]);
  assert.deepEqual(await errors("require('node:fs'); process.exit(); __dirname;\n", "tests/new.test.cjs"), []);
  assert.deepEqual(await errors("window.x;\n", "tests/new.test.cjs"), ["no-undef"]);
  assert.deepEqual(await errors("CodeMirror; lessons; document;\n", "karel/app.js"), []);
  assert.deepEqual(await errors("TOOLS;\n", "karel/app.js"), ["no-undef"]);
  assert.deepEqual(await errors("importScripts('x'); loadPyodide({}); postMessage(1);\n", "karel/worker.js"), []);
});

test("第三方檔案不檢查", { skip: needsInstall }, async () => {
  const eslint = new ESLint({ cwd: root });
  for (const file of ["js/vendor/qrcode-1.4.4.min.js", "karel/pyodide/pyodide.js", "karel/codemirror/lib/codemirror.js", "node_modules/eslint/lib/api.js"])
    assert.equal(await eslint.isPathIgnored(path.join(root, file)), true, file);
  assert.equal(await eslint.isPathIgnored(path.join(root, "js/teacher.js")), false);
});

test("整個專案 lint 沒有 error", { skip: needsInstall }, async () => {
  const eslint = new ESLint({ cwd: root });
  const results = await eslint.lintFiles(["."]);
  const bad = results.flatMap(r => r.messages.filter(m => m.severity === 2).map(m => path.relative(root, r.filePath) + ":" + m.line + " " + m.ruleId + " " + m.message));
  assert.deepEqual(bad, []);
  assert.ok(results.length > 100, "應該檢查到全部的檔案，實際只有 " + results.length);
});
