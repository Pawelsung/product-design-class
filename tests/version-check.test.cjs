// 版本號檢查（tools/check-version.sh、tools/bump-version.sh）。
// sw.js 把帶 ?v= 的本站檔案當成「內容不會變」，快取到就不再問伺服器；
// 所以每一張寫了 ?v=YYYYMMDD-n 的網頁都要一起換版本號，漏掉的那一頁會永遠用舊檔。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const VER = /v=\d{8}-\d+/g;
const hasVer = s => /v=\d{8}-\d+/.test(s);
const VENDOR = /^(karel\/pyodide|karel\/codemirror|karel\/lucide-static|js\/vendor)\//;
const read = f => fs.readFileSync(path.join(root, f), "utf8");

// 清單寫在 tools/pages.sh，兩支腳本共用
const listed = read("tools/pages.sh").match(/^pages=\(([^)]*)\)/m)[1].trim().split(/\s+/);

// 專案裡自己寫的網頁（不含第三方、不含被 Git 忽略的資料夾）
function ownPages() {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", "*.html"], { cwd: root, encoding: "utf8" });
  return out.split("\n").filter(f => f && !VENDOR.test(f) && fs.existsSync(path.join(root, f)));
}

test("兩支腳本都讀同一份網頁清單", () => {
  for (const f of ["tools/bump-version.sh", "tools/check-version.sh"]) assert.match(read(f), /source tools\/pages\.sh/, f);
  for (const p of ["index.html", "teacher.html", "try.html", "try-student.html", "hw.html", "karel/index.html", "karel/notes.html"]) assert.ok(listed.includes(p), p + " 要在清單裡");
  for (const p of listed) assert.ok(fs.existsSync(path.join(root, p)), "清單裡的 " + p + " 不存在");
});

test("寫了 ?v=YYYYMMDD-n 的網頁都在清單裡", () => {
  const stray = ownPages().filter(f => !listed.includes(f) && hasVer(read(f)));
  assert.deepEqual(stray, []);
});

test("清單裡的網頁用同一個版本號", () => {
  const seen = new Set();
  for (const p of listed) for (const v of read(p).match(VER) || []) seen.add(v);
  assert.equal(seen.size, 1, "版本號不一致：" + [...seen].join("、") + "（執行 bash tools/bump-version.sh）");
});

test("第三方檔案的網址不帶會被 bump 改掉的版本號", () => {
  for (const p of ownPages()) {
    const re = /(?:src|href)="([^"?#]+)\?v=\d{8}-\d+"/g;
    let m;
    while ((m = re.exec(read(p)))) {
      const rel = path.relative(root, path.join(root, path.dirname(p), m[1])).split(path.sep).join("/");
      assert.ok(!VENDOR.test(rel), p + "：" + rel + " 是固定版本的第三方檔，不要加 ?v=");
    }
  }
});

// ---- 在暫存的 Git 倉庫裡實際跑腳本 ----
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const write = (dir, f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
const check = (dir, ...a) => spawnSync("bash", ["tools/check-version.sh", ...a], { cwd: dir, encoding: "utf8" });
const bump = dir => spawnSync("bash", ["tools/bump-version.sh"], { cwd: dir, encoding: "utf8" });

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdc-ver-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const f of ["tools/pages.sh", "tools/bump-version.sh", "tools/check-version.sh"]) write(dir, f, read(f));
  const v = "v=20260101-1";
  write(dir, "index.html", `<link rel="stylesheet" href="css/style.css?${v}"><script src="js/common.js?${v}"></script>`);
  write(dir, "teacher.html", `<link rel="stylesheet" href="css/style.css?${v}"><script src="js/vendor/qr.min.js"></script>`);
  write(dir, "karel/notes.html", `<link rel="stylesheet" href="../css/style.css?${v}"><link rel="stylesheet" href="notes.css">`);
  // 清單裡其他的網頁（例如 try.html）也要有，不然 bump 會因為找不到檔案失敗；以後清單變長不用改這裡
  for (const p of listed) if (!fs.existsSync(path.join(dir, p))) write(dir, p, `<script src="js/common.js?${v}"></script>`);
  write(dir, "karel/index.html", `<script src="./app.js?${v}"></script>`);
  write(dir, "karel/app.js", "1");
  write(dir, "karel/codemirror/demo.html", `<script src="x.js?${v}"></script>`);
  write(dir, "css/style.css", "a{}");
  write(dir, "js/common.js", "1");
  write(dir, "js/vendor/qr.min.js", "1");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "test@example.invalid");
  git(dir, "config", "user.name", "test");
  git(dir, "config", "commit.gpgsign", "false");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "base");
  git(dir, "checkout", "-q", "-b", "work");
  return dir;
}
const commit = (dir, msg) => { git(dir, "add", "."); git(dir, "commit", "-q", "-m", msg); };

test("check：沒有改動時通過，第三方資料夾裡的網頁不算", t => {
  const dir = repo(t);
  assert.equal(check(dir).status, 0);
  assert.equal(check(dir, "main").status, 0);
});

test("check：karel/notes.html 停在舊版本號會被擋下", t => {
  const dir = repo(t);
  for (const p of listed) if (p !== "karel/notes.html") write(dir, p, fs.readFileSync(path.join(dir, p), "utf8").replace(VER, "v=20260102-1"));
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /不一致/);
});

test("check：清單外的網頁寫了版本號會被擋下", t => {
  const dir = repo(t);
  write(dir, "extra.html", `<script src="js/common.js?v=20260101-1"></script>`);
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /extra\.html/);
});

test("check：改了 css 沒換版本號會被擋下，執行 bump 之後通過", t => {
  const dir = repo(t);
  write(dir, "css/style.css", "a{color:red}");
  git(dir, "add", ".");
  assert.equal(check(dir).status, 1, "pre-commit 模式");
  git(dir, "commit", "-q", "-m", "css");
  const r = check(dir, "main");
  assert.equal(r.status, 1, "PR 模式");
  assert.match(r.stderr, /css\/style\.css/);

  assert.equal(bump(dir).status, 0);
  const seen = new Set();
  for (const p of listed) for (const v of fs.readFileSync(path.join(dir, p), "utf8").match(VER)) seen.add(v);
  assert.equal(seen.size, 1, "清單裡每一張網頁都要換成同一個版本號");
  assert.ok(!seen.has("v=20260101-1"));
  assert.match(fs.readFileSync(path.join(dir, "karel/codemirror/demo.html"), "utf8"), /v=20260101-1/, "第三方資料夾不改");
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith(".bak")), []);
  assert.ok(!fs.existsSync(path.join(dir, "karel/notes.html.bak")));
  git(dir, "add", ".");
  assert.equal(check(dir).status, 0, "pre-commit 模式");
  git(dir, "commit", "-q", "-m", "bump");
  assert.equal(check(dir, "main").status, 0, "PR 模式");
});

test("check：只在網頁多寫一行舊版本號不算更新", t => {
  const dir = repo(t);
  write(dir, "js/common.js", "2");
  write(dir, "js/new.js", "1");
  write(dir, "index.html", fs.readFileSync(path.join(dir, "index.html"), "utf8") + `<script src="js/new.js?v=20260101-1"></script>`);
  commit(dir, "new script");
  assert.equal(check(dir, "main").status, 1);
});

test("check：只改第三方檔（js/vendor、karel/codemirror）不必換版本號", t => {
  const dir = repo(t);
  write(dir, "js/vendor/qr.min.js", "2");
  write(dir, "karel/codemirror/demo.html", "2");
  commit(dir, "vendor");
  assert.equal(check(dir, "main").status, 0);
});

test("check：改了 Karel Lab 或講義的檔案也要換版本號（它們也帶 ?v=，沒換的話學生會一直用舊的）", t => {
  const dir = repo(t);
  write(dir, "karel/app.js", "2");
  commit(dir, "karel");
  const r = check(dir, "main");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /karel\/app\.js/);
  assert.equal(bump(dir).status, 0);
  commit(dir, "bump");
  assert.equal(check(dir, "main").status, 0);
});

test("karel/index.html：Lab 自己的檔案都帶版本號，第三方檔不帶", () => {
  // js/tools/karel.js 從這一頁讀 ?v=，用同樣的網址先抓好；漏掉一支，那一支就會新舊混著用
  const urls = [...read("karel/index.html").matchAll(/(?:src|href)="([^"]+\.(?:js|css)[^"]*)"/g)].map(m => m[1]).filter(u => !/^https?:/.test(u));
  assert.ok(urls.length >= 5);
  for (const u of urls) assert.equal(hasVer(u), !/(pyodide|codemirror|lucide-static)\//.test(u), u);
});
