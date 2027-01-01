// 學生頁用的樣式 css/style-student.css：從 css/style.css 拿掉「只有投影、老師控制台才用得到」的規則。
// css/style.css 是唯一來源，老師頁照舊載整份；改了 css/style.css 之後執行 node tools/build-student-css.cjs。
//
// 拿掉的只有這一種：選擇器的每一段（逗號分開）都一定要碰到下面其中一個 class 才會生效。
//   .screen            投影時掛在 <body> 上（js/teacher.js）
//   .sc、.sc-…         投影畫面
//   .vg-…              投影的心聲牆
//   .t-小寫…           老師控制台（.t-wrap、.t-head…）。WSQ 標籤的 .t-W、.t-S、.t-Q 是大寫，學生頁也用，不算
// 寫在 :not(…) 裡面的不算（body:not(.screen) 是「不是投影才生效」，學生頁用得到）。
// 學生頁不會產生這些 class，所以拿掉以後學生頁的畫面不變。
// node tools/ui-check-run.cjs 跑學生畫面時會順便檢查：畫面上出現了這裡拿掉的 class 就回報「缺樣式」。
// 其餘規則、順序、@media 都原樣保留；沒有任何保留下來的規則用到的 @keyframes 也拿掉。註解不輸出。
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const SOURCE = "css/style.css", OUTPUT = "css/style-student.css";

/* 只在投影或老師控制台出現的 class */
const TEACHER_CLASS = /\.(?:screen|sc|sc-[\w-]+|vg-[\w-]+|t-[a-z][\w-]*)(?![\w-])/;

/* 跳過註解與字串，回傳位置 i 之後第一個不在裡面的位置 */
function skip(src, i) {
  if (src[i] === "/" && src[i + 1] === "*") { const end = src.indexOf("*/", i + 2); return end < 0 ? src.length : end + 2; }
  if (src[i] === '"' || src[i] === "'") {
    const q = src[i]; let j = i + 1;
    while (j < src.length && src[j] !== q) j += src[j] === "\\" ? 2 : 1;
    return j + 1;
  }
  return -1;
}
/* 把 [from, to) 切成一個一個區塊：{ prelude, body }（有大括號）或 { statement }（@import 那種以分號結尾的） */
function blocks(src, from, to) {
  const out = []; let i = from, start = from;
  while (i < to) {
    const next = skip(src, i);
    if (next >= 0) { i = next; continue; }
    if (src[i] === ";") { out.push({ statement: src.slice(start, i + 1) }); i++; start = i; continue; }
    if (src[i] === "{") {
      let depth = 1, j = i + 1;
      while (depth && j < to) {
        const n = skip(src, j);
        if (n >= 0) { j = n; continue; }
        if (src[j] === "{") depth++; else if (src[j] === "}") depth--;
        j++;
      }
      if (depth) throw new Error(SOURCE + "：大括號沒有成對");
      out.push({ prelude: src.slice(start, i), bodyFrom: i + 1, bodyTo: j - 1 });
      i = j; start = i; continue;
    }
    i++;
  }
  return out;
}
const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "");
const tidy = s => noComments(s).replace(/\s*\n\s*/g, " ").trim();
/* 以最外層的逗號切開選擇器（:is(a, b) 裡的逗號不算） */
function selectors(prelude) {
  const out = []; let depth = 0, cur = "";
  for (const ch of prelude) {
    if (ch === "(" || ch === "[") depth++; else if (ch === ")" || ch === "]") depth--;
    if (ch === "," && !depth) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/* 拿掉 :not(…) 整段（括號可以有好幾層）：body:not(.screen) 是「不是投影才生效」，學生頁正好用得到，不能因為裡面寫了 .screen 就當成投影專用 */
function withoutNot(selector) {
  let out = "", i = 0;
  while (i < selector.length) {
    if (selector.startsWith(":not(", i)) {
      let depth = 1, j = i + 5;
      while (depth && j < selector.length) { if (selector[j] === "(") depth++; else if (selector[j] === ")") depth--; j++; }
      i = j; continue;
    }
    out += selector[i++];
  }
  return out;
}
const needsTeacherClass = selector => TEACHER_CLASS.test(withoutNot(selector));
const teacherOnly = prelude => { const list = selectors(prelude); return list.length > 0 && list.every(needsTeacherClass); };

function build() {
  const src = fs.readFileSync(path.join(root, SOURCE), "utf8");
  const keyframes = [];   // { name, text }：先留一行記號，最後看有沒有人用再決定留不留
  const mark = i => "\u0000" + i + "\u0000";
  function keep(from, to, indent) {
    const out = [];
    for (const b of blocks(src, from, to)) {
      if (b.statement) { const s = tidy(b.statement); if (s) out.push(indent + s); continue; }
      const prelude = tidy(b.prelude), body = () => tidy(src.slice(b.bodyFrom, b.bodyTo));
      if (/^@(media|supports|layer|container)\b/.test(prelude)) {
        const inner = keep(b.bodyFrom, b.bodyTo, indent + "  ");
        if (inner.some(line => !line.startsWith("\u0000"))) out.push(indent + prelude + " {\n" + inner.join("\n") + "\n" + indent + "}");
      } else if (/^@(-webkit-)?keyframes\b/.test(prelude)) {
        keyframes.push({ name: prelude.split(/\s+/)[1], text: indent + prelude + " { " + body() + " }" });
        out.push(mark(keyframes.length - 1));
      } else if (prelude.startsWith("@") || !teacherOnly(prelude)) {
        out.push(indent + prelude + " { " + body() + " }");
      }
    }
    return out;
  }
  const lines = keep(0, src.length, "").join("\n").split("\n");
  // 留下來的規則裡有寫到名字的 @keyframes 才留（名字只會出現在 animation、animation-name 的值）
  const rules = lines.filter(line => !line.startsWith("\u0000")).join("\n");
  const used = k => new RegExp("animation(-name)?\\s*:[^;}]*(?<![\\w-])" + k.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w-])").test(rules);
  const text = lines.flatMap(line => { if (!line.startsWith("\u0000")) return [line]; const k = keyframes[+line.slice(1, -1)]; return used(k) ? [k.text] : []; });
  return "/* 由 node tools/build-student-css.cjs 從 css/style.css 產生，請勿手改。\n" +
    "   學生頁（index.html）載這一份：和 css/style.css 一樣，只是少了投影與老師控制台專用的規則。 */\n" +
    text.join("\n") + "\n";
}
if (require.main === module) fs.writeFileSync(path.join(root, OUTPUT), build());
module.exports = build;
module.exports.TEACHER_CLASS = TEACHER_CLASS;
module.exports.needsTeacherClass = needsTeacherClass;
