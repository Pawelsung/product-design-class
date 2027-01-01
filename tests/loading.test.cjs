/* 載入速度（規劃書里程碑 2）：一開頁不載用不到的東西，用到時又一定載得到。
   2-2 產品設計課的圖只在產品設計課才先抓
   2-3 能源課學生端的照片帶寬高、捲到附近才載
   2-4 學生頁載精簡過的樣式（css/style-student.css）；畫板程式登入後才載
   2-5 老師頁的正式網站不載預覽用的假資料檔（js/sketch-demo.js） */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { classroom, openStudent, openTeacher, createEnv, pageScripts, read, ROOT } = require("./helpers/env.cjs");

const exists = file => fs.existsSync(path.join(ROOT, file));
const SKETCH_FILES = ["js/sketch.js", "js/sketch-api.js", "js/tools/sketch.js"];
/* 讓第一個符合的動態載入失敗一次（模擬教室網路斷了一下） */
function failFirst(env, pattern) {
  const real = env.document.onInsert; let failed = false;
  env.document.onInsert = el => {
    const target = el.src || el.href || "";
    if (!failed && pattern.test(target)) { failed = true; queueMicrotask(() => el.onerror && el.onerror({ type: "error", target: el })); return; }
    return real(el);
  };
}

/* ---------- 2-2 產品設計課的圖 ---------- */
test("2-2 能源課、研究課、Karel 課的學生不會去抓產品設計課的圖", async () => {
  for (const lesson of [801, 7011, 8101]) {
    const s = await openStudent({ room: classroom({ lesson }), seat: 1 });
    assert.equal(s.run("S.phase"), "active");
    assert.deepEqual(s.images.filter(src => /^img\/(meme|usb|mini-bottle)/.test(src)), [], "第 " + lesson + " 節");
  }
});

test("2-2 產品設計課一登入就把這門課的圖全部先抓好，而且只抓一次", async () => {
  for (const lesson of [1, 2, 11, 12]) {
    const room = classroom({ lesson }), s = await openStudent({ room, seat: 1 });
    const all = Object.values(s.run("IMAGES"));
    assert.ok(all.length >= 10);
    assert.deepEqual(s.images.slice().sort(), all.slice().sort(), "第 " + lesson + " 節");
    await room.tick(1500); await room.tick(1500);
    assert.equal(s.images.length, all.length, "之後每次輪詢不會再抓一遍");
  }
});

test("2-2 還在選座號時就先抓（老師確認登入之前）", async () => {
  const s = await openStudent({ room: classroom({ lesson: 1 }) });   // 沒有 seat：停在選座號
  assert.equal(s.run("S.phase"), "seat");
  assert.equal(s.images.length, Object.keys(s.run("IMAGES")).length);
});

/* ---------- 2-4 畫板程式登入後才載 ---------- */
test("2-4 學生頁一開頁不載畫板的程式和樣式；清單上的檔案都在", () => {
  const html = read("index.html");
  assert.doesNotMatch(html, /sketch/);
  assert.equal(pageScripts("index.html").filter(f => /sketch/.test(f)).length, 0);
  const env = createEnv({ page: "student", search: "", before(e) { e.rpc.fallback({ ok: false, error: "NO_SESSION" }); } });
  assert.equal(env.run("typeof SK"), "undefined");
  assert.equal(env.run("!!TOOLS.sketch"), false);
  assert.equal(env.run("CourseLoader.sketchReady()"), false);
  for (const f of [...SKETCH_FILES, "css/sketch.css"]) assert.ok(exists(f), f);
});

test("2-4 登入上課後在背景把畫板載好（程式照順序、樣式一份），不影響原本那一頁", async () => {
  const room = classroom({ lesson: 801, page: "e1-0" }), s = await openStudent({ room, seat: 3 });
  assert.equal(s.run("S.phase"), "active");
  assert.deepEqual(s.scripts.filter(f => /sketch/.test(f)), SKETCH_FILES);
  assert.deepEqual(s.styles, ["css/sketch.css"]);
  assert.equal(s.run("CourseLoader.sketchReady()"), true);
  assert.doesNotMatch(s.text(), /畫板/);
  // 之後換頁、再輪詢都不會重載
  await room.tick(1500); await room.tick(1500);
  assert.deepEqual(s.scripts.filter(f => /sketch/.test(f)), SKETCH_FILES);
  assert.deepEqual(s.styles, ["css/sketch.css"]);
});

test("2-4 還在選座號時不載畫板（等登入上課才載）", async () => {
  const s = await openStudent({ room: classroom({ lesson: 801 }) });
  assert.equal(s.run("S.phase"), "seat");
  assert.deepEqual(s.scripts.filter(f => /sketch/.test(f)), []);
});

test("2-4 老師已經開著臨時畫板時才登入：畫板一載好就換成畫板", async () => {
  const room = classroom({ lesson: 801, page: "e1-0", state: { sketch: "sk-1", pages: { "sk-1": { open: true, title: "畫電路", prompt: "畫出來" } } } });
  const s = await openStudent({ room, seat: 3 });
  assert.match(s.text(), /畫電路/);
  assert.match(s.text(), /打開畫板手寫或加照片/);
  assert.equal(s.run("effPageId()"), "sk-1");
});

test("2-4 上課中老師臨時開畫板：下一次輪詢就換成畫板，關掉回到原本那一頁", async () => {
  const room = classroom({ lesson: 801, page: "e1-0" }), s = await openStudent({ room, seat: 3 });
  const before = s.text();
  room.patch(st => { st.sketch = "sk-1"; st.pages["sk-1"] = { open: true, title: "畫電路", prompt: "畫出來" }; });
  await room.tick(1500);
  assert.match(s.text(), /畫電路/);
  room.patch(st => { st.sketch = null; });
  await room.tick(1500);
  assert.equal(s.text(), before);
});

test("2-4 課程裡的畫板題（研究課 r12-draw）：只下載這一節的教材不會帶到畫板工具，要靠登入後那一次載入", async () => {
  const bundle = createEnv({ page: "student", search: "", before(e) { e.rpc.fallback({ ok: false, error: "NO_SESSION" }); } });
  await bundle.loadLesson(7012);
  assert.equal(bundle.run('pageById(7012, "r12-draw").type'), "sketch");
  assert.equal(bundle.run("!!TOOLS.sketch"), false, "COURSE_BUNDLES 沒有列畫板工具");
  // 只看學生現在這一頁：同一節別頁有畫板題不算
  assert.equal(bundle.run('needsSketch({ lesson: 7012, state: { page: "r12-draw" } }, 1)'), true);
  assert.equal(bundle.run('needsSketch({ lesson: 7012, state: { page: LESSONS[7012].pages[0].id } }, 1)'), false);
  assert.equal(bundle.run('needsSketch({ lesson: 7012, state: { page: LESSONS[7012].pages[0].id, hold: { 2: "r12-draw" } } }, 2)'), true, "這一組被老師留在畫板題");
  assert.equal(bundle.run('needsSketch({ lesson: 7011, state: { sketch: "sk-3" } }, 1)'), true);
  assert.equal(bundle.run('needsSketch({ lesson: 7011, state: { sketch: "x" } }, 1)'), false);

  const s = await openStudent({ room: classroom({ lesson: 7012, page: "r12-draw" }), seat: 2 });
  assert.match(s.text(), /畫出你們飛得最遠的那一架/);
  assert.match(s.text(), /打開畫板手寫或加照片/);
});

const ADHOC = { sketch: "sk-1", pages: { "sk-1": { open: true, title: "畫電路", prompt: "畫出來" } } };
test("2-4 畫板載入失敗（網路斷了一下）：留在原本的畫面並提示一次，之後自己再試，載到就換成畫板", async () => {
  for (const pattern of [/js\/sketch\.js/, /js\/sketch-api\.js/, /js\/tools\/sketch\.js/, /css\/sketch\.css/]) {
    const room = classroom({ lesson: 801, page: "e1-0", state: ADHOC });
    const s = await openStudent({ room, seat: 3, before: e => failFirst(e, pattern) });
    assert.equal(s.run("S.phase"), "active", "沒載到畫板也照樣進課");
    assert.doesNotMatch(s.text(), /畫電路/, "還沒載好不會畫出半套的畫板");
    assert.equal(s.run("CourseLoader.sketchReady()"), false);
    assert.equal(s.toasts().filter(t => /畫板載入失敗/.test(t)).length, 1, String(pattern));
    await room.tick(1500); await room.tick(1500); await room.tick(1500);
    assert.match(s.text(), /畫電路/, String(pattern));
    assert.match(s.text(), /打開畫板手寫或加照片/);
    assert.equal(s.styles.filter(f => f === "css/sketch.css").length, 1);
  }
});

test("2-4 畫板本體有一支沒載到：工具那一支不會先載，學生被登出、清畫面都不會出錯", async () => {
  for (const pattern of [/js\/sketch\.js/, /js\/sketch-api\.js/]) {
    const room = classroom({ lesson: 801, page: "e1-0" });
    const s = await openStudent({ room, seat: 3, before: e => failFirst(e, pattern) });
    assert.ok(!s.scripts.includes("js/tools/sketch.js"), "本體沒到齊，工具不載");
    assert.equal(s.run("!!TOOLS.sketch"), false);
    // 被登出或換組時學生頁做的事：清畫面，再接著輪詢
    assert.doesNotThrow(() => s.run("switchClass(CODE); poll()"), String(pattern));
    assert.deepEqual(s.toasts().filter(t => /畫板/.test(t)), [], "沒用到畫板的學生不會看到提示");
    // 清掉之後照常輪詢、登回來，背景再試一次就載到
    await room.tick(1500); await room.tick(1500); await room.tick(1500);
    assert.equal(s.run("S.phase"), "active");
    assert.equal(s.run("CourseLoader.sketchReady()"), true);
    const got = s.scripts.filter(f => /sketch/.test(f));
    assert.deepEqual(got.slice().sort(), SKETCH_FILES.slice().sort(), "每支只載到一次");
    assert.equal(got[got.length - 1], "js/tools/sketch.js", "工具排在本體之後");
    assert.doesNotThrow(() => s.run("switchClass(CODE)"));
  }
});

/* 讓符合的動態載入一直沒有回應（模擬網路很慢），回傳「放行」的函式 */
function stall(env, pattern) {
  const real = env.document.onInsert; const held = []; let on = true;
  env.document.onInsert = el => {
    if (on && pattern.test(el.src || el.href || "")) { held.push(el); return; }
    return real(el);
  };
  return () => { on = false; held.splice(0).forEach(el => real(el)); };
}

test("2-4 畫板下載很慢時不擋輪詢：照常跟著老師換頁，臨時畫板等載好才換過去", async () => {
  const room = classroom({ lesson: 801, page: "e1-0", state: ADHOC });
  let release;
  const s = await openStudent({ room, seat: 3, before: e => { release = stall(e, /js\/sketch\.js/); } });
  assert.equal(s.run("S.phase"), "active");
  assert.equal(s.run("effPageId()"), "e1-0");
  const next = s.run("LESSONS[801].pages[1].id");
  room.setPage(next, { open: true });
  await room.tick(1500);
  assert.equal(s.run("effPageId()"), next, "下載中也跟得上換頁");
  release();
  await s.flush();
  assert.equal(s.run("effPageId()"), "sk-1", "載好不必等下一次輪詢就換成畫板");
  assert.match(s.text(), /畫電路/);
});

test("2-4 畫板一直沒回應：12 秒後放棄這一次並提示，之後再試", async () => {
  const room = classroom({ lesson: 801, page: "e1-0", state: ADHOC });
  let release;
  const s = await openStudent({ room, seat: 3, before: e => { release = stall(e, /css\/sketch\.css/); } });
  await room.tick(9000);
  assert.deepEqual(s.toasts().filter(t => /畫板載入失敗/.test(t)), [], "還沒到 12 秒");
  await room.tick(4500);
  assert.equal(s.toasts().filter(t => /畫板載入失敗/.test(t)).length, 1);
  assert.equal(s.run("S.phase"), "active");
  release();
  await room.tick(4500);
  assert.match(s.text(), /畫電路/);
});

test("2-4 課程裡的畫板題還沒載到畫板：整節課照樣進得去，那一頁先顯示載入中，載好自己換上", async () => {
  const room = classroom({ lesson: 7012, page: "r12-draw" });
  let release;
  const s = await openStudent({ room, seat: 2, before: e => { release = stall(e, /js\/sketch-api\.js/); } });
  assert.equal(s.run("S.phase"), "active");
  assert.match(s.text(), /畫板載入中/);
  assert.doesNotMatch(s.text(), /打開畫板手寫或加照片/);
  const first = s.run("LESSONS[7012].pages[0].id");
  room.setPage(first, { open: true });
  await room.tick(1500);
  assert.doesNotMatch(s.text(), /畫板載入中/, "別頁不受影響");
  room.setPage("r12-draw", { open: true });
  await room.tick(1500);
  assert.match(s.text(), /畫板載入中/);
  release();
  await s.flush();
  assert.match(s.text(), /打開畫板手寫或加照片/);
  assert.doesNotMatch(s.text(), /畫板載入中/);
});

test("2-4 動態加上的畫板樣式排在學生頁風格之前，和原本寫在網頁裡的順序一樣", async () => {
  const s = await openStudent({
    room: classroom({ lesson: 801, page: "e1-0" }), seat: 1,
    before(e) { const l = e.document.createElement("link"); l.rel = "stylesheet"; l.href = "css/student-notebook.css?v=test"; e.document.head.appendChild(l); }
  });
  const order = s.$$("link").filter(l => l.rel === "stylesheet").map(l => l.href.replace(/^.*\/css\//, "css/").replace(/\?.*$/, ""));
  assert.deepEqual(order, ["css/sketch.css", "css/student-notebook.css"]);
  assert.match(s.$$("link")[0].href, /\?v=test$/, "帶著和其他檔一樣的版本號");
  // 網頁裡的順序：精簡樣式 → 學生頁風格
  const html = read("index.html");
  assert.ok(html.indexOf("css/style-student.css?v=") > 0 && html.indexOf("css/style-student.css?v=") < html.indexOf("css/student-notebook.css?v="));
});

test("2-4 老師頁一開始就有畫板工具，不會再走學生頁那一套載入", async () => {
  const t = await openTeacher({ room: classroom({ lesson: 801, page: "e1-0" }) });
  assert.equal(t.run("CourseLoader.sketchReady()"), true);
  assert.equal(await t.run("CourseLoader.ensureSketch()"), true);
  assert.ok(!t.scripts.includes("js/sketch.js"), "老師頁沒有、也不需要學生的畫板本體");
  assert.deepEqual(t.styles, []);
});

/* ---------- 2-4 學生頁的精簡樣式 ---------- */
test("2-4 css/style-student.css 是從 css/style.css 產生的最新版", () => {
  assert.equal(read("css/style-student.css"), require("../tools/build-student-css.cjs")(), "改了 css/style.css 之後請執行 node tools/build-student-css.cjs");
});

test("2-4 學生頁載精簡樣式，老師頁照舊載整份", () => {
  assert.match(read("index.html"), /<link rel="stylesheet" href="css\/style-student\.css\?v=/);
  assert.doesNotMatch(read("index.html"), /css\/style\.css/);
  assert.match(read("teacher.html"), /<link rel="stylesheet" href="css\/style\.css\?v=/);
  assert.doesNotMatch(read("teacher.html"), /style-student/);
});

test("2-4 精簡樣式只少了投影與控制台專用的規則：其他每一條都還在，順序也沒變", () => {
  const { needsTeacherClass } = require("../tools/build-student-css.cjs");
  const flat = css => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
  const full = flat(read("css/style.css")), slim = flat(read("css/style-student.css"));
  assert.ok(slim.length < full.length * 0.6, "應該少掉四成以上");
  // 精簡版的每一條規則（最內層的 選擇器 { 宣告 }）都照原來的順序出現在完整版裡
  const rules = css => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => m[1].trim() + "{" + m[2].trim() + "}");
  const fullRules = rules(full); let at = 0;
  for (const rule of rules(slim)) {
    const found = fullRules.indexOf(rule, at);
    assert.ok(found >= 0, "完整版裡找不到（或順序不對）：" + rule.slice(0, 80));
    at = found + 1;
  }
  // 拿掉的每一條，選擇器的每一段都碰到投影／控制台專用的 class；@keyframes 只拿掉沒人用的
  const keptSet = new Set(rules(slim));
  for (const rule of fullRules) {
    if (keptSet.has(rule)) continue;
    const sel = rule.slice(0, rule.indexOf("{"));
    if (/^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/.test(sel)) continue;   // @keyframes 裡面的影格
    assert.ok(sel.split(/,(?![^(]*\))/).every(needsTeacherClass), "不該拿掉：" + rule.slice(0, 80));
    // 另外用最笨的方法再看一次：把 :not(…) 整段挖掉之後，還看得到投影／控制台的 class 名稱
    assert.match(sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ""), /\.(screen|sc|sc-|vg-|t-[a-z])/, "不該拿掉：" + rule.slice(0, 80));
  }
  // 「不是投影才生效」的規則學生頁用得到，要留著
  assert.equal(needsTeacherClass("body:not(.screen) .activity-guide"), false);
  assert.equal(needsTeacherClass("body.screen .sc:not(.sc-cover)"), true);
  assert.equal(needsTeacherClass(".wsq-tag.t-W"), false);
  assert.equal(needsTeacherClass(".card:not(:is(.sc-x, .t-wrap)) b"), false);
  const notScreen = [...full.matchAll(/body:not\(\.screen\)[^{]*\{/g)].map(m => m[0]);
  assert.ok(notScreen.length >= 5);
  for (const rule of notScreen) assert.ok(slim.includes(rule), "被拿掉了：" + rule);
  // 學生頁真的會用到的：WSQ 標籤的 .t-W／.t-S／.t-Q 不是控制台的 class
  for (const keep of [".wsq-tag.t-W", ".wsq-tag.t-S", ".wsq-tag.t-Q", ".toast", ".btn", "--font:"]) assert.ok(slim.includes(keep), keep);
  for (const gone of [".sc-memo {", ".screen .activity-guide {", ".t-wrap", ".vg-gwall {"]) assert.ok(full.includes(gone) && !slim.includes(gone), gone);
  // 留下來的規則用到的動畫都還在
  for (const [, name] of slim.matchAll(/animation(?:-name)?:\s*([a-zA-Z][\w-]*)/g)) if (!/^(none|inherit|initial|unset)$/.test(name)) assert.ok(new RegExp("@keyframes " + name + "\\b").test(slim), "@keyframes " + name);
});

test("2-4 學生頁不會畫出被精簡樣式拿掉的 class（每門課挑一節，各頁都看）", async () => {
  const { TEACHER_CLASS } = require("../tools/build-student-css.cjs");
  for (const lesson of [1, 11, 801, 804, 7012, 8101]) {
    const room = classroom({ lesson }), s = await openStudent({ room, seat: 1 });
    for (const id of s.run(`LESSONS[${lesson}].pages.map(p => p.id)`)) {
      for (const open of [true, false]) {
        room.setPage(id, { open });
        await room.tick(1500);
        const html = s.document.documentElement.outerHTML;
        for (const [, cls] of html.matchAll(/class="([^"]*)"/g)) for (const c of cls.split(/\s+/).filter(Boolean))
          assert.ok(!TEACHER_CLASS.test("." + c), `第 ${lesson} 節 ${id}：學生頁出現 ${c}，它的樣式被精簡版拿掉了`);
      }
    }
  }
});

/* ---------- 2-3 能源課學生端的照片 ---------- */
test("2-3 各節教材檔裡的圖片寬高和實際的檔案一致", () => {
  const build = require("../tools/build-img-sizes.cjs");
  const files = build();
  assert.ok(Object.keys(files).length >= 4);
  for (const [file, text] of Object.entries(files)) assert.equal(read(file), text, file + "：換了圖或加了圖之後請執行 node tools/build-img-sizes.cjs");
  assert.deepEqual(build.webpSize(path.join(ROOT, "img/energy/l4/part1-frame.webp")), [800, 450]);
  assert.deepEqual(build.webpSize(path.join(ROOT, "img/energy/l5/blade-length.webp")), [870, 1050]);
});

test("2-3 學生平板的照片帶寬高、捲到附近才載；投影的照片照原樣", async () => {
  const room = classroom({ lesson: 804 }), s = await openStudent({ room, seat: 1 });
  const lessonPages = s.run('LESSONS[804].pages.filter(p => p.type === "lesson").map(p => p.id)');
  let seen = 0;
  for (const id of lessonPages) {
    room.setPage(id, { open: true });
    await room.tick(1500);
    const cards = s.run(`pageById(804, ${JSON.stringify(id)}).cards.length`);
    for (let step = 0; step < cards; step++) {
      room.setPage(id, { open: true, step });
      await room.tick(1500);
      for (const img of s.$$("#app img")) {
        const src = img.getAttribute("src");
        if (!/^img\/energy\/l4\//.test(src)) continue;
        seen++;
        const [w, h] = require("../tools/build-img-sizes.cjs").webpSize(path.join(ROOT, src));
        assert.deepEqual([img.getAttribute("width"), img.getAttribute("height")], [String(w), String(h)], src);
        assert.equal(img.getAttribute("loading"), "lazy", src);
      }
    }
  }
  assert.ok(seen >= 5, "學生畫面上至少看得到幾張第 4 節的照片（實際 " + seen + "）");
  // 投影：同一批照片不加寬高（版面是固定的，加了會照寬高畫）
  const screen = await openTeacher({ room, mode: "screen" });
  for (const img of screen.$$("img")) assert.equal(img.getAttribute("width"), null, img.getAttribute("src"));
});

test("2-3 組裝闖關的步驟照片也帶寬高；沒登記的圖不會多出空的屬性", async () => {
  const s = await openStudent({ room: classroom({ lesson: 804, page: "e4-build" }), seat: 1 });
  const img = s.$("#app img.as-img");
  assert.ok(img, "組裝闖關第一步有照片");
  assert.match(img.getAttribute("width"), /^\d+$/);
  assert.match(img.getAttribute("height"), /^\d+$/);
  assert.equal(s.run('imgSize("img/沒有這張.webp")'), "");
  assert.equal(s.run('imgSize("img/energy/l4/part1-frame.webp")'), ' width="800" height="450"');
});

test("2-3 第 5 節美工刀安全圖：學生端帶寬高並延後載入，投影照原樣", async () => {
  const s = await openStudent({ room: classroom({ lesson: 805 }), seat: 1 });
  const student = s.run("e5Safety(true)"), screen = s.run("e5Safety()");
  assert.equal((student.match(/<img /g) || []).length, 2);
  assert.equal((student.match(/ width="1400" height="990" loading="lazy" decoding="async"/g) || []).length, 2);
  assert.doesNotMatch(screen, /width=|loading=/);
});

test("2-3 講解卡學生端的每一張圖（照片、相簿）都帶寬高並延後載入", () => {
  const src = read("js/tools/lesson.js");
  const imgs = src.match(/<img class="ls-s-img"[^>]*>/g) || [];
  assert.equal(imgs.length, 2, "照片卡與相簿卡各一處");
  for (const tag of imgs) assert.match(tag, /\$\{imgSize\((?:c|it)\.src\)\} loading="lazy" decoding="async"/, tag);
});

test("2-3 帶了寬高的圖，樣式都有 height: auto（不然會照屬性的高度畫，圖被拉長）", () => {
  assert.match(read("js/tools/lesson.js"), /\.ls-s-img \{ width: 100%; height: auto;/);
  assert.match(read("js/tools/assembly.js"), /\.as-img \{ width: 100%; height: auto;/);
  assert.match(read("js/courses/g8-energy-l4.js"), /\.e4-s > img \{ width: 100%; height: auto;/);
  assert.match(read("js/courses/g8-energy-l4.js"), /\.ls-s \.e4-strip img \{ height: auto; \}/);
  assert.match(read("js/courses/g8-energy-l4.js"), /\.e4-pic img \{ width: 100%; height: 100%;/, "大照片本來就指定了高度");
  assert.match(read("js/courses/g8-energy-l5.js"), /\.ls-s \.e5-kf img \{ max-height: none; height: auto; \}/);
});

/* ---------- 2-5 預覽用的假資料檔 ---------- */
test("2-5 老師頁的正式網站不下載 js/sketch-demo.js；作品牆要用的規則在 js/sketch-rules.js", async () => {
  assert.ok(!pageScripts("teacher.html").includes("js/sketch-demo.js"));
  assert.ok(pageScripts("teacher.html").includes("js/sketch-rules.js"));
  assert.match(read("teacher.html"), /location\.hostname\)\) document\.write\('<script src="js\/sketch-demo\.js/, "只在本機示範模式寫出來");
  const room = classroom({ lesson: 801, page: "e1-0", state: { sketch: "sk-1", pages: { "sk-1": { open: true, title: "畫電路", prompt: "畫出來" } } } });
  room.answer("p2", "sk-1", { text: "我的電路", sk: null }, { sent: true });
  for (const mode of ["console", "screen"]) {
    const t = await openTeacher({ room, mode });
    assert.equal(t.run("typeof SKDEMO"), "undefined", mode);
    assert.equal(t.run("typeof SKRULES.rules.missing"), "function", mode);
    assert.match(t.text(), /畫電路/, mode + "：沒有假資料檔，臨時畫板照樣畫得出來");
  }
});

test("2-5 預覽頁先載規則再載假資料；假資料檔照舊把規則轉出去（舊的寫法不用改）", () => {
  const list = pageScripts("sketch-preview.html");
  assert.ok(list.indexOf("js/sketch-rules.js") >= 0 && list.indexOf("js/sketch-rules.js") < list.indexOf("js/sketch-demo.js"));
  const rules = require("../js/sketch-rules.js"), demo = require("../js/sketch-demo.js");
  assert.equal(demo.rules, rules.rules);
  assert.equal(demo.SIZES, rules.SIZES);
  assert.equal(demo.fit, rules.fit);
  assert.equal(demo.CLOSED_MSG, rules.CLOSED_MSG);
});
