// 舊的同步畫面測試需遍歷所有課程。依實際入口及載入清單一次執行完整教材。
const fs = require("node:fs");
const path = require("node:path");
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
function entry(run, page = "teacher.html") {
  for (const [, file] of read(page).matchAll(/^<script src="(js\/[^"?]+)/gm)) {
    if (/vendor|sw-register|qr-desk/.test(file)) continue;
    run('document.currentScript = {src: "https://example.invalid/' + file + '?v=test"}');
    run(read(file));
  }
}
function allCourses(run) {
  entry(run);
  const files = run("new Set(Object.values(COURSE_BUNDLES).flatMap(b => b.scripts))");
  for (const file of files) run(read("js/" + file));
}
module.exports = { read, entry, allCourses };
