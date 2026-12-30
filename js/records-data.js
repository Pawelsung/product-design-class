/* 學習紀錄、課程成績表、跨班對照共用的資料層：抓課堂清單與各堂作答，判斷誰該交、交了沒。
   只有老師頁載入。T、rpc 這些在 js/teacher.js 宣告（比這支晚載入），只能在函式裡用，不能在最外層呼叫。 */

/* 新內容要老師看過畫面才在正式網站打開；本機示範模式一律看得到。history 要先套用資料庫檔案才能開。
   course＝學習紀錄（合併這門課的幾節）、score＝課程成績表、compare＝跨班對照、history＝較長的課堂清單。
   不能只看 window.DEMO：正式網站也可能把它設成 true，所以還要確認是本機網址。 */
const REC_ON = { course: false, score: false, compare: false, history: false };
const REC_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const recOn = k => REC_ON[k] || (k !== "history" && REC_LOCAL && !!window.DEMO);

/* 名詞：
     D＝一堂課的資料 { session, responses, focus }，由 RD.fetch() 抓回來；p＝教材裡的一頁。
     owner＝誰的作答："g組別" 或 "p座號"。分數、應交、欄名要不要寫「（小組）」都用 scoreScope(p) 判斷，不要直接看 p.scope。
   「誰該交、交了沒、上到沒」只在這裡判斷，畫面檔（records-course.js、records-compare.js）不要另外寫一套。 */
const RD = (() => {
  const LIMIT = 30;  // lesson_teacher_sessions 只回所有班級合計最近 30 堂
  const LANES = 3;   // 同時最多抓幾堂，上課中按匯出才不會占滿連線
  let noHistory = false;                    // 較長的課堂清單不能用（資料庫沒裝）：這個分頁之後都用舊的
  let who = "", lists = new Map();          // 抓過的課堂清單；登入或課堂換了就整個重來
  const capped = new WeakSet();             // 哪幾份清單可能沒列完

  // 等回應的期間可能已經登出或換了一堂課，那時的結果要丟掉
  function watch() { const { token, sid } = T; return () => token !== T.token || sid !== T.sid; }

  /* 同一份清單大家共用：抓過就用抓過的，正在抓就一起等。只留成功的，失敗的下次再抓 */
  function shared(key, fresh, get) {
    const now = T.token + "/" + T.sid;
    if (who !== now) { who = now; lists = new Map(); }
    const store = lists, had = store.get(key);
    if (had && (had.busy || !fresh)) return had.job;
    const entry = { busy: true };
    entry.job = Promise.resolve(get()).catch(() => null).then(r => {
      entry.busy = false;
      if (!Array.isArray(r) && store.get(key) === entry) store.delete(key);
      return r;
    });
    store.set(key, entry);
    return entry.job;
  }

  /* 課堂清單，讀不到（或等的時候換了課堂）回 null。清單沒有篩過，會有別的節次、別的班，要自己挑
     （節次比 s.lesson、同一班用 RD.sameClass）。lessons、classKey 只給較長的清單（history）縮小範圍用；
     舊課堂沒有班級代號，要連它們一起找就不要給 classKey。fresh: true 重新抓。 */
  async function sessions({ lessons, classKey, fresh } = {}) {
    const gone = watch(), { token } = T;
    if (recOn("history") && !noHistory) {
      const args = { p_token: token, p_lessons: lessons || null, p_class_key: classKey || null };
      const r = await shared("long " + JSON.stringify([args.p_lessons, args.p_class_key]), fresh, () => rpc("lesson_teacher_history", args));
      if (gone()) return null;
      if (Array.isArray(r)) return r.slice();
      if (r && r.error === "TEACHER_AUTH") return null;
      if (r && r.error === "SERVER") noHistory = true; // 只是連不上（NETWORK）就只有這次退回，下次再試
    }
    const r = await shared("recent", fresh, () => rpc("lesson_teacher_sessions", { p_token: token }));
    if (gone() || !Array.isArray(r)) return null;
    const list = r.slice();
    // 剛好 30 堂才提醒：示範模式沒有上限，可能更多
    if (list.length === LIMIT) capped.add(list);
    return list;
  }

  // 同一門課、同一個版本的節次；課程目錄裡沒有的舊課回空的
  function courseLessons(n) {
    const c = courseOfLesson(n);
    return c ? c.lessons.filter(m => lessonV2(m) === lessonV2(n)) : [];
  }

  /* 抓好幾堂課的最新作答。items＝[{ id: 課堂id, lesson: 節次 }]
     → { ok: { 課堂id: D }, failed: [課堂id] }；等的時候登出或換了課堂回 null。
     有 failed 時，匯出的要整份不匯出；只是看畫面的可以照列其他堂。
     focus: true 連離開紀錄一起抓：D.focus 是 null 表示作答讀到了、離開紀錄讀不到（要下載成檔案的才當成失敗）。 */
  async function fetchAll(items, { focus = false } = {}) {
    const gone = watch(), { token } = T, ok = {}, queue = items.slice();
    const one = async ({ id, lesson }) => {
      // 老師頁一開始只載現在這一節的教材，別節要先載才認得頁面和工具
      if (typeof CourseLoader !== "undefined" && !await CourseLoader.ensure(lesson)) return;
      if (gone() || !LESSONS[lesson]) return;
      const r = await rpc("lesson_teacher_poll", { p_token: token, p_id: id, p_with_private: false });
      if (gone() || !r || r.ok === false || r.session?.id !== id || +r.session.lesson !== +lesson || !Array.isArray(r.responses)) return;
      const D = { session: r.session, responses: r.responses };
      if (focus) D.focus = await focusLog(token, r.session);
      ok[id] = D;
    };
    const lane = async () => {
      while (queue.length && !gone()) {
        const item = queue.shift();
        try { await one(item); } catch { /* 沒放進 ok 就算失敗 */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(LANES, queue.length) }, lane));
    if (gone()) return null;
    return { ok, failed: items.filter(s => !ok[s.id]).map(s => s.id) };
  }
  async function focusLog(token, session) {
    if (focusConf(session.state).off) return { log: [], end: null, at: Clock.now() }; // 這堂課沒有開離開提醒，不用問
    const f = await rpc("lesson_teacher_focus", { p_token: token, p_id: session.id, p_log: true }).catch(() => null);
    return f && f.ok && Array.isArray(f.log) ? { log: f.log, end: f.class_end_ms || null, at: Clock.now() } : null;
  }

  const stateOf = (p, D) => pstate(D.session.state, p.id);
  const tried = r => !!(r && r.attempts && r.attempts.length);

  /* 這一頁有沒有上到。重設過的頁只剩 resetAt，也沒有作答，就當作沒上到 */
  function used(p, D) {
    const x = stateOf(p, D);
    if (x.openedAt || x.open || x.ended || x.published) return true;
    if (D.responses.some(r => r.page === p.id && (r.sent || tried(r)))) return true;
    // 競賽計分板沒有學生作答，看老師有沒有登錄成績（登錄後又清空的不算）
    return !answerable(p) && Object.values(x.scores || {}).some(s => s && Object.values(s).some(v => v != null && v !== ""));
  }
  /* 這一堂要列的頁：學生要作答的，加上只有老師計分的（競賽計分板）。備用頁沒用到就不列 */
  function pages(D) {
    return LESSONS[D.session.lesson].pages.filter(p => (answerable(p) || !!toolOf(p)?.score) && (!p.optional || used(p, D)));
  }
  /* 應交的人或組，只算出席。競賽計分板沒有「交」這件事，回空的 */
  function owners(p, D) {
    if (!answerable(p)) return [];
    return scoreScope(p) === "g" ? groupIds(D.session.groups || {}).map(g => "g" + g) : sessionSeatNumbers(D.session).map(n => "p" + n);
  }
  /* 交了沒，和控制台的 nbProgress（js/teacher-class.js）算的一樣。
     只有上台回饋（rshow）不同：上課時看正在報告的那一組，課後看有沒有送出過。 */
  function finished(p, D, r) {
    if (!r || !answerable(p)) return false;
    if (p.type === "sort") return tried(r) && (r.attempts.length >= 2 || r.attempts.some(a => a.orderOk && a.descOk));
    if (p.type === "glove") return !!(r.sent && r.sent["r" + (stateOf(p, D).round || 1)]);
    return !!r.sent;
  }
  const done = (p, D, owner) => finished(p, D, resp(D.responses, p.id, owner));

  // 缺席：座號不在這一堂的分組裡
  const absent = (D, seat) => !sessionSeatNumbers(D.session).includes(+seat);

  /* 一個座號在這一頁的作答 → { status, row, owner }
       ok 已送出、draft 只有草稿、none 沒有作答、absent 缺席、na 這一頁沒有「交」這件事（競賽計分板，沒登錄不能寫未交）
     先看有沒有作答再看缺席：上到一半才改成缺席的人，作答不能被「缺席」蓋掉。
     小組頁裡缺席的人沒有組別，owner 和 row 都是 null。 */
  function cell(p, D, seat) {
    const g = (D.session.groups || {})[seat];
    const owner = scoreScope(p) !== "g" ? "p" + seat : g ? "g" + g : null;
    if (!answerable(p)) return { status: "na", row: null, owner };
    const row = owner && resp(D.responses, p.id, owner) || null;
    const status = row && (row.sent || finished(p, D, row)) ? "ok" : row && (hasData(row.data) || tried(row)) ? "draft" : absent(D, seat) ? "absent" : "none";
    return { status, row, owner };
  }

  /* 好幾堂課合起來的座號（由小到大）：分組、名單、開課時的完整分組，加上有個人作答的座號 */
  function seats(list) {
    const all = new Set();
    list.forEach(D => {
      Object.keys(D.session.groups || {}).forEach(n => all.add(+n));
      Object.keys(fullGroups(D.session)).forEach(n => all.add(+n));
      ((D.session.state || {}).roster || []).forEach(n => all.add(+n));
      D.responses.forEach(r => { if (r.owner[0] === "p") all.add(+r.owner.slice(1)); });
    });
    return [...all].filter(Boolean).sort((a, b) => a - b);
  }

  /* 離開次數合計，算法和「離開紀錄」（FocusTeacher.rows、record）相同。
     off＝這堂課沒有開離開提醒（要寫「沒有開」，不能寫 0）；回 null＝讀不到。
     people 幾人、times 幾次、secs 共幾秒；okTimes 是允許的離開，不算在前面三個裡。 */
  function focusSum(D) {
    const sum = { off: focusConf(D.session.state).off, people: 0, times: 0, secs: 0, okTimes: 0 };
    if (sum.off) return sum;
    if (!D.focus) return null;
    const end = Math.min(D.focus.at, D.focus.end || Infinity), who = new Set(); // 還沒回來的算到課堂結束
    D.focus.log.forEach(f => {
      const secs = Math.max(0, Math.round(((f.end_ms || end) - f.since_ms) / 1000));
      if (focusAllowed(f, secs * 1000)) { sum.okTimes++; return; }
      sum.times++; sum.secs += secs; who.add(f.seat);
    });
    sum.people = who.size;
    return sum;
  }

  return {
    sessions, courseLessons, fetch: fetchAll, pages, used, owners, done, absent, cell, seats, focusSum,
    sameClass: s => recSameClass(s),          // 和產品設計的學習紀錄用同一個判斷（js/records.js）
    capped: list => capped.has(list)          // 這份清單（sessions() 回的那一個）可能沒列完，畫面要提醒更早的課堂不在裡面
  };
})();
