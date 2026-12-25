/* 全課程畫面檢查（tools/ui-check-run.cjs --known）的「已知問題」比對。只有純函式，不開瀏覽器，測試在 tests/ui-known.test.cjs。
   清單檔 tools/ui-check-known.json 是一個陣列，每筆：
     where   screen／console／student        size   "1920x1080"
     lesson  課號                             page   頁 id，或控制台的「分頁:groups」這種
     type    小字、重疊…（ui-check.js 的類型）  key    說明去掉數字與引號內文字後的樣子（keyOf）
     min     只有「小字」要寫：現在量到的大小。之後比這個更小就算新出現，不會因為列在清單上就沒人看守
     note    為什麼先不修 */
const FIELDS = ["where", "size", "lesson", "page", "type", "key", "note"];
// 這四類是壞掉，不是「看起來怪怪的但先放著」，不准列進清單
const NEVER_KNOWN = ["程式錯誤", "跑不完", "缺樣式", "錯誤"];

/* 示範作答有亂數，同一個問題每次的數字、引號裡的字可能不同，比對時都拿掉 */
const keyOf = row => String(row.msg).replace(/「[^」]*」/g, "「」").replace(/\d+(\.\d+)?/g, "#");
/* 「小字」的說明最後是大小，例如「p>.btn.sm 9.9pt」 */
const SMALL = "小字";
const sizeOf = row => +(/([\d.]+)(pt|px)$/.exec(row.msg) || [])[1];
const idOf = x => [x.where, x.size, x.lesson, x.page, x.type, x.key ?? keyOf(x)].join("|");

/* 清單寫錯就直接丟錯，不要默默當成沒有 */
function checkKnown(known) {
  if (!Array.isArray(known)) throw new Error("已知清單要是一個陣列");
  const seen = new Set();
  known.forEach((k, i) => {
    const at = `已知清單第 ${i + 1} 筆`;
    for (const f of FIELDS) if (k[f] === undefined || k[f] === null || k[f] === "") throw new Error(`${at}少了 ${f}`);
    if (k.type === SMALL ? !(k.min > 0) : k.min !== undefined) throw new Error(k.type === SMALL ? `${at}是「小字」，要寫 min（現在的大小）` : `${at}不是「小字」，不能寫 min`);
    if (NEVER_KNOWN.includes(k.type)) throw new Error(`${at}是「${k.type}」，這一類不能列入已知，要修好`);
    if (keyOf({ msg: k.key }) !== k.key) throw new Error(`${at}的 key 還有數字或引號內文字，永遠對不到：${k.key}`);
    if (seen.has(idOf(k))) throw new Error(`${at}重複了：${idOf(k)}`);
    seen.add(idOf(k));
  });
  return known;
}

/* 這筆已知問題這次有沒有檢查到。ran：{ runs: [{ where, size, lesson }], only }；不給就是全部都跑了。
   only（只跑某幾頁）不影響控制台的「分頁:…」，那幾個每次都會看。 */
function covered(k, ran) {
  if (!ran) return true;
  if (!ran.runs.some(r => r.where === k.where && r.size === k.size && r.lesson === k.lesson)) return false;
  return !ran.only || k.page.startsWith("分頁:") || k.page.startsWith(ran.only);
}

/* 比對這次的結果（rows）和已知清單：
     fresh  清單沒有的（要處理，檢查算失敗）；清單上的小字變得比 min 更小也算
     smaller  fresh 裡面，屬於「變得更小」的那幾題
     known  清單有的（印出來，不算失敗）
     fixed  清單有、這次有檢查到那一頁卻沒出現（已修好，請從清單刪掉）。那一堂跑到一半就停的不算 */
function compare(rows, known, ran) {
  checkKnown(known);
  const listed = new Map(known.map(k => [idOf(k), k])), now = new Set(rows.map(idOf));
  const broken = k => rows.some(r => r.type === "跑不完" && r.where === k.where && r.size === k.size && r.lesson === k.lesson);
  const shrunk = r => { const k = listed.get(idOf(r)); return !!k && k.type === SMALL && !(sizeOf(r) >= k.min); };
  return {
    fresh: rows.filter(r => !listed.has(idOf(r)) || shrunk(r)),
    smaller: rows.filter(shrunk),
    known: rows.filter(r => listed.has(idOf(r)) && !shrunk(r)),
    fixed: known.filter(k => !now.has(idOf(k)) && covered(k, ran) && !broken(k))
  };
}

/* 建議的新清單：還在的和這次沒檢查到的照留（備註不動），新出現的加上，修好的拿掉；不能列入已知的四類不放。
   清單上的小字變得更小時，min 維持原本的：那是要修的，不能順手改成已知 */
function suggest(rows, known, ran) {
  const { fresh, fixed } = compare(rows, known, ran), out = known.filter(k => !fixed.includes(k)), seen = new Set(out.map(idOf));
  for (const r of fresh) {
    if (NEVER_KNOWN.includes(r.type) || seen.has(idOf(r))) continue;
    seen.add(idOf(r));
    const min = r.type === SMALL ? { min: Math.min(...rows.filter(x => idOf(x) === idOf(r)).map(sizeOf)) } : {};
    out.push({ where: r.where, size: r.size, lesson: r.lesson, page: r.page, type: r.type, key: keyOf(r), ...min, note: "（請寫為什麼先不修）" });
  }
  return out;
}

module.exports = { FIELDS, NEVER_KNOWN, keyOf, checkKnown, compare, suggest };
