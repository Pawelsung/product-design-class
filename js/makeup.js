/* 收票後補交、缺席補課、課後回看：學生頁和老師頁共用的規則。
   只有判斷，不碰畫面、不連線、不讀 S 和 T，資料都由參數傳進來。
   載在 js/tools.js 之後；answerable 這些別檔的函式只在函式裡面用，載入時不能碰（有些測試不載 tools.js）。 */

/* 新畫面要老師看過才在正式網站打開：late＝收票後補交、pass＝補課與課後回看。
   本機示範模式一律看得到。不能只看 window.DEMO：備課試上頁在正式網站也會把它設成 true，所以還要不是試上、而且是本機網址。 */
const MAKEUP = { late: false, pass: false };
const MAKEUP_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;
// 每次呼叫才判斷：示範模式的 window.DEMO 比這支晚設定
function makeupOn(k) { return !!MAKEUP[k] || (!!window.DEMO && !window.TRY && MAKEUP_LOCAL.test(location.hostname)); }

/* 即時的，或要老師主持、全班一起做的頁：老師換頁之後沒有辦法一個人補 */
const LIVE_TYPES = ["sort", "glove", "contest", "rshow", "showtime", "arcade", "cards", "voice", "wall", "qwall", "sketch"];

/* 做完會自己交出去的工具頁，畫面上沒有「送出」可以按：之後再玩一次、改幾題，不算「改了沒送出」 */
const AUTO_SEND_TYPES = ["arcade", "assembly", "energysort", "gearlab", "household", "readaloud"];

/* 老師換頁時，這一頁能不能「留著讓沒交的人補交」。x＝這一頁的狀態（選填）：答案已經公布就不行。
   教材標 linger 的頁（2-8）一律可以。 */
function lateAllowed(p, x) {
  if (!p) return false;
  if (p.linger) return true;
  return !p.adhoc && !p.homework && !LIVE_TYPES.includes(p.type) && !(x && x.published) && answerable(p);
}

/* 還開著、可以補交的頁，照課程順序。lesson＝LESSONS[節次]。
   老師正在上的那一頁也可能在裡面（翻回 2-8 的時候），要不要列由呼叫的人決定。 */
function latePages(lesson, state) {
  return ((lesson && lesson.pages) || []).filter(p => {
    const x = pstate(state, p.id);
    return !!x.open && (!!p.linger || (makeupOn("late") && !!x.late));
  });
}

/* 這一頁交完了沒。row＝自己那一筆，小組頁是自己那一組的；沒有就傳 undefined。
   AI 比較題的代表送出後還要交給 AI 操作員接著做，兩個都有才算。 */
function lateDone(p, row) {
  if (!row || !row.sent) return false;
  return p.type !== "aicompare" || !!(row.data && row.data.ai && row.data.ai.handed);
}

/* 課後頁怎麼處理這一頁：
     write 可以自己補寫｜read 只能看｜skip 要全班或整組一起做，只顯示說明（不能整頁不見） */
function passKind(p) {
  if (p.scope === "g" || p.adhoc || p.homework || p.type === "roles" || LIVE_TYPES.includes(p.type)) return "skip";
  if (p.peer || p.verdict || p.got) return "skip";                                              // 要看別組寫的，或老師當場檢核
  if (p.type === "tricolor" && p.evidence && p.evidence.kind && p.evidence.kind !== "text") return "skip"; // 證據是本班當場的結果，在投影上
  return answerable(p) ? "write" : "read";
}
// 老師開放補課時，可以補寫的頁代號。lesson＝LESSONS[節次]
function makeupPages(lesson) { return ((lesson && lesson.pages) || []).filter(p => passKind(p) === "write").map(p => p.id); }

/* 這堂課的名單，含缺席的人：[{ seat 座號, absent 缺席, g 組別 }]，照座號排。
   缺席的人不在 session.groups，原本的組別記在 state.baseGroups；都找不到時 g 是 null。舊課堂沒有 roster，只有出席的人。 */
function makeupRoster(session) {
  const state = (session && session.state) || {}, groups = (session && session.groups) || {}, base = state.baseGroups || {};
  const here = new Set(sessionSeatNumbers(session)), roster = Array.isArray(state.roster) ? state.roster.map(Number) : [];
  return [...new Set([...roster, ...here])].sort((a, b) => a - b)
    .map(seat => ({ seat, absent: !here.has(seat), g: +(groups[seat] || base[seat]) || null }));
}

/* 這一筆是不是補交。page＝頁代號，row＝那一筆作答。
   和老師換頁的時間（pages[頁].lateAt）比；那一頁沒有留著補交過，就和開放補課的時間（makeup.at）比。
   看的是最後一次送出：準時交過、後來又改了再送，也算補交。 */
function isLate(state, page, row) {
  const from = pstate(state, page).lateAt || (state && state.makeup && state.makeup.at);
  return !!(from && row && row.sent_ms > from);
}
