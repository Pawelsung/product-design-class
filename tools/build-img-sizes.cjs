// 把每一節教材用到的照片寬高寫進那一節的教材檔（js/courses/g8-energy-lN.js 最前面的 registerImgSizes({...})）。
// 學生頁的 <img> 帶上寬高，瀏覽器在圖還沒載進來時就先留好位置，下面的字和按鈕不會被擠開。
// 換了圖、加了圖之後執行 node tools/build-img-sizes.cjs；tests/loading.test.cjs 會檢查有沒有跟上。
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const OPEN = "/* ↓ 圖片寬高：node tools/build-img-sizes.cjs 依資料夾裡的檔案產生，請勿手改 */";
const CLOSE = "/* ↑ 圖片寬高 */";

/* 讀 WebP 檔頭的寬高（三種編碼：VP8 有損、VP8L 無損、VP8X 延伸格式） */
function webpSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP") throw new Error(file + " 不是 WebP");
  const kind = b.toString("latin1", 12, 16);
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1]; }
  if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  throw new Error(file + "：看不懂的 WebP 編碼 " + kind);
}
/* 每一節：[教材檔, 圖片資料夾]。資料夾 img/energy/lN/ 對到 js/courses/g8-energy-lN.js */
function lessons() {
  const dir = path.join(root, "img/energy");
  return fs.readdirSync(dir).filter(name => /^l\d+$/.test(name)).sort()
    .map(name => ["js/courses/g8-energy-" + name + ".js", "img/energy/" + name])
    .filter(([file]) => fs.existsSync(path.join(root, file)));
}
function block(imgDir) {
  const names = fs.readdirSync(path.join(root, imgDir)).filter(name => name.endsWith(".webp")).sort();
  const map = names.map(name => JSON.stringify(imgDir + "/" + name) + ":" + JSON.stringify(webpSize(path.join(root, imgDir, name))));
  return OPEN + "\nregisterImgSizes({" + map.join(",") + "});\n" + CLOSE + "\n";
}
/* 回傳 { 教材檔: 應該有的內容 } */
function build() {
  const out = {};
  for (const [file, imgDir] of lessons()) {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    const at = src.indexOf(OPEN), end = src.indexOf(CLOSE);
    const body = at >= 0 && end > at ? src.slice(0, at) + src.slice(end + CLOSE.length).replace(/^\n/, "") : src;
    // 放在最前面：教材檔一載入就會把學生畫面的 HTML 組好，那時候就要查得到寬高
    out[file] = block(imgDir) + body;
  }
  return out;
}
if (require.main === module) for (const [file, text] of Object.entries(build())) fs.writeFileSync(path.join(root, file), text);
module.exports = build;
module.exports.webpSize = webpSize;
