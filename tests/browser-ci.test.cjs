/* GitHub 上的瀏覽器檢查（.github/workflows/browser-check.yml）和它跑的工具有沒有接好。
   只讀檔案內容：跑這些測試的那個工作沒有裝套件，也不能 require 那幾支工具（一載入就會開瀏覽器）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { loadAll } = require("./helpers/courses.cjs");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const yml = read(".github/workflows/browser-check.yml");
// 去掉註解，只看真的會執行的
const steps = yml.split("\n").filter(line => !/^\s*#/.test(line)).join("\n");
const toolFiles = ["tools", "tools/helpers"].flatMap(dir => fs.readdirSync(path.join(root, dir)).filter(f => /\.c?js$/.test(f)).map(f => dir + "/" + f));

test("瀏覽器檢查跑到的檔案都存在，而且不含要讀解答檔的 karel-browser", () => {
  const used = [...new Set(steps.match(/tools\/[\w./-]+\.\w+/g))];
  for (const file of used) assert.ok(fs.existsSync(path.join(root, file)), "沒有這個檔：" + file);
  for (const file of ["course-browser", "classroom-browser", "karel-challenge-browser", "ui-check-run"]) assert.ok(used.includes(`tools/${file}.cjs`), "沒有跑 " + file);
  assert.ok(!used.includes("tools/karel-browser.cjs"));
});

test("畫面檢查都對照已知清單；抽查的課號真的存在，而且每種課程都抽到", () => {
  const runs = steps.match(/node tools\/ui-check-run\.cjs.*/g);
  assert.equal(runs.length, 2);
  for (const run of runs) {
    assert.match(run, /--known tools\/ui-check-known\.json/);
    assert.match(run, /\| tee ui-check\.tsv$/);
  }
  // 接了 tee 之後要有 pipefail 才會失敗；明寫 shell: bash 就會開
  assert.equal(steps.match(/shell: bash/g).length, 2);
  const { LESSON_BUNDLE, COURSES } = loadAll();
  const picked = /--lessons ([\d,]+)/.exec(steps)[1].split(",").map(Number);
  for (const n of picked) assert.ok(n in LESSON_BUNDLE, "沒有第 " + n + " 節");
  for (const c of COURSES) assert.ok(c.lessons.some(n => picked.includes(n)), "沒有抽到「" + (c.name || c.id) + "」");
});

test("只有讀取權限，也沒有用到任何密碼", () => {
  assert.match(steps, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(steps, /secrets\.|: write/);
});

test("工具不 require 專案外的檔案", () => {
  for (const file of toolFiles) for (const m of read(file).matchAll(/require\(\s*["'`](\.[^"'`]+)["'`]\s*\)/g)) {
    const target = path.resolve(root, path.dirname(file), m[1]);
    assert.ok(target.startsWith(path.resolve(root) + path.sep), `${file} 載入了專案外的 ${m[1]}`);
  }
});

test("Playwright 只由 tools/helpers/playwright.cjs 載入，列在 devDependencies，lock 檔也有", () => {
  for (const file of toolFiles) if (file !== "tools/helpers/playwright.cjs") assert.doesNotMatch(read(file), /require\([^)]*playwright(-core)?["'`]\s*\)/, file);
  assert.ok(JSON.parse(read("package.json")).devDependencies["playwright-core"]);
  assert.ok(JSON.parse(read("package-lock.json")).packages["node_modules/playwright-core"], "改了 package.json 要一起更新 package-lock.json，不然 npm ci 會失敗");
});

test("沒裝套件時：讀進 playwright.cjs 不會失敗，真的要開瀏覽器才說要先 npm ci", () => {
  const file = path.join(root, "tools/helpers/playwright.cjs"), original = Module._load;
  delete require.cache[file];
  Module._load = function (name, ...rest) {
    if (/^playwright/.test(name)) throw Object.assign(new Error("Cannot find module " + name), { code: "MODULE_NOT_FOUND" });
    return original.call(this, name, ...rest);
  };
  try {
    const helper = require(file);
    assert.throws(() => helper.launch(), /npm ci/);
  } finally { Module._load = original; delete require.cache[file]; }
});
