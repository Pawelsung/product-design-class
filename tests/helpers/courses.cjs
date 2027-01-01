// 把「所有課程」載進同一個 vm：課程目錄、每一節的教材、每一個課堂工具都執行真正的原始碼。
// 載入清單不寫死：目錄檔看 teacher.html 的 <script>，教材和工具看 js/courses/、js/tools/ 資料夾，新增一門課不必改這裡。
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const exists = file => fs.existsSync(path.join(root, file)) && fs.statSync(path.join(root, file)).isFile();
const list = dir => fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith(".js")).sort();

/* 一節一檔的教材（-l1、-w3…）進課堂才下載；其餘的是課程目錄檔，兩個入口直接載入 */
const isLessonFile = file => /-[lw]\d+\.js$/.test(file);
const scriptsOf = page => [...read(page).matchAll(/^<script src="(js\/[^"?]+)/gm)].map(m => m[1]);

/* 課程目錄檔：照 teacher.html 的順序；資料夾裡有、入口沒載入的排在最後（測試會另外指出來） */
function catalogFiles() {
  const inEntry = scriptsOf("teacher.html").filter(f => f.startsWith("js/courses/"));
  const onDisk = list("js/courses").filter(f => !isLessonFile(f)).map(f => "js/courses/" + f);
  return [...inEntry.filter(exists), ...onDisk.filter(f => !inEntry.includes(f))];
}
const lessonFiles = () => list("js/courses").filter(isLessonFile).map(f => "js/courses/" + f);
const toolFiles = () => list("js/tools").map(f => "js/tools/" + f);

/* 工具登記時只會加樣式、掛點擊事件，用最小的假瀏覽器就夠 */
function context() {
  const el = () => ({ dataset: {}, style: {}, appendChild() {}, addEventListener() {}, remove() {} });
  const document = { addEventListener() {}, createElement: el, head: el(), currentScript: { src: "https://example.invalid/js/x.js" } };
  const ctx = vm.createContext({ document, window: { addEventListener() {} }, navigator: {}, URL, console });
  const run = file => vm.runInContext(read(file), ctx, { filename: file });
  return { ctx, run, get: expr => vm.runInContext(expr, ctx) };
}

/* 兩個入口都直接載入的工具（例如任何一頁都能臨時開的畫板），不經過課程索引 */
const entryTools = () => scriptsOf("teacher.html").filter(f => f.startsWith("js/tools/") && scriptsOf("index.html").includes(f));

/* 兩個入口一開始就有的東西：共用內容、課程目錄、共用函式、工具登記處、課程索引、直接載入的工具 */
function base() {
  const c = context();
  for (const file of ["js/content.js", "js/catalog.js", ...catalogFiles(), "js/art.js", "js/common.js", "js/tools.js", "js/course-index.js", ...entryTools()]) c.run(file);
  return c;
}

/* 學生頁原本就認得的頁面類型：直接讀 student.js 的 body() 裡那一串 case */
function builtinTypes() {
  const m = /function body\(p\) \{\s*switch \(p\.type\) \{([\s\S]*?)\n  \}/.exec(read("js/student.js"));
  const types = m ? [...m[1].matchAll(/case "(\w+)":/g)].map(x => x[1]) : [];
  if (!types.length) throw new Error("讀不到 js/student.js 的 body() 頁面類型清單，請更新 tests/helpers/courses.cjs");
  return types;
}

let cache;
/* 全部載入一次，各測試共用。回傳的 LESSONS、COURSES…都是網站自己的物件，不是抄出來的。 */
function loadAll() {
  if (cache) return cache;
  const c = base();
  const lessonFile = {};                                   // 節次 → 定義它的教材檔
  const inCatalog = new Set(Object.keys(c.get("LESSONS"))); // 目錄檔就定義好的節次（不必另外下載）
  for (const file of lessonFiles()) {
    const before = new Set(Object.keys(c.get("LESSONS")));
    c.run(file);
    for (const n of Object.keys(c.get("LESSONS"))) if (!before.has(n)) lessonFile[n] = file.slice("js/".length);
  }
  for (const file of toolFiles()) if (!entryTools().includes(file)) c.run(file);
  const g = c.get("({ LESSONS, COURSES, TOOLS, IMAGES, ART, COURSE_INFO, COURSE_BUNDLES, LESSON_BUNDLE, GRADE_ZH, ROLE_CARDS })");
  const karel = vm.runInNewContext(read("karel/course.js") + ";lessons", {});
  return cache = Object.assign(g, { get: c.get, lessonFile, inCatalog, builtin: builtinTypes(), karelTasks: karel });
}

/* 每一節：{ course, n, L }。不屬於任何課程的節次 course 是 null。 */
function eachLesson(env = loadAll()) {
  return Object.keys(env.LESSONS).map(Number).map(n => ({ n, L: env.LESSONS[n], course: env.COURSES.find(c => c.lessons.includes(n)) || null }));
}

module.exports = { root, read, exists, scriptsOf, isLessonFile, catalogFiles, lessonFiles, toolFiles, base, builtinTypes, loadAll, eachLesson };
