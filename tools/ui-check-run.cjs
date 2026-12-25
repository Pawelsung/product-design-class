/* 開發用：用無頭 Chrome 平行跑 tools/ui-check.js，一次檢查全部課程的投影、控制台、學生平板。
   只用本機示範模式的假資料，連線只放行本機和字型，不會連到正式資料庫。

   在專案根目錄執行（需要 playwright 或 playwright-core，和本機的 Chrome）：
     node tools/ui-check-run.cjs                                全部課、全部尺寸
     node tools/ui-check-run.cjs --lessons 801,802              只跑某幾堂
     node tools/ui-check-run.cjs --only e1- --sizes 1024x768    只跑某幾頁、某個尺寸
     node tools/ui-check-run.cjs --shot 801:e1-3:公布 --sizes 1366x768 --out 資料夾
                                                                把某個狀態截圖（課號:頁id:狀態名）
   有問題時每行一題：尺寸、畫面、課號、頁、類型、說明、出現的狀態。有問題的話結束碼是 1。
   學生畫面另外檢查「缺樣式」：學生頁載的是精簡過的 css/style-student.css（tools/build-student-css.cjs），
   畫面上如果出現了被它當成「投影、控制台專用」而拿掉的 class，那個 class 的樣式就不見了。 */
const fs = require("node:fs"), http = require("node:http"), path = require("node:path"), os = require("node:os");
const { chromium } = (() => { for (const m of ["playwright", "playwright-core"]) try { return require(m); } catch (e) {} throw new Error("找不到 playwright，請先安裝，或用 NODE_PATH 指到它的 node_modules"); })();
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1]; };
const root = path.resolve(__dirname, "..");
const SIZES = [["screen", 1920, 1080], ["screen", 1366, 768], ["screen", 1024, 768], ["console", 390, 844], ["student", 1366, 768]];
const sizes = SIZES.filter(([k, w, h]) => !arg("sizes") || arg("sizes").split(",").some(x => x === `${w}x${h}` || x === k || x === `${k}:${w}x${h}`));
const lessonsWanted = arg("lessons") && arg("lessons").split(",").map(Number), only = arg("only"), shot = arg("shot");

const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": (TYPES[path.extname(file)] || "application/octet-stream") + (/\.(html|js|css|svg|json)$/.test(file) ? ";charset=utf-8" : "") });
  fs.createReadStream(file).pipe(res);
});
const checker = fs.readFileSync(path.join(__dirname, "ui-check.js"), "utf8");
const { TEACHER_CLASS } = require("./build-student-css.cjs");
// 在學生頁裡記下畫面上出現過的每一個 class（包含一閃而過的）
const collectClasses = () => {
  const seen = window.__uiClasses = new Set();
  const add = el => { if (el.nodeType !== 1) return; for (const c of el.classList) seen.add(c); for (const d of el.querySelectorAll("[class]")) for (const c of d.classList) seen.add(c); };
  new MutationObserver(list => { for (const m of list) { if (m.type === "attributes") add(m.target); else m.addedNodes.forEach(add); } })
    .observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
};
const FONTS = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//;

async function open(browser, origin, [kind, w, h], lesson) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", hasTouch: kind !== "screen" });
  await ctx.route("**/*", r => { const u = r.request().url(); return u.startsWith(origin) || FONTS.test(u) ? r.continue() : r.abort(); });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(120000);
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(origin + "/teacher.html");
  await page.evaluate(checker);
  const ids = await page.evaluate(k => UICheck.prepare({ only: [k] }), lesson), s = ids[lesson];
  if (kind === "student") await page.addInitScript(collectClasses);
  await page.goto(origin + (kind === "student" ? `/index.html?c=${s.code}&seat=1` : `/teacher.html?s=${s.id}${kind === "screen" ? "&mode=screen" : ""}`));
  await page.waitForFunction(kind === "student" ? () => S.phase === "active" : () => T.session);
  await page.evaluate(checker);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, ids, errors };
}
(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const origin = "http://localhost:" + server.address().port;
  const browser = await chromium.launch({ channel: "chrome" });
  let ok = 0; const rows = [];
  try {
    if (shot) {
      const [lesson, pg, state] = shot.split(":"), out = arg("out", os.tmpdir());
      fs.mkdirSync(out, { recursive: true });
      for (const size of sizes.filter(x => x[0] !== "student")) {
        const { ctx, page, ids } = await open(browser, origin, size, +lesson);
        const issues = await page.evaluate(([ids, l, p, st]) => UICheck.show(ids, l, p, st), [ids, lesson, pg, state]);
        await page.evaluate(() => document.fonts.ready);
        const file = path.join(out, `${arg("name", pg + (state ? "-" + state.replace(/\s/g, "") : ""))}-${size[1]}x${size[2]}.png`);
        await page.screenshot({ path: file }); console.log(file, JSON.stringify(issues)); await ctx.close();
      }
      return;
    }
    const page = await browser.newPage(); await page.goto(origin + "/teacher.html");
    const all = await page.evaluate(() => Object.keys(LESSON_BUNDLE).map(Number)); await page.close();
    const jobs = sizes.flatMap(s => all.filter(l => !lessonsWanted || lessonsWanted.includes(l)).map(l => [s, l]));
    await Promise.all(Array.from({ length: Math.min(+arg("jobs", 6), jobs.length) }, async () => {
      for (let j; (j = jobs.shift());) {
        const [size, lesson] = j, name = `${size[1]}x${size[2]}`;
        try {
          const { ctx, page, errors } = await open(browser, origin, size, lesson);
          const r = await page.evaluate(async ([kind, opt, name]) => {
            const r = kind === "student" ? await UICheck.runStudent(opt) : await UICheck.runTeacher(kind, opt);
            return { ok: r.ok, rows: UICheck.summary(r, name) };
          }, [size[0], { only }, name]);
          ok += r.ok; rows.push(...r.rows);
          if (size[0] === "student") {
            const gone = (await page.evaluate(() => [...(window.__uiClasses || [])])).filter(c => TEACHER_CLASS.test("." + c));
            if (gone.length) rows.push({ size: name, where: size[0], lesson, page: "", type: "缺樣式", msg: "學生頁出現了 css/style-student.css 拿掉的 class：" + gone.sort().join("、") + "（改 tools/build-student-css.cjs 的規則，或換個 class 名稱）", states: [] });
          }
          [...new Set(errors)].forEach(m => rows.push({ size: name, where: size[0], lesson, page: "", type: "程式錯誤", msg: m, states: [] }));
          await ctx.close();
        } catch (e) { rows.push({ size: name, where: size[0], lesson, page: "", type: "跑不完", msg: e.message.split("\n")[0], states: [] }); }
      }
    }));
    rows.sort((a, b) => a.lesson - b.lesson || String(a.page).localeCompare(b.page) || a.size.localeCompare(b.size));
    rows.forEach(r => console.log([r.size, r.where, r.lesson, r.page, r.type, r.msg, r.states.slice(0, 4).join("、") + (r.states.length > 4 ? `…共 ${r.states.length} 個狀態` : "")].join("\t")));
    console.log(`通過 ${ok} 個畫面，問題 ${rows.length} 題`);
    if (rows.length) process.exitCode = 1;
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; server.close(); });
