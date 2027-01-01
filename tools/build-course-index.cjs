// 教材是唯一來源。選課、分組與登入封面只需要摘要，完整題目留到進入課堂才讀。
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "../js");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function build() {
  const ctx = vm.createContext({});
  const run = file => vm.runInContext(read(file), ctx, { filename: file });
  for (const file of ["content.js", "catalog.js", "courses/g8-energy.js", "courses/g7-research.js", "courses/g8-karel.js"]) run(file);
  const { lessons, courses } = vm.runInContext("({lessons: LESSONS, courses: COURSES})", ctx);
  const files = {}, info = {}, bundles = {}, byLesson = {};
  for (const file of fs.readdirSync(path.join(root, "courses")).sort()) {
    if (!/-[lw]\d+\.js$/.test(file)) continue;
    const before = new Set(Object.keys(lessons));
    run("courses/" + file);
    for (const n of Object.keys(lessons)) {
      if (before.has(n)) continue;
      files[n] = "courses/" + file;
      const { title, period, ch, v2, chip, book, slots, usesAI, importFrom, pages } = lessons[n];
      info[n] = { title, period, ch, v2, chip, book, slots, usesAI, importFrom, pages: [{ id: pages[0].id, title: pages[0].title }] };
    }
  }
  const plugins = {};
  for (const file of fs.readdirSync(path.join(root, "tools")).sort()) {
    // 臨時畫板適用所有課堂，不跟著課程走：老師頁直接載入，學生頁由 CourseLoader.ensureSketch() 在登入後載入。
    if (!file.endsWith(".js") || file === "sketch.js") continue;
    const src = "tools/" + file;
    for (const [, type] of read(src).matchAll(/registerTool\(\s*["'](\w+)["']/g)) plugins[type] = src;
  }
  for (const course of courses) for (const n of course.lessons) {
    // 研究課的 PDF 和作答帶入會查其他週的題目。
    const key = course.id === "g7-research" ? course.id : files[n] || course.id;
    const bundle = bundles[key] ||= { scripts: [], types: [] };
    byLesson[n] = key;
    if (files[n]) bundle.scripts.push(files[n]);
    for (const { type } of lessons[n].pages) if (plugins[type]) bundle.types.push(type);
  }
  for (const bundle of Object.values(bundles)) {
    bundle.types = [...new Set(bundle.types)];
    bundle.scripts = [...new Set([...bundle.scripts, ...bundle.types.map(t => plugins[t])])];
  }
  const map = obj => "{\n" + Object.entries(obj).map(([k,v]) => "  " + JSON.stringify(k) + ": " + JSON.stringify(v)).join(",\n") + "\n}";
  return "// 由 node tools/build-course-index.cjs 產生，請勿手改。\n" +
    "const COURSE_INFO = " + map(info) + ";\nconst COURSE_BUNDLES = " + map(bundles) +
    ";\nconst LESSON_BUNDLE = " + JSON.stringify(byLesson) + ";\n";
}
if (require.main === module) fs.writeFileSync(path.join(root, "course-index.js"), build());
module.exports = build;
