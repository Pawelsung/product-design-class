const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { read } = require("./course-fixture.cjs");
const build = require("../tools/build-course-index.cjs");

function classroom(failOnce) {
  const requests = [];
  const document = {
    addEventListener() {},
    currentScript: { src: "https://example.invalid/class/js/course-loader.js?v=42" },
    createElement: tag => ({ tag, dataset: {}, remove() {} }),
    head: { appendChild(script) {
      if (script.tag !== "script") return;
      const url = new URL(script.src);
      assert.equal(url.search, "?v=42");
      assert.equal(script.async, false);
      const file = url.pathname.slice("/class/".length);
      requests.push(file);
      queueMicrotask(() => {
        if (failOnce === file) { failOnce = null; script.onerror(); return; }
        run(read(file));
        script.onload();
      });
    } }
  };
  const ctx = vm.createContext({ document, window: { addEventListener() {} }, navigator: {}, URL, URLSearchParams, setTimeout, clearTimeout });
  const run = s => vm.runInContext(s, ctx);
  for (const f of ["content","catalog","courses/g8-energy","courses/g7-research","courses/g8-karel","common","tools","course-index","course-loader"]) run(read("js/" + f + ".js"));
  return { run, requests, loader: run("CourseLoader") };
}

test("兩個入口都只載入目錄，生成的索引與教材一致", () => {
  assert.equal(read("js/course-index.js"), build());
  // 畫板工具：老師頁一開始就載；學生頁不放在網頁裡，登入後由 CourseLoader.ensureSketch() 載
  assert.match(read("teacher.html"), /src="js\/tools\/sketch\.js/);
  assert.doesNotMatch(read("index.html"), /sketch/);
  for (const file of ["index.html", "teacher.html"]) {
    assert.doesNotMatch(read(file), /src="js\/(tools\/(?!sketch\.)|courses\/[^"]+-[wl]\d+)/);
    assert.match(read(file), /src="js\/course-index\.js.*\n<script src="js\/course-loader\.js/);
  }
});

test("每門課可獨立開啟，封面、分組與帶入規則不變，研究課保留跨週資料", async () => {
  for (const n of classroom().run("COURSES.flatMap(c => c.lessons)")) {
    const { run, loader, requests } = classroom();
    const summary = () => run(`JSON.stringify([lessonFull(${n}),lessonInfo(${n}).title,lessonInfo(${n}).importFrom,
      lessonInfo(${n}).pages[0].id,lessonInfo(${n}).pages[0].title,buildRoles({1:1,2:1,3:2},${n})])`);
    const before = summary();
    assert.deepEqual(await Promise.all([loader.ensure(n), loader.ensure(n)]), [true, true]);
    assert.equal(loader.ready(n), true);
    assert.equal(summary(), before);
    assert.equal(new Set(requests).size, requests.length);
    if (n < 100) assert.equal(requests.length, 0);
    if (n === 7082) assert.ok(run("LESSONS[7011].pages.length > 1"));
    if (n === 802) assert.equal(run("LESSONS[801]"), undefined);
  }
});

test("下載失敗只重試缺的工具，換課共用同一支工具，未知節次不下載", async () => {
  const { loader, requests } = classroom("js/tools/assembly.js");
  assert.equal(await loader.ensure("../x"), false);
  assert.equal(requests.length, 0);
  assert.equal(await loader.ensure(804), false);
  assert.equal(loader.ready(804), false);
  assert.equal(await loader.ensure(804), true);
  assert.equal(await loader.ensure(805), true);
  assert.equal(requests.filter(f => f.endsWith("/assembly.js")).length, 2);
  assert.equal(requests.filter(f => f.endsWith("/lesson.js")).length, 1);
});
