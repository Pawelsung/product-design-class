/* 開發用：用無頭 Chrome 平行跑 tools/ui-check.js，一次檢查全部課程的投影、控制台、學生平板。
   只用本機示範模式的假資料，連線只放行本機和字型，不會連到正式資料庫。

   在專案根目錄執行（先 npm ci，還要有本機的 Chrome）：
     node tools/ui-check-run.cjs                                全部課、全部尺寸
     node tools/ui-check-run.cjs --lessons 801,802              只跑某幾堂
     node tools/ui-check-run.cjs --only e1- --sizes 1024x768    只跑某幾頁、某個尺寸
     node tools/ui-check-run.cjs --shot 801:e1-3:公布 --sizes 1366x768 --out 資料夾
                                                                把某個狀態截圖（課號:頁id:狀態名；
                                                                會輪播的頁可以再加「:第幾批」，例如 8103:kl3-check:公布:2）
     node tools/ui-check-run.cjs --known tools/ui-check-known.json
                                                                對照已知清單：清單上的照印但不算失敗，新出現的才算；
                                                                清單有、這次沒出現的會提醒「已修好，請從清單刪掉」
     （再加 --update-known）                                      另外印出建議的新清單（不會寫檔，自己看過再貼進去）
   有問題時每行一題：尺寸、畫面、課號、頁、類型、說明、出現的狀態。有問題的話結束碼是 1
   （有給 --known 時，只有清單以外的問題才算）。
   網路字型沒載到的那一堂會重跑一次；還是沒有，就把它的版面問題另外列出來（不算新出現），結束碼是 2：
   那不是畫面改壞了，等字型的網站恢復再跑一次。同時有真的新問題時，結束碼還是 1。
   學生畫面另外檢查「缺樣式」：學生頁載的是精簡過的 css/style-student.css（tools/build-student-css.cjs），
   畫面上如果出現了被它當成「投影、控制台專用」而拿掉的 class，那個 class 的樣式就不見了。 */
const fs = require("node:fs"), http = require("node:http"), path = require("node:path"), os = require("node:os");
const { launch } = require("./helpers/playwright.cjs");
const { checkKnown, compare, suggest } = require("./helpers/ui-known.cjs");
const { fontTrouble, splitByFont } = require("./helpers/ui-fonts.cjs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1]; };
const root = path.resolve(__dirname, "..");
const SIZES = [["screen", 1920, 1080], ["screen", 1366, 768], ["screen", 1024, 768], ["console", 390, 844], ["student", 1366, 768]];
const sizes = SIZES.filter(([k, w, h]) => !arg("sizes") || arg("sizes").split(",").some(x => x === `${w}x${h}` || x === k || x === `${k}:${w}x${h}`));
const lessonsWanted = arg("lessons") && arg("lessons").split(",").map(Number), only = arg("only"), shot = arg("shot");
// 清單寫錯（或檔名打錯）在開瀏覽器之前就停
const knownFile = arg("known"), knownList = knownFile ? checkKnown(JSON.parse(fs.readFileSync(knownFile, "utf8"))) : null;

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
/* 示範作答用 Math.random 編。換成固定種子的亂數：序列一直變、但每次執行都一樣，題目才不會這次有、下次沒有。
   不能回傳固定值：示範模式的課堂代碼會重抽到不重複為止。每次換頁都從頭來。 */
const seedRandom = () => {
  let a = 20261225;
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
};
const FONTS = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//;

async function open(browser, origin, [kind, w, h], lesson) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", hasTouch: kind !== "screen" });
  await ctx.route("**/*", r => { const u = r.request().url(); return u.startsWith(origin) || FONTS.test(u) ? r.continue() : r.abort(); });
  await ctx.addInitScript(seedRandom);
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
  const browser = await launch();
  let ok = 0; const found = [], fontless = [];
  try {
    if (shot) {
      const [lesson, pg, state, batch] = shot.split(":"), out = arg("out", os.tmpdir());
      fs.mkdirSync(out, { recursive: true });
      for (const size of sizes.filter(x => x[0] !== "student")) {
        const { ctx, page, ids } = await open(browser, origin, size, +lesson);
        const issues = await page.evaluate(([ids, l, p, st, n]) => UICheck.show(ids, l, p, st, n), [ids, lesson, pg, state, +batch || 0]);
        await page.evaluate(() => document.fonts.ready);
        const file = path.join(out, `${arg("name", pg + (state ? "-" + state.replace(/\s/g, "") : "") + (batch ? "-" + batch : ""))}-${size[1]}x${size[2]}.png`);
        await page.screenshot({ path: file }); console.log(file, JSON.stringify(issues));
        const missing = await page.evaluate(fontTrouble); if (missing.length) console.log("  這張圖的字型沒載到（" + missing.join("、") + "），用的是備用字型");
        await ctx.close();
      }
      return;
    }
    const page = await browser.newPage(); await page.goto(origin + "/teacher.html");
    const all = await page.evaluate(() => Object.keys(LESSON_BUNDLE).map(Number)); await page.close();
    const lines = list => list.forEach(r => console.log([r.size, r.where, r.lesson, r.page, r.type, r.msg, r.states.slice(0, 4).join("、") + (r.states.length > 4 ? `…共 ${r.states.length} 個狀態` : "")].join("\t")));
    const jobs = sizes.flatMap(s => all.filter(l => !lessonsWanted || lessonsWanted.includes(l)).map(l => [s, l]));
    const ran = { runs: jobs.map(([[where, w, h], lesson]) => ({ where, size: `${w}x${h}`, lesson })), only };
    await Promise.all(Array.from({ length: Math.min(+arg("jobs", 6), jobs.length) }, async () => {
      for (let j; (j = jobs.shift());) {
        const [size, lesson, again] = j, name = `${size[1]}x${size[2]}`, rows = [];
        let passed = 0, missing = [];
        try {
          const { ctx, page, errors } = await open(browser, origin, size, lesson);
          // 一開始就沒有字型的，第一次不必跑完
          if (!again && (missing = await page.evaluate(fontTrouble)).length) { await ctx.close(); jobs.push([size, lesson, true]); continue; }
          const r = await page.evaluate(async ([kind, opt, name]) => {
            const r = kind === "student" ? await UICheck.runStudent(opt) : await UICheck.runTeacher(kind, opt);
            return { ok: r.ok, rows: UICheck.summary(r, name) };
          }, [size[0], { only }, name]);
          passed = r.ok; rows.push(...r.rows);
          if (size[0] === "student") {
            const gone = (await page.evaluate(() => [...(window.__uiClasses || [])])).filter(c => TEACHER_CLASS.test("." + c));
            if (gone.length) rows.push({ size: name, where: size[0], lesson, page: "", type: "缺樣式", msg: "學生頁出現了 css/style-student.css 拿掉的 class：" + gone.sort().join("、") + "（改 tools/build-student-css.cjs 的規則，或換個 class 名稱）", states: [] });
          }
          [...new Set(errors)].forEach(m => rows.push({ size: name, where: size[0], lesson, page: "", type: "程式錯誤", msg: m, states: [] }));
          missing = await page.evaluate(fontTrouble); // 字型是用到那個字才抓，換頁途中也可能沒抓到
          await ctx.close();
        } catch (e) { rows.push({ size: name, where: size[0], lesson, page: "", type: "跑不完", msg: e.message.split("\n")[0], states: [] }); }
        if (missing.length && !again) { jobs.push([size, lesson, true]); continue; } // 這一次的結果不要，整堂重跑
        if (missing.length) fontless.push({ where: size[0], size: name, lesson, missing });
        ok += passed; found.push(...rows);
      }
    }));
    const { sure: rows, unsure } = splitByFont(found, fontless);
    ran.runs = ran.runs.filter(r => !fontless.some(f => f.where === r.where && f.size === r.size && f.lesson === r.lesson));
    [rows, unsure].forEach(list => list.sort((a, b) => a.lesson - b.lesson || String(a.page).localeCompare(b.page) || a.size.localeCompare(b.size)));
    if (knownList) {
      const { fresh, known, fixed, smaller } = compare(rows, knownList, ran);
      if (known.length) { console.log(`── 已知的 ${known.length} 題（列在 ${knownFile}，不算失敗）`); lines(known); }
      if (fixed.length) { console.log(`── 已修好的 ${fixed.length} 題，請從 ${knownFile} 刪掉`); fixed.forEach(k => console.log([k.size, k.where, k.lesson, k.page, k.type, k.key].join("\t"))); }
      if (fresh.length) { console.log(`── 新出現的 ${fresh.length} 題${smaller.length ? `（其中 ${smaller.length} 題是清單上的小字變得更小了）` : ""}`); lines(fresh); }
      console.log(`通過 ${ok} 個畫面，問題 ${rows.length} 題：新出現 ${fresh.length} 題、已知 ${known.length} 題`);
      if (fresh.length) process.exitCode = 1;
      // 課號或尺寸打錯會一個畫面都沒跑，不能當成通過
      if (!ok && !found.length) { console.log("一個畫面都沒有檢查到，請看 --lessons、--only、--sizes 有沒有打錯"); process.exitCode = 1; }
    } else {
      lines(rows);
      console.log(`通過 ${ok} 個畫面，問題 ${rows.length} 題`);
      if (rows.length) process.exitCode = 1;
    }
    if (fontless.length) {
      console.log(`── 字型沒載到：${fontless.length} 堂用的是備用字型，重跑一次還是一樣，這幾堂的重疊、超出、切字結果不可靠`);
      fontless.forEach(f => console.log([f.size, f.where, f.lesson, "沒載到 " + f.missing.join("、")].join("\t")));
      if (unsure.length) { console.log(`── 這幾堂量到的 ${unsure.length} 題（不算新出現，等字型載得到再看）`); lines(unsure); }
      console.log("字型的網站連不上，不是畫面改壞了。請晚一點重跑一次");
      process.exitCode = process.exitCode || 2;
    }
    if (process.argv.includes("--update-known")) {
      console.log("── 建議的已知清單（沒有寫進檔案；程式錯誤、跑不完、缺樣式、錯誤不能列入）");
      console.log("[\n" + suggest(rows, knownList || [], ran).map(k => "  " + JSON.stringify(k)).join(",\n") + "\n]");
    }
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; server.close(); });
