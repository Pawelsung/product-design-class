/* 同一個 switch 裡兩個一樣的 case，後面那個永遠不會執行（「重新開放作答」曾因此失效） */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

for (const file of ["teacher.js", "student.js"]) {
  test(file + "：按鈕的動作名稱不重複，畫面上的按鈕都有人處理", () => {
    const src = fs.readFileSync(path.join(__dirname, "../js", file), "utf8");
    const from = src.indexOf('document.addEventListener("click"');
    const body = src.slice(from, src.indexOf("\ndocument.addEventListener(", from + 10));
    const sw = [...body.slice(body.indexOf("switch (a)")).matchAll(/\bcase "(\w+)"/g)].map(m => m[1]);
    assert.deepEqual(sw.filter((name, i) => sw.indexOf(name) !== i), []);
    const handled = new Set([...sw, ...[...body.matchAll(/a === "(\w+)"/g)].map(m => m[1])]);
    const used = new Set([...src.matchAll(/data-act="(\w+)"/g)].map(m => m[1]));
    assert.deepEqual([...used].filter(name => !handled.has(name)), []);
  });
}
