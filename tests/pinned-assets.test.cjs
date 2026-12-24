/* karel/pyodide 與 karel/codemirror 在 sw.js 裡被當成「存過就不再問伺服器」的固定檔。
   所以換這兩個資料夾的任何檔案時，一定要同一次把 sw.js 的 CACHE 名稱加一（裝置才會整個清掉重抓），
   並把下面的 PINNED 換成新的名稱與指紋。這個測試在「檔案變了、名稱沒變」時擋下來。
   執行：node --test tests/pinned-assets.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const PINNED = { cache: 'pdc-static-v2', fingerprint: '01f23a19705b693528f6b99568c71109' };

function fingerprint() {
  const h = crypto.createHash('sha256');
  for (const dir of ['karel/pyodide', 'karel/codemirror']) {
    const walk = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).forEach(e => {
      const rel = d + '/' + e.name;
      if (e.isDirectory()) return walk(rel);
      h.update(rel + '\0'); h.update(fs.readFileSync(path.join(root, rel))); h.update('\0');
    });
    walk(dir);
  }
  return h.digest('hex').slice(0, 32);
}

test('固定快取的第三方檔（pyodide、codemirror）有變動時，sw.js 的 CACHE 名稱要一起換', () => {
  const cache = (/const CACHE = "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8')) || [])[1];
  const now = fingerprint();
  if (now !== PINNED.fingerprint) {
    assert.notEqual(cache, PINNED.cache, 'karel/pyodide 或 karel/codemirror 的檔案變了，但 sw.js 的 CACHE 還是 ' + PINNED.cache + '：請把 CACHE 名稱加一，否則已經快取過的裝置會一直用舊檔');
    assert.fail('檔案與 CACHE 名稱都換了：請把這個測試的 PINNED 改成 { cache: "' + cache + '", fingerprint: "' + now + '" }');
  }
  assert.equal(cache, PINNED.cache, 'sw.js 的 CACHE 名稱換了：請把這個測試的 PINNED.cache 一起改成 ' + cache);
});
