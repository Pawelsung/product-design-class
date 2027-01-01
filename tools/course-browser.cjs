// 執行 node tools/course-browser.cjs [舊版目錄]（先 npm ci，還要有本機的 Chrome）。只供應測試頁、程式和樣式，封鎖外部連線。
const { launch } = require("./helpers/playwright.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const { gzipSync } = require("node:zlib");
const ROOT = path.resolve(__dirname, "..");
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://course.localhost");
  const old = url.pathname.startsWith("/old/");
  const file = url.pathname.replace(/^\/(old\/)?/, "");
  if (!/^(index\.html|teacher\.html|try\.html|try-student\.html|sw\.js|js\/[\w./-]+\.js|css\/[\w-]+\.css)$/.test(file) ||
      file.includes("..") || file.includes("private") || (old && !process.argv[2])) return res.writeHead(404).end();
  const target = path.join(old && !file.endsWith(".css") ? process.argv[2] : ROOT, file);
  if (!fs.existsSync(target)) return res.writeHead(404).end();
  const type = file.endsWith(".js") ? "application/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
  res.writeHead(200, { "Content-Type": type + ";charset=utf-8", "Content-Encoding": "gzip" });
  res.end(gzipSync(fs.readFileSync(target)));
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://course.localhost:" + server.address().port;
  const browser = await launch({ args: ["--host-resolver-rules=MAP course.localhost 127.0.0.1, MAP * ~NOTFOUND"] });
  try {
    for (const entry of ["index.html", "teacher.html", "try.html", "try-student.html"]) {
      const ctx = await browser.newContext();
      await ctx.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await ctx.newPage(), errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(origin + "/" + entry);
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      assert.equal(await page.evaluate(() => CourseLoader.ensure(804)), true);
      if (entry === "teacher.html") {
        const download = page.waitForEvent("download", { timeout: 5000 });
        await page.evaluate(() => {
          const p = pageById(804, "e4-build");
          downloadCSV("", { session: { lesson: 804, code: "1234" },
            responses: [{ page: p.id, owner: "g1", sent: { done: [p.steps[0].id] } }] });
        });
        assert.match(fs.readFileSync(await (await download).path(), "utf8"), /e4-build.*完成 1\//);
      }
      await page.waitForFunction(async () => {
        const urls = [location.href, ...Array.from(document.scripts, s => s.src).filter(Boolean)];
        return (await Promise.all(urls.map(url => caches.match(url)))).every(Boolean);
      }, null, { timeout: 8000 });
      await ctx.setOffline(true);
      await page.reload();
      assert.equal(await page.evaluate(() => CourseLoader.ensure(804)), true);
      assert.deepEqual(errors, []);
      console.log(entry, "offline PASS");
      await ctx.close();
      if (!process.argv[2] || entry.startsWith("try")) continue; // 舊版不一定有試上頁，不比速度
      const times = { old: [], current: [] };
      for (let i = 0; i < 5; i++) for (const version of i % 2 ? ["current","old"] : ["old","current"]) {
        const c = await browser.newContext({ serviceWorkers: "block" });
        await c.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
        const p = await c.newPage();
        const client = await c.newCDPSession(p);
        await client.send("Network.enable");
        await client.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 625000, uploadThroughput: 625000 });
        await p.goto(origin + (version === "old" ? "/old/" : "/") + entry);
        times[version].push(await p.evaluate(() => performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd));
        await c.close();
      }
      console.log(entry, "DOMContentLoaded ms", times);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => server.close());
