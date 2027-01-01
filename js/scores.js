/* 計分：把一頁的作答換成「得幾分、滿分幾分」，給課程成績表與跨班對照用。只有老師頁載入。
   各工具自己的算法寫在 js/tools/*.js 的 score(p, ctx)；產品設計的題型沒有工具檔，寫在這裡的 SCORE_CORE。
   沒有客觀分數、還沒送出、資料看不懂，一律回 null，不當成 0 分。 */

/* 產品設計題型的算法：{ 題型: (p, ctx) => ({ got, max, note }) 或 null }。ctx 的內容見 js/tools.js 檔頭。
   老師限定的答案跟著那一堂的版本拿（舊版、新版各一份）；拿不到答案就不計分。
   records.js 的 recKey、recJudgeCount 讀的是它自己選到的課堂（REC.data），這裡不能用。 */
const scoreKey = (p, ctx) => privGet(T.priv, ctx.session.lesson, p.id) || {};
const SCORE_CORE = {
  // 1-5 搶答：對錯已經記在 attempts，不需要答案。兩次內答對就是 1 分
  sort(p, { row }) {
    const at = row.attempts, i = at.findIndex(a => a.orderOk && a.descOk);
    return { got: i >= 0 ? 1 : 0, max: 1, note: i >= 0 ? `第 ${at[i].n || i + 1} 次答對` : "" };
  },
  // 只有 1-6 有答案，其他投票頁沒有對錯
  vote(p, ctx) {
    const answer = scoreKey(p, ctx).answer, choice = ctx.data.choice;
    return answer && choice ? { got: choice === answer ? 1 : 0, max: 1 } : null;
  },
  // 1-7：一列一分，答對的標準和整班分析表相同
  judge(p, ctx) {
    const answers = scoreKey(p, ctx).answers, rows = ctx.data.rows;
    return answers && rows ? { got: answers.filter((a, i) => judgeHit(rows[i], a)).length, max: answers.length } : null;
  }
};

// 有答案但只是「先猜」的頁：成績表照列，不加進合計。內容是頁面代號
const SCORE_SKIP = new Set(["kl1-guess", "kl2-guess", "kl3-guess", "kl4-guess", "kl5-guess", "kl6-guess", "kl7-guess", "kl8-guess", "r11-vote"]);

// 分數算在誰身上："g" 小組、"p" 個人。競賽計分板的頁面沒有寫 scope，所以先看工具的 scoreBy，不要直接看 p.scope
function scoreScope(p) { return toolOf(p)?.scoreBy || p.scope || "p"; }

// 給 score()、scoreExtra() 的資料。D = { session, responses }，owner = "g組別" 或 "p座號"
function scoreCtx(p, D, owner) {
  const session = D.session, row = D.responses.find(r => r.page === p.id && r.owner === owner) || null;
  const n = +owner.slice(1), seat = owner[0] === "p" ? n : null;
  return { data: row?.sent || null, row, owner, g: seat ? (session.groups || {})[seat] : n, seat, x: session.state?.pages?.[p.id] || {}, session };
}

// 一頁的分數。回傳 { got, max, note } 或 null；沒做完、沒登錄完的多一個 partial: true
function scoreOf(p, D, owner) {
  const tool = toolOf(p), fn = tool?.score || SCORE_CORE[p.type];
  if (!fn) return null;
  try {
    const ctx = scoreCtx(p, D, owner);
    // 草稿不計分。搶答的作答在 attempts；scoreBy 的分數由老師登錄，沒有作答列
    if (!tool?.scoreBy && !(p.type === "sort" ? ctx.row?.attempts?.length : ctx.data)) return null;
    const r = fn(p, ctx);
    if (!r || !Number.isFinite(r.got) || !Number.isFinite(r.max) || r.max <= 0 || r.got < 0 || r.got > r.max) return null;
    return { got: r.got, max: r.max, note: r.note || "", ...(r.partial ? { partial: true } : {}) };
  } catch { return null; } // 一筆看不懂的作答不能讓整張表出不來
}

// 另外列一欄、不加進合計的加分（口說加分）。不看有沒有交。回傳 { label, value } 或 null
function scoreExtraOf(p, D, owner) {
  try {
    const r = toolOf(p)?.scoreExtra?.(p, scoreCtx(p, D, owner));
    return r && Number.isFinite(r.value) ? r : null;
  } catch { return null; }
}
