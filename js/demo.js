/* 示範模式：只在本機預覽（localhost／127.0.0.1）時啟用，正式網站（GitHub Pages）不會啟用。
   把資料庫函式換成存在這台電腦瀏覽器裡的假資料庫，不連 Supabase、不用老師 PIN。
   同一個瀏覽器開的老師控制台、投影、學生分頁共用同一份資料，可以完整走一遍上課流程。
   網址加 ?demo=0 可改回連正式資料庫（仍在本機），?demo=1 再切回示範。

   備課試上（try.html、try-student.html）也用這一套，在正式網站也會啟用：js/try.js 先設好 window.TRY，
   這裡看到 TRY 就改用另一份資料（TRY.key），並等入場檢查（TRY.gate()）完成才回應。
   所以 window.DEMO 是 true 不代表在本機；「老師還沒同意、只給本機看」的開關要另外確認網址或 window.TRY。 */
(function () {
  const TRY = window.TRY || null;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!local && !TRY) return;
  const q = new URLSearchParams(location.search);
  if (!TRY) try {
    if (q.get("demo") === "0") localStorage.setItem("pdc-demo", "0");
    if (q.get("demo") === "1") localStorage.setItem("pdc-demo", "1");
    if (localStorage.getItem("pdc-demo") === "0") return;
  } catch (e) { return; }
  window.DEMO = true;
  const KEY = TRY ? TRY.key : "pdc-demo-db";

  /* 每個分頁是一台「平板」：裝置代號放 sessionStorage，開多個學生分頁才不會互相搶 */
  const lsGet = LS.get, lsSet = LS.set, lsDel = LS.del;
  LS.get = (k, d) => { if (k === "lesson-device") { try { const v = sessionStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } } return lsGet(k, d); };
  LS.set = (k, v) => { if (k === "lesson-device") { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return; } lsSet(k, v); };
  LS.del = k => { if (k === "lesson-device") { try { sessionStorage.removeItem(k); } catch (e) {} return; } lsDel(k); };
  if (!lsGet("lesson-teacher-token", null)) lsSet("lesson-teacher-token", "demo");

  const now = () => Date.now();
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  function seed() {
    const roster = Array.from({ length: 28 }, (_, i) => i + 1), groups = {};
    [5, 5, 5, 5, 4, 4].reduce((s, n, gi) => { for (let k = 0; k < n; k++) groups[s + k] = gi + 1; return s + n; }, 1);
    const demo = { id: "demo-class", label: "示範班（九年 1 班）", grade: 9, class_no: 1, max_seat: 28, roster, groups, class_key: "DEMO01", rev: 1, updated_at: new Date().toISOString() };
    return {
      sessions: [], devices: [], responses: [],
      classes: !TRY ? [demo] : TRY.classes.length ? clone(TRY.classes) : [Object.assign(demo, { id: "try-class", label: "試上班（九年 1 班）", class_key: "TRY001" })],
      my_notes: {}
    };
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { return seed(); } }
  function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); }
  /* 讀出、修改、寫回要一次做完：控制台、投影、學生分頁共用同一份資料，用瀏覽器的鎖排隊，
     不然慢一步的分頁會拿舊資料蓋掉別人剛寫的，版本號倒退，控制台就一直衝突。
     沒有改到資料（例如老師輪詢）就不寫回。 */
  const locks = typeof navigator !== "undefined" && navigator.locks;
  /* 試上：① 資料庫不存在時，和剛 seed() 出來的內容比，沒改到就不寫。不然「結束試上」清掉之後，
     還開著的投影、學生分頁一輪詢就會再生一份出來。② 瀏覽器空間滿了回錯誤，不丟例外。
     ③ 這個分頁已經停住（TRY.here 回 false）就不讀不寫，也永遠不回應；等待要放在鎖外面，不然會卡住別的分頁。 */
  function tryTransact(fn) {
    const STOP = {};
    const run = () => {
      const raw = localStorage.getItem(KEY); if (!TRY.here(raw)) return STOP;
      const db = load(), before = raw === null ? JSON.stringify(db) : raw, out = fn(db), after = JSON.stringify(db);
      if (after !== before) { try { localStorage.setItem(KEY, after); } catch (e) { TRY.full(); return { ok: false, error: "SERVER" }; } TRY.here(after); }
      return clone(out);
    };
    return Promise.resolve(locks ? locks.request(KEY, run) : run()).then(v => v === STOP ? TRY.NEVER : v);
  }
  function transact(fn) {
    if (TRY) return tryTransact(fn);
    const run = () => { const raw = localStorage.getItem(KEY), db = load(), out = fn(db); if (JSON.stringify(db) !== raw) save(db); return clone(out); };
    return locks ? locks.request(KEY, run) : run();
  }
  // 正式代碼一律 1000 以上；試上用 0 開頭的四位數，抄到正式網站也進不了別班的課
  const newCode = () => TRY ? String(Math.floor(Math.random() * 1000)).padStart(4, "0") : String(1000 + Math.floor(Math.random() * 9000));
  function code(db) { let c; do c = newCode(); while (db.sessions.some(s => s.active && s.code === c)); return c; }
  const ms = d => d ? new Date(d).getTime() : null;
  function ctx(db, c, dev) {
    const s = db.sessions.filter(x => x.code === c && x.active).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!s) return { err: "NO_SESSION" };
    const d = db.devices.find(x => x.session_id === s.id && x.device === dev && x.status === "active");
    if (!d) return { err: "NOT_ACTIVE", s };
    return { s, seat: d.seat, g: +s.groups[d.seat] };
  }
  function can(s, page, kind, part, slot, seat, g) {
    if (!(s.state.pages && s.state.pages[page] && s.state.pages[page].open)) return "CLOSED";
    if (kind === "g") {
      if (part === "ai") { if (+(s.ai_ops || {})[g] !== seat) return "NOT_AI"; }
      else {
        if (!slot || !(slot.startsWith(page) || page.startsWith(slot))) return "BAD_SLOT";
        if (+((s.reps || {})[slot] || {})[g] !== seat) return "NOT_REP";
      }
    }
    return null;
  }
  function row(db, sid, page, owner, create) {
    let r = db.responses.find(x => x.session_id === sid && x.page === page && x.owner === owner);
    if (!r && create) { r = { session_id: sid, page, owner, data: {}, sent: null, sent_ms: null, attempts: null, hidden: false, updated_ms: now(), updated_by: null, last_req: null }; db.responses.push(r); }
    return r;
  }
  /* 作答回給誰，欄位就不同，照正式的來：多給的欄位會讓「示範能跑、正式會壞」。tests/rpc-contract.test.cjs 會比對。
     學生自己的（mine）只有內容；小組的（grp）多 by；課後頁自己的多 updated_ms（存檔時核對版本用）；老師的多 owner、hidden。
     還多給兩個欄位：學生的 owner、老師的 by。網站的程式都沒有用到，但既有測試在看，寫在比對測試的「已知差異」。 */
  const forStudent = r => ({ page: r.page, owner: r.owner, data: r.data, sent: r.sent, sent_ms: r.sent_ms, attempts: r.attempts });
  const forGroup = r => Object.assign(forStudent(r), { by: r.updated_by });
  const forPass = r => Object.assign(forStudent(r), { updated_ms: r.updated_ms });
  const forTeacher = r => Object.assign(forGroup(r), { hidden: r.hidden, updated_ms: r.updated_ms });
  const sessionRow = s => clone(s);
  // 和 db/class_live.sql 的 lesson__class_current 同一套規則
  const classCurrent = (db, key) => {
    const p = db.live && db.live[key] && db.sessions.find(x => x.id === db.live[key] && x.active);
    return p || db.sessions.filter(x => x.active && x.state.classKey === key).sort((x, y) => y.created_at.localeCompare(x.created_at))[0] || null;
  };

  /* 老師限定資料：試上用真的那一份（TRY.priv()），還沒拿到就回 null，控制台會再要。
     提詞與便條（my_notes）以真的那份當底，試上改過的蓋在上面；試上刪掉的記成 null，不會露出原本的。 */
  const privNow = () => TRY ? TRY.priv() || {} : DEMO_PRIVATE;
  function notesOf(db) {
    if (!TRY) return clone(db.my_notes || {});
    const all = Object.assign({}, privNow().my_notes, db.my_notes);
    return clone(Object.fromEntries(Object.entries(all).filter(([, v]) => v)));
  }
  const privateOf = db => TRY && !TRY.priv() ? null : Object.assign(clone(privNow()), { my_notes: notesOf(db) });
  // 1-5 搶答的正確答案。學生試上頁拿不到老師限定資料，用公開的階段順序判斷
  function sortKey() { const k = (privNow()["1-5"] || {}).key; return k && k.order && k.desc ? k : PUBLIC_KEY; }
  // 1-7 的答案。試上按「模擬全班作答」時，部分答案會跟著模擬的作答存進試上資料，結束試上才清掉
  const judgeAnswers = s => (TRY ? privGet(privNow(), s.lesson, "1-7") || {} : DEMO_PRIVATE["1-7"] || {}).answers;

  const H = {
    // 示範模式不驗 PIN，任何 PIN 都登得進去；不到 8 碼照樣提醒
    lesson_teacher_login: (db, a) => { if (TRY) return { ok: true, token: "demo" }; db.me = { label: a.p_label || null, shared: !!a.p_shared, created_ms: now() }; return { ok: true, token: "demo", weak: String(a.p_pin || "").length < 8 }; },
    lesson_teacher_set_pin: (db, a) => {
      if (TRY) return { ok: false };
      const v = String(a.p_new || "");
      if (v.length < 8) return { ok: false, error: "SHORT" };
      if (/^(.)\1*$/.test(v)) return { ok: false, error: "WEAK" }; // 示範版只擋同一個數字，連號沒有擋
      return { ok: true, revoked: dropOthers(db) };
    },
    lesson_teacher_tokens_list: db => ({ ok: true, items: TRY ? [] : [Object.assign({ id: "demo-me", me: true, label: "這台電腦", shared: false, created_ms: now(), seen_ms: now() }, db.me)].concat(otherDevices(db)) }),
    // 沒有指定哪一台＝這台以外的全部。登出自己這一台時，控制台會回到登入畫面，清單不用改
    lesson_teacher_tokens_revoke: (db, a) => {
      if (TRY) return { ok: false };
      if (a.p_id == null) return { ok: true, count: dropOthers(db) };
      const list = otherDevices(db), left = list.filter(x => x.id !== a.p_id);
      if (left.length < list.length) db.others = left;
      return { ok: true, count: a.p_id === "demo-me" ? 1 : list.length - left.length };
    },
    lesson_teacher_sessions: db => db.sessions.filter(s => !s.archived).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(s => ({ id: s.id, code: s.code, lesson: s.lesson, label: s.class_label, created_at: s.created_at, active: s.active, classKey: s.state.classKey, profileId: s.state.profileId })),
    lesson_classes: db => clone(db.classes),
    lesson_class_archive: (db, a) => { const c = db.classes.find(x => x.id === a.p_id); if (!c) return { ok: false, error: "NOT_FOUND" }; c.archived_at = a.p_archived ? new Date().toISOString() : null; c.rev = (c.rev || 0) + 1; return { ok: true, profile: clone(c) }; },
    lesson_class_save: (db, a) => {
      const p = a.p_profile; let c = db.classes.find(x => x.id === p.id);
      if (c && a.p_rev && c.rev !== a.p_rev) return { ok: false, error: "CONFLICT" };
      if (!c) { c = { id: (TRY ? "try-" : "demo-") + uid().slice(0, 8), class_key: (TRY ? "TRY" : "D") + Math.random().toString(36).slice(2, 7).toUpperCase(), rev: 0 }; db.classes.push(c); }
      Object.assign(c, { label: p.label, grade: p.grade, class_no: p.class_no, max_seat: p.max_seat, roster: p.roster, groups: p.groups, rev: (c.rev || 0) + 1, updated_at: new Date().toISOString() });
      return { ok: true, profile: clone(c) };
    },
    lesson_create: (db, a) => {
      const s = { id: uid(), code: code(db), lesson: a.p_lesson, class_label: a.p_label || "", seats: a.p_seats, groups: a.p_groups, reps: a.p_reps || {}, ai_ops: a.p_ai || {}, state: a.p_state || {}, rev: 1, active: true, created_at: new Date().toISOString() };
      // 試上在同一台電腦切來切去，一定會一直跳「離開」，所以預設關；要看的時候可以在「離開提醒」打開
      if (TRY && !s.state.focus) s.state.focus = { off: true };
      db.sessions.push(s); workSeed(db, s); return { ok: true, id: s.id, code: s.code };
    },
    lesson_teacher_poll: (db, a) => {
      const s = db.sessions.find(x => x.id === a.p_id); if (!s) return { ok: false, error: "NO_SESSION" };
      return { ok: true, now: now(), session: sessionRow(s),
        devices: db.devices.filter(d => d.session_id === s.id).map(d => ({ device: d.device, seat: d.seat, status: d.status, created_ms: d.created_ms, seen_ms: d.seen_ms })),
        responses: db.responses.filter(r => r.session_id === s.id && !r.page.includes("~")).map(forTeacher),
        private: a.p_with_private ? privateOf(db) : null };
    },
    lesson_teacher_update: (db, a) => {
      const s = db.sessions.find(x => x.id === a.p_id); if (!s || (a.p_rev != null && s.rev !== a.p_rev)) return { ok: false, error: "CONFLICT" };
      if (a.p_state) s.state = a.p_state; if (a.p_reps) s.reps = a.p_reps; if (a.p_ai) s.ai_ops = a.p_ai; if (a.p_groups) s.groups = a.p_groups; if (a.p_seats) s.seats = a.p_seats;
      s.rev++; return { ok: true, rev: s.rev };
    },
    lesson_teacher_write: (db, a) => {
      const r = row(db, a.p_id, a.p_page, a.p_owner, true);
      if (a.p_value != null) r.data = a.p_part ? Object.assign({}, r.data, { [a.p_part]: a.p_value }) : a.p_value;
      if (a.p_set_sent) { r.sent = clone(r.data); r.sent_ms = now(); }
      if (a.p_hidden != null) r.hidden = a.p_hidden;
      r.updated_ms = now(); r.updated_by = 0; return { ok: true };
    },
    lesson_teacher_reset: (db, a) => {
      const tag = "~" + now();
      db.responses.forEach(r => { if (r.session_id === a.p_id && !r.page.includes("~") && (!a.p_page || r.page === a.p_page)) r.page += tag; });
      if (a.p_logout) db.devices.forEach(d => { if (d.session_id === a.p_id && d.status !== "revoked") d.status = "revoked"; });
      const s = db.sessions.find(x => x.id === a.p_id); if (s) { if (a.p_state) s.state = a.p_state; s.rev++; }
      return { ok: true };
    },
    lesson_teacher_close: (db, a) => {
      const s = db.sessions.find(x => x.id === a.p_id);
      if (s && a.p_active && db.sessions.some(o => o.code === s.code && o.active && o.id !== s.id)) return { ok: false, error: "CODE_IN_USE" };
      if (s) s.active = !!a.p_active; return { ok: true };
    },
    lesson_teacher_archive: (db, a) => { const s = db.sessions.find(x => x.id === a.p_id); if (s) { s.archived = true; s.active = false; s.state = Object.assign({}, s.state, { archived: true }); s.rev++; } return { ok: true }; }, // 和正式資料庫一樣，狀態裡也記 archived
    lesson_teacher_device: (db, a) => {
      const d = db.devices.find(x => x.session_id === a.p_id && x.device === a.p_device); if (!d) return { ok: false };
      if (a.p_action === "allow") { db.devices.forEach(o => { if (o.session_id === a.p_id && o.seat === d.seat && o.status === "active") o.status = "revoked"; }); d.status = "active"; }
      else d.status = "revoked";
      return { ok: true };
    },
    lesson_course_names: (db, a) => { if (a.p_id) { db.course_names = db.course_names || {}; const nm = String(a.p_name || "").trim(); if (nm.length > 40) return { ok: false, error: "TOO_LONG" }; if (nm) db.course_names[a.p_id] = nm; else delete db.course_names[a.p_id]; } return { ok: true, names: clone(db.course_names || {}) }; },
    lesson_teacher_set_notes: (db, a) => { db.my_notes = db.my_notes || {}; if (a.p_lines) db.my_notes[a.p_page] = a.p_lines; else if (TRY) db.my_notes[a.p_page] = null; else delete db.my_notes[a.p_page]; return { ok: true, notes: notesOf(db) }; },
    lesson_find: (db, a) => { const s = classCurrent(db, a.p_key); return s ? { ok: true, code: s.code, lesson: s.lesson, label: s.class_label } : { ok: true, code: null }; },
    lesson_teacher_live: (db, a) => {
      const s = db.sessions.find(x => x.id === a.p_id); if (!s) return { ok: false, error: "NO_SESSION" };
      const k = s.state.classKey; if (!k) return { ok: true, key: null, active: s.active };
      let cur = classCurrent(db, k), n = 0, claimed = false;
      if (cur && cur.id !== s.id) n = new Set(db.devices.filter(d => d.session_id === cur.id && d.status === "active" && now() - (d.seen_ms || 0) < 15 * 60000).map(d => d.seat)).size;
      if (s.active && (a.p_mode === "auto" || a.p_mode === "force") && (!cur || cur.id === s.id || a.p_mode === "force" || !n)) {
        db.live = db.live || {}; claimed = !cur || cur.id !== s.id; db.live[k] = s.id; cur = s; n = 0;
      }
      return { ok: true, key: k, active: s.active, claimed, mine: !!cur && cur.id === s.id, code: cur && cur.code, lesson: cur && cur.lesson, label: cur && cur.class_label, busy: n > 0, online: n };
    },
    lesson_join: (db, a) => {
      const s = db.sessions.filter(x => x.code === a.p_code && x.active)[0]; if (!s) return { ok: false, error: "NO_SESSION" };
      if (!(String(a.p_seat) in s.groups)) return { ok: false, error: "BAD_SEAT" };
      let d = db.devices.find(x => x.session_id === s.id && x.device === a.p_device);
      // 示範：座號被「全班平板登入」的模擬平板佔著，就直接讓給真的分頁，不必老師按允許
      db.devices.forEach(x => { if (x.session_id === s.id && x.seat === a.p_seat && x.status === "active" && /^sim-/.test(x.device)) x.status = "revoked"; });
      if (d && d.status === "pending" && d.seat === a.p_seat && !db.devices.some(x => x.session_id === s.id && x.seat === a.p_seat && x.status === "active")) d.status = "active";
      if (d && (d.status === "active" || d.status === "pending")) { d.seen_ms = now(); return { ok: true, status: d.status, seat: d.seat }; }
      const taken = db.devices.some(x => x.session_id === s.id && x.seat === a.p_seat && x.status === "active" && x.device !== a.p_device);
      if (!d) { d = { session_id: s.id, device: a.p_device }; db.devices.push(d); }
      Object.assign(d, { seat: a.p_seat, status: taken ? "pending" : "active", created_ms: now(), seen_ms: now() });
      return { ok: true, status: d.status, seat: d.seat };
    },
    /* 離開提醒（和 db/focus_alert.sql 同一套規則） */
    lesson_focus: (db, a) => {
      if (a.p_away && !["hidden", "blur", "gemini", "link"].includes(a.p_kind)) return { ok: false, error: "BAD_INPUT" };
      const s = db.sessions.filter(x => x.code === a.p_code && x.active).sort((x, y) => (y.created_at || "").localeCompare(x.created_at || ""))[0]; if (!s) return { ok: false, error: "NO_SESSION" };
      const d = db.devices.find(x => x.session_id === s.id && x.device === a.p_device); if (!d) return { ok: false, error: "NOT_ACTIVE" };
      db.focus = db.focus || [];
      // 先結束這台還開著的（不管平板是不是登入中），不到 5 秒的刪掉
      let secs = null; const t = now();
      db.focus.forEach(f => { if (f.session_id === s.id && f.device === a.p_device && f.end_ms == null) { f.end_ms = t; secs = Math.max(secs || 0, Math.round((t - f.since_ms) / 1000)); } });
      db.focus = db.focus.filter(f => !(f.session_id === s.id && f.device === a.p_device && f.end_ms === t && t - f.since_ms < 5000));
      if (d.status !== "active") return { ok: false, error: "NOT_ACTIVE", secs };
      const mine = db.focus.filter(f => f.session_id === s.id && f.device === a.p_device);
      // 「這頁可以離開」看課堂狀態，不採用學生送來的 p_free
      const free = !!(s.state && s.state.focus && s.state.focus.free && s.state.focus.free[a.p_page || ""]);
      if (a.p_away && mine.filter(f => t - f.since_ms < 60000).length < 20 && mine.length < 500)
        db.focus.push({ session_id: s.id, device: a.p_device, seat: d.seat, page: a.p_page || "", kind: a.p_kind, free, since_ms: t, end_ms: null });
      return { ok: true, secs };
    },
    lesson_teacher_focus: (db, a) => {
      const fl = (db.focus || []).filter(f => f.session_id === a.p_id);
      const on = dev => db.devices.some(d => d.session_id === a.p_id && d.device === dev && d.status === "active");
      const pubF = f => ({ seat: f.seat, kind: f.kind, page: f.page, free: f.free, since_ms: f.since_ms });
      const seen = db.devices.filter(d => d.session_id === a.p_id && d.seen_ms).map(d => d.seen_ms);
      return { ok: true, now: now(), class_end_ms: seen.length ? Math.max(...seen) : null, away: fl.filter(f => f.end_ms == null && on(f.device)).sort((x, y) => x.since_ms - y.since_ms).map(pubF),
        log: a.p_log ? fl.slice().sort((x, y) => x.since_ms - y.since_ms).map(f => Object.assign(pubF(f), { end_ms: f.end_ms })) : null };
    },
    lesson_poll: (db, a) => {
      const s = db.sessions.filter(x => x.code === a.p_code && x.active)[0]; if (!s) return { ok: false, error: "NO_SESSION" };
      const d = db.devices.find(x => x.session_id === s.id && x.device === a.p_device);
      // 示範：等待中的分頁如果是被模擬平板擋住，直接換它上
      if (d && d.status === "pending") {
        const holder = db.devices.find(x => x.session_id === s.id && x.seat === d.seat && x.status === "active");
        if (!holder || /^sim-/.test(holder.device)) { if (holder) holder.status = "revoked"; d.status = "active"; }
      }
      const valid = Object.keys(s.groups).map(Number).sort((x, y) => x - y);
      if (!d || d.status !== "active") return { ok: true, now: now(), status: d ? d.status : "none", seat: d && d.seat, session: { lesson: s.lesson, label: s.class_label, seats: s.seats, validSeats: valid } };
      d.seen_ms = now();
      const g = +s.groups[d.seat];
      const mine = db.responses.filter(r => r.session_id === s.id && r.owner === "p" + d.seat).map(forStudent);
      const grp = db.responses.filter(r => r.session_id === s.id && r.owner === "g" + g).map(forGroup);
      const voices = db.responses.filter(r => r.session_id === s.id && r.page === "2-6" && !r.hidden && r.owner[0] === "p" && +s.groups[r.owner.slice(1)] === g && JSON.stringify(r.sent || r.data || {}) !== "{}").map(r => r.sent || r.data);
      return { ok: true, now: now(), status: "active", seat: d.seat, group: g,
        session: { lesson: s.lesson, label: s.class_label, seats: s.seats, groups: s.groups, reps: s.reps, ai_ops: s.ai_ops, state: s.state, rev: s.rev }, mine, grp, voices };
    },
    lesson_save: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err };
      const err = can(c.s, a.p_page, a.p_kind, a.p_part, a.p_slot, c.seat, c.g); if (err) return { ok: false, error: err };
      const r = row(db, c.s.id, a.p_page, a.p_kind === "g" ? "g" + c.g : "p" + c.seat, true);
      if (a.p_req && r.last_req === a.p_req) return { ok: true, dup: true, sent_ms: r.sent_ms };
      if (a.p_part === "ai" && r.data && r.data.ai && r.data.ai.handed) return { ok: false, error: "AI_LOCKED" };
      r.data = a.p_part ? Object.assign({}, r.data, { [a.p_part]: a.p_value }) : (a.p_value || {});
      if (a.p_send) { r.sent = clone(r.data); r.sent_ms = now(); }
      r.updated_ms = now(); r.updated_by = c.seat; r.last_req = a.p_req;
      return { ok: true, sent_ms: r.sent_ms };
    },
    lesson_sort_submit: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err };
      const err = can(c.s, "1-5", "g", null, "1-5", c.seat, c.g); if (err) return { ok: false, error: err };
      const r = row(db, c.s.id, "1-5", "g" + c.g, true), att = r.attempts || [];
      if (a.p_req && r.last_req === a.p_req && att.length) {
        const last = att[att.length - 1];
        return { ok: true, orderOk: last.orderOk, descOk: last.descOk, left: 2 - att.length };
      }
      if (att.length >= 2 || att.some(x => x.orderOk && x.descOk)) return { ok: false, error: "NO_TRIES" };
      const k = sortKey(), opened = (c.s.state.pages["1-5"] || {}).openedAt || now();
      const at = { order: a.p_order, desc: a.p_desc, orderOk: JSON.stringify(a.p_order) === JSON.stringify(k.order), descOk: JSON.stringify(a.p_desc) === JSON.stringify(k.desc), ms: now() - opened, n: att.length + 1, by: c.seat };
      r.attempts = att.concat([at]); r.data = { order: a.p_order, desc: a.p_desc }; r.sent = clone(r.data); r.sent_ms = now(); r.last_req = a.p_req;
      return { ok: true, orderOk: at.orderOk, descOk: at.descOk, left: 2 - r.attempts.length };
    },
    lesson_draw_cards: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err };
      const err = can(c.s, "2-7", "g", null, "2-7a", c.seat, c.g); if (err) return { ok: false, error: err };
      const r = row(db, c.s.id, "2-7", "g" + c.g, true), d = r.data || {};
      if (a.p_req && r.last_req === a.p_req) return { ok: true, cards: d.cards }; // 同一次再送：上一次其實有成功，不多抽
      if (a.p_swap == null) {
        if (d.cards && d.cards.length === 2) return { ok: true, cards: d.cards };
        d.cards = seededShuffle([1, 2, 3, 4, 5, 6], uid()).slice(0, 2);
      } else {
        if (d.swap) return { ok: false, error: "NO_SWAP" };
        if (!(d.cards || []).includes(a.p_swap)) return { ok: false }; // 要換的卡不在手上
        const pick = [1, 2, 3, 4, 5, 6].filter(x => !d.cards.includes(x))[Math.floor(Math.random() * 4)];
        d.cards = d.cards.map(x => x === a.p_swap ? pick : x); d.swap = { from: a.p_swap, to: pick, reason: a.p_reason || "" };
      }
      r.data = d; r.updated_ms = now(); r.updated_by = c.seat; r.last_req = a.p_req; return { ok: true, cards: d.cards };
    },
    /* 課後頁（缺席補課、課後回看）：每個座號整堂課一把鑰匙（連結）和一組 8 碼任務碼，老師開放的設定在課堂狀態的 makeup。
       示範版不擋任務碼連續猜錯。這五支用到 js/makeup.js 的函式，只能在執行時才用（有的測試單獨載這支檔案）。 */
    lesson_pass_issue: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err === "NOT_ACTIVE" ? "NO_DEVICE" : c.err }; // 網站還沒有用到這一支
      if (!passOpen(c.s)) return { ok: false, error: "NOT_OPEN" };
      const k = passKeys(db, c.s.id, c.seat); return { ok: true, key: k.key, code: k.code, until: passUntil(c.s), now: now() };
    },
    // 不必先開放：控制台先領到鑰匙，確定功能能用，才寫開放的設定
    lesson_teacher_pass_issue: (db, a) => {
      const s = db.sessions.find(x => x.id === a.p_id); if (!s) return { ok: false, error: "NO_SESSION" };
      if (s.archived) return { ok: false, error: "ARCHIVED" };
      const seats = a.p_seats, known = new Set(makeupRoster(s).map(x => x.seat));
      if (!Array.isArray(seats) || !seats.length || seats.length > 60) return { ok: false, error: "BAD_INPUT" };
      if (!seats.every(n => known.has(n))) return { ok: false, error: "BAD_SEAT" };
      return { ok: true, now: now(), list: seats.map(seat => { const k = passKeys(db, s.id, seat); return { seat, key: k.key, code: k.code }; }) };
    },
    // 下課了也打得開（lesson_poll 只找上課中的）。課堂狀態只回需要的欄位，不回名單、缺席、離開紀錄和各組分數
    lesson_pass_open: (db, a) => {
      const { k, s } = passFind(db, a); if (!s || !passOpen(s)) return { ok: false, error: "NOT_FOUND" };
      const st = s.state, me = makeupRoster(s).find(x => x.seat === k.seat); if (!me) return { ok: false, error: "NOT_FOUND" };
      const own = db.responses.filter(r => r.session_id === s.id && r.owner === "p" + k.seat && !r.page.includes("~"));
      const team = me.absent ? [] : db.responses.filter(r => r.session_id === s.id && r.owner === "g" + me.g && !r.page.includes("~"));
      const pages = clone(st.pages || {});
      Object.entries(pages).forEach(([id, x]) => {
        ["scores", "hist", "duel", "now", "share"].forEach(f => delete x[f]);
        if (!own.some(r => r.page === id && r.sent)) ["answer", "answers", "why", "published"].forEach(f => delete x[f]); // 還沒交就不給答案
      });
      const state = { page: st.page, pages, makeup: { until: passUntil(s) } };
      ["draftId", "classKey", "products", "resetAt"].forEach(f => { if (st[f] !== undefined) state[f] = st[f]; });
      return { ok: true, now: now(), status: "active", seat: k.seat, group: me.g, absent: me.absent, key: a.p_key ? null : k.key,
        until: passUntil(s), writable: st.makeup.pages || [], pages: st.makeup.all ? null : Object.keys(pages).filter(id => pages[id].at),
        session: { lesson: s.lesson, label: s.class_label, seats: s.seats, groups: Object.fromEntries(Object.entries(s.groups).filter(([, g]) => +g === me.g)), reps: {}, ai_ops: {}, state, rev: s.rev },
        mine: own.map(forPass), grp: team.map(forGroup), voices: [] };
    },
    lesson_pass_save: (db, a) => {
      if (!a.p_part && (!a.p_value || typeof a.p_value !== "object" || Array.isArray(a.p_value))) return { ok: false, error: "TOO_LARGE" };
      const { k, s } = passFind(db, { p_key: a.p_key }); if (!s || !passOpen(s)) return { ok: false, error: "NOT_FOUND" };
      const old = row(db, s.id, a.p_page, "p" + k.seat, false), x = pstate(s.state, a.p_page);
      // 上一次其實有存到、只是回覆沒收到：要排在其他檢查前面，不然交出後立刻鎖住的頁會變成「沒有送出」
      if (old && a.p_req && old.last_req === a.p_req) return { ok: true, dup: true, sent_ms: old.sent_ms, updated_ms: old.updated_ms, until: passUntil(s) };
      if (!(passUntil(s) > now()) || !(s.state.makeup.pages || []).includes(a.p_page)) return { ok: false, error: "CLOSED", until: passUntil(s) };
      // 只擋老師現在給全班、或停給某一組看的那一頁。留著補交的頁也一直開著，但老師已經在上別頁了
      if (s.active && x.open && (s.state.page === a.p_page || Object.values(s.state.hold || {}).includes(a.p_page))) return { ok: false, error: "IN_CLASS" };
      if (old && old.sent && x.published) return { ok: false, error: "READ_ONLY" }; // 交過又看過答案
      if ((old ? old.updated_ms : null) !== (a.p_seen ?? null)) return { ok: false, error: "STALE", row: old ? forPass(old) : null }; // 別的地方改過
      const r = old || row(db, s.id, a.p_page, "p" + k.seat, true);
      r.data = a.p_part ? Object.assign({}, r.data, { [a.p_part]: a.p_value }) : a.p_value;
      if (a.p_send) { r.sent = clone(r.data); r.sent_ms = now(); }
      r.updated_ms = now(); r.updated_by = k.seat; r.last_req = a.p_req;
      return { ok: true, sent_ms: r.sent_ms, updated_ms: r.updated_ms, until: passUntil(s) };
    },
    // 同一班較早的課堂裡，還開著、自己還有沒交的
    lesson_pass_pending: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err };
      const key = c.s.state.classKey, t = now();
      const list = !key ? [] : db.sessions.filter(s => s.id !== c.s.id && s.state.classKey === key && s.created_at < c.s.created_at && !s.archived && passOpen(s) && passUntil(s) > t && makeupRoster(s).some(x => x.seat === c.seat))
        .sort((x, y) => x.created_at.localeCompare(y.created_at)).flatMap(s => {
          const left = (s.state.makeup.pages || []).filter(id => !(row(db, s.id, id, "p" + c.seat, false) || {}).sent).length;
          if (!left) return [];
          const k = passKeys(db, s.id, c.seat);
          return [{ lesson: s.lesson, page: "*", until: passUntil(s), left, key: k.key, code: k.code }];
        });
      return { ok: true, list, now: t };
    },
    /* Karel 作業（一整份、一題一題開放）：示範版。正式的在資料庫，規則一樣 */
    lesson_work_issue: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err };
      const w = workClass(db, c.s.state.classKey) && workOf(db, c.s.state.classKey, a.p_work);
      if (!w) return { ok: false, error: "NO_CLASS" };
      if (!Object.keys(w.items).length) return { ok: false, error: "NOT_OPEN" };
      workSync(db); const k = workKey(db, w, c.seat);
      return { ok: true, key: k.key, code: k.code, work: w.work, seat: c.seat, items: workItems(db, w, c.seat, false), now: now() };
    },
    lesson_work_open: (db, a) => {
      const k = (db.workKeys || []).find(x => a.p_key ? x.key === a.p_key : a.p_code && x.code === String(a.p_code).replace(/[\s-]/g, "").toUpperCase());
      const w = k && db.work.find(x => x.id === k.work), c = w && workClass(db, w.key); if (!c) return { ok: false, error: "NOT_FOUND" };
      workSync(db);
      return { ok: true, key: a.p_key ? null : k.key, work: w.work, label: c.label, seat: k.seat, items: workItems(db, w, k.seat, true), now: now() };
    },
    lesson_work_save: (db, a) => {
      const k = (db.workKeys || []).find(x => x.key === a.p_key), w = k && db.work.find(x => x.id === k.work);
      if (!w || !workClass(db, w.key)) return { ok: false, error: "NOT_FOUND" };
      const gate = workGate(w.items[a.p_page]); if (gate !== "open") return { ok: false, error: gate.toUpperCase() };
      const r = workRow(db, w, a.p_page, k.seat, true);
      r.data = clone(a.p_value); if (a.p_send) { r.sent = clone(r.data); r.sent_ms = now(); } r.updated_ms = now();
      // 這一班還開著的那一節也換成最新的
      db.sessions.filter(s => s.active && !s.archived && s.state.classKey === w.key && s.lesson === 8100 + +a.p_page[2] && s.groups[k.seat]).forEach(s => {
        const x = row(db, s.id, a.p_page, "p" + k.seat, true); Object.assign(x, { data: clone(r.data), sent: clone(r.sent), sent_ms: r.sent_ms, updated_ms: r.updated_ms, updated_by: k.seat });
      });
      return { ok: true, sent_ms: r.sent_ms };
    },
    lesson_teacher_work: (db, a) => {
      const c = workClass(db, a.p_class_key), w = c && workOf(db, a.p_class_key, a.p_work); if (!c) return { ok: false, error: "NO_CLASS" };
      workSync(db);
      return { ok: true, now: now(), label: c.label, roster: clone(c.roster), items: WORK_PAGES.map(page => ({ page, gate: workGate(w.items[page]), open: !!(w.items[page] || {}).open, until: (w.items[page] || {}).until || null,
        seats: (db.workRows || []).filter(r => r.work === w.id && r.page === page).sort((x, y) => x.seat - y.seat).map(r => ({ seat: r.seat, state: workState(r.sent), result: r.sent && r.sent.result, sent_ms: r.sent_ms, updated_ms: r.updated_ms,
          edited: JSON.stringify(r.data) !== JSON.stringify(r.sent), extra: Object.fromEntries(Object.entries((r.sent && r.sent.extra) || {}).filter(([, v]) => v && v.at).map(([id, v]) => [id, v.result])) })) })) };
    },
    lesson_teacher_work_set: (db, a) => {
      const w = workClass(db, a.p_class_key) && workOf(db, a.p_class_key, a.p_work); if (!w) return { ok: false, error: "NO_CLASS" };
      if (!WORK_PAGES.includes(a.p_page) || a.p_until > now() + 200 * 864e5) return { ok: false, error: "BAD_INPUT" };
      w.items[a.p_page] = { open: !!a.p_open, until: a.p_until || null }; return { ok: true, now: now(), gate: workGate(w.items[a.p_page]), until: a.p_until || null };
    },
    lesson_teacher_work_code: (db, a) => {
      const w = workOf(db, a.p_class_key, a.p_work); workSync(db);
      return { ok: true, rows: (db.workRows || []).filter(r => r.work === w.id && r.page === a.p_page).sort((x, y) => x.seat - y.seat).map(r => ({ seat: r.seat, data: r.data, sent: r.sent, sent_ms: r.sent_ms })) };
    },
    lesson_teacher_work_keys: (db, a) => {
      const c = workClass(db, a.p_class_key), w = c && workOf(db, a.p_class_key, a.p_work); if (!c) return { ok: false, error: "NO_CLASS" };
      if (a.p_renew != null) { if (!c.roster.includes(a.p_renew)) return { ok: false, error: "BAD_INPUT" }; db.workKeys = (db.workKeys || []).filter(k => !(k.work === w.id && k.seat === a.p_renew)); }
      return { ok: true, label: c.label, list: c.roster.map(seat => { const k = workKey(db, w, seat); return { seat, key: k.key, code: k.code }; }) };
    }
  };
  /* 「老師登入裝置」清單裡的其他裝置：假的兩台，登出後就記在 db.others，不會再出現 */
  const otherDevices = db => db.others || [
    { id: "demo-phone", me: false, label: "iPhone・Safari", shared: false, created_ms: now() - 6 * DAY, seen_ms: now() - 2 * 60 * MIN },
    { id: "demo-room", me: false, label: "Windows・Chrome", shared: true, created_ms: now() - 5 * 60 * MIN, seen_ms: now() - 4 * 60 * MIN }
  ];
  const dropOthers = db => { const n = otherDevices(db).length; db.others = []; return n; };
  const passOpen = s => !!s.state.makeup && s.state.makeup.review !== false;
  const passUntil = s => { const v = s.state.makeup && s.state.makeup.until; return v == null ? null : +v; };
  function passFind(db, a) {
    const code = String(a.p_code || "").replace(/\s/g, "").toUpperCase();
    const k = (db.passes || []).find(x => a.p_key ? x.key === a.p_key : code && x.code === code), s = k && db.sessions.find(x => x.id === k.session_id && !x.archived);
    return { k, s };
  }
  /* 這個座號整堂課的鑰匙：由課堂和座號算出來，重領幾次都一樣 */
  function passKeys(db, sid, seat) {
    db.passes = db.passes || [];
    let k = db.passes.find(x => x.session_id === sid && x.seat === seat);
    if (!k) {
      const make = (chars, n, salt) => Array.from({ length: n }, (_, i) => seededShuffle([...chars], [sid, seat, salt, i].join(":"))[0]).join("");
      let salt = 0, c;
      do c = make("ABCDEFGHJKMNPQRSTUVWXYZ23456789", 8, "code" + salt++); while (db.passes.some(x => x.code === c));
      k = { key: make("0123456789abcdef", 24, "key"), code: c, session_id: sid, seat }; db.passes.push(k);
    }
    return k;
  }
  const WORK_PAGES = ["kl5-1", "kl6-1", "kl7-1", "kl8-1"];
  const workClass = (db, key) => key ? db.classes.find(c => c.class_key === key && !c.archived_at) || null : null;
  function workOf(db, key, work) { db.work = db.work || []; let w = db.work.find(x => x.key === key && x.work === work); if (!w) { w = { id: uid(), key, work, items: {} }; db.work.push(w); } return w; }
  function workRow(db, w, page, seat, create) { db.workRows = db.workRows || []; let r = db.workRows.find(x => x.work === w.id && x.page === page && x.seat === seat); if (!r && create) { r = { work: w.id, page, seat, data: {}, sent: null, sent_ms: null, updated_ms: 0 }; db.workRows.push(r); } return r; }
  function workKey(db, w, seat) {
    db.workKeys = db.workKeys || []; let k = db.workKeys.find(x => x.work === w.id && x.seat === seat);
    if (!k) { const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; k = { work: w.id, seat, key: uid().replace(/-/g, "").slice(0, 24), code: Array.from({ length: 8 }, () => abc[Math.floor(Math.random() * abc.length)]).join("") }; db.workKeys.push(k); }
    return k;
  }
  const workGate = it => !it ? "locked" : it.open && (!it.until || it.until > now()) ? "open" : "closed";
  const workState = sent => !sent || typeof sent.code !== "string" ? "none" : /^([1-9]\d*) \/ \1 通過/.test(sent.result || "") ? "pass" : "fail";
  function workItems(db, w, seat, full) {
    return WORK_PAGES.map(page => {
      const r = workRow(db, w, page, seat, false), gate = workGate(w.items[page]);
      return Object.assign({ page, gate, until: (w.items[page] || {}).until || null, state: workState(r && r.sent), draft: !!r && JSON.stringify(r.data) !== JSON.stringify(r.sent) },
        full && gate !== "locked" ? { data: r ? clone(r.data) : null, sent: r ? clone(r.sent) : null, sent_ms: r ? r.sent_ms : null } : {});
    });
  }
  // 課堂寫的抄到作業（正式資料庫是存檔當下由觸發器抄）
  function workSync(db) {
    db.sessions.filter(s => workClass(db, s.state.classKey)).forEach(s => db.responses.filter(r => r.session_id === s.id && WORK_PAGES.includes(r.page) && /^p\d+$/.test(r.owner) && r.data && Object.keys(r.data).length).forEach(r => {
      const x = workRow(db, workOf(db, s.state.classKey, "karel-1"), r.page, +r.owner.slice(1), true); if (r.updated_ms <= x.updated_ms) return;
      Object.assign(x, { data: clone(r.data), sent: clone(r.sent) || x.sent, sent_ms: r.sent_ms || x.sent_ms, updated_ms: r.updated_ms });
    }));
  }
  function workSeed(db, s) {
    const page = "kl" + (s.lesson - 8100) + "-1"; if (!WORK_PAGES.includes(page) || !workClass(db, s.state.classKey)) return;
    workSync(db); const w = workOf(db, s.state.classKey, "karel-1");
    (db.workRows || []).filter(r => r.work === w.id && r.page === page && s.groups[r.seat]).forEach(r => Object.assign(row(db, s.id, page, "p" + r.seat, true), { data: clone(r.data), sent: clone(r.sent), sent_ms: r.sent_ms, updated_ms: r.updated_ms, updated_by: r.seat }));
  }

  rpc = async function (fn, args) {
    if (TRY) await TRY.gate();
    await new Promise(r => setTimeout(r, 60));
    if (TRY && TRY.stopped()) return TRY.NEVER;
    const h = H[fn]; if (!h) return { ok: false, error: "SERVER", detail: "示範模式沒有 " + fn };
    const r = await transact(db => h(db, args || {}));
    // 等控制台自己的「已儲存」收掉再提醒，才不會疊在一起
    if (TRY && fn === "lesson_teacher_set_notes" && r && r.ok) setTimeout(() => { if (!TRY.stopped()) toast("試上改的提詞和便條不會留下，要留請回老師頁改"); }, 2700);
    return r;
  };

  /* ---------- 學生分頁：網址帶 &seat=座號 就直接用那個座號登入（方便一次開好幾台） ---------- */
  const seatQ = +q.get("seat"), codeQ = (q.get("c") || "").replace(/\D/g, "");
  if (seatQ && codeQ && (TRY ? TRY.role === "student" : !/teacher\.html$/.test(location.pathname))) {
    let dev = LS.get("lesson-device", null); if (!dev) { dev = uid(); LS.set("lesson-device", dev); }
    // 先排進隊伍，後面的 rpc 會等它做完
    transact(db => {
      // 這個座號被「全班平板登入」的模擬平板佔著，就直接讓給這個分頁，不必老師再按允許
      const s = db.sessions.filter(x => x.code === codeQ && x.active)[0];
      if (s) db.devices.forEach(d => { if (d.session_id === s.id && d.seat === seatQ && d.status === "active" && /^sim-/.test(d.device) || d.session_id === s.id && d.device === dev && d.status === "pending") d.status = "revoked"; });
      H.lesson_join(db, { p_code: codeQ, p_seat: seatQ, p_device: dev });
    });
  }

  /* ---------- 老師控制台的示範工具：全班登入、模擬這一頁的作答、開學生平板 ---------- */
  window.DEMO_TOOLS = {
    panel(p) {
      const s = T.session; if (!s) return "";
      const seats = sessionSeatNumbers(s), base = new URL(TRY ? "try-student.html" : "index.html", location.href).href.split("?")[0];
      const G = groupSeats(s.groups || {});
      // 「加兩個班」是給跨班對照看的：試上時那個區塊有開才放這一顆，正式網站上不提還沒開放的東西
      const more = !TRY || typeof recOn === "function" && recOn("compare");
      return `<details class="box demo-box" id="d-demo" open><summary>${TRY ? "試上工具" : "示範工具（只在本機預覽）"}</summary><div class="stack" style="margin-top:8px">
        <div class="row"><button class="btn" data-demo="login">全班平板登入</button><button class="btn gold" data-demo="sim" ${answerable(p) ? "" : "disabled"}>模擬全班作答這一頁</button><button class="btn ghost sm" data-demo="away">模擬 3 人離開</button><button class="btn ghost sm" data-demo="wipe">${TRY ? "清空，重新開始" : "清空示範資料"}</button>${TRY ? `<button class="btn ghost sm" data-demo="end">結束試上</button>` : ""}</div>
        <div class="row"><button class="btn ghost sm" data-demo="past" ${pastLessons(s.lesson).length ? "" : "disabled"}>補齊這門課前面幾節</button>${more ? `<button class="btn ghost sm" data-demo="classes">加兩個班上同一節</button>` : ""}</div>
        <p class="small muted">${more ? "這兩顆用來看「資料」分頁的合併與跨班結果" : "用來看需要前面幾節內容的地方，例如下課後的學習紀錄、開課時帶入上一節"}：補出來的課堂都已結束、日期較早，作答是隨機的範例，不影響現在這一堂。</p>
        <p class="small muted">「模擬全班作答」會替每個人或每組填一份範例答案並送出，投影就看得到結果。要自己操作學生畫面，點下面的座號開一台平板（新分頁）。${TRY ? "用完請按「結束試上」，這台電腦才不會留下試上的課堂、作答和答案。" : ""}</p>
        <div class="demo-seats">${Object.entries(G).map(([g, S]) => `<span><b>第 ${g} 組</b>${S.map(n => `<a href="${base}?c=${s.code}&seat=${n}" target="_blank" rel="noopener">${n}</a>`).join("")}</span>`).join("")}</div></div></details>`;
    }
  };
  document.addEventListener("click", async e => {
    const t = e.target.closest("[data-demo]"); if (!t) return;
    const a = t.dataset.demo;
    if (TRY && a === "end") { await TRY.end(); return; }
    if (TRY && a === "wipe") { await TRY.restart(); return; }
    if (a === "wipe") { if (!confirm("清空所有示範資料（課堂、作答），回到剛開始的樣子？")) return; localStorage.removeItem(KEY); location.href = location.pathname; return; }
    if (a === "past" || a === "classes") { await addOldSessions(a); return; }
    const sid = T.sid, p = a === "sim" ? curP() : null;
    const msg = await transact(db => {
      const s = db.sessions.find(x => x.id === sid); if (!s) return;
      if (a === "login") {
        Object.keys(s.groups).map(Number).forEach(seat => { if (!db.devices.some(d => d.session_id === s.id && d.seat === seat && d.status === "active")) db.devices.push({ session_id: s.id, device: "sim-" + seat + "-" + uid().slice(0, 6), seat, status: "active", created_ms: now(), seen_ms: now() }); });
        return "全班已登入（模擬）";
      }
      /* 模擬離開：兩人切到別的畫面（一人已回來）、一人用 Gemini；沒有登入的平板就先全班登入 */
      if (a === "away") {
        if (TRY && focusConf(s.state).off) return "試上預設關閉離開提醒。先在「離開提醒」打開，再按一次才看得到";
        const devs = db.devices.filter(d => d.session_id === s.id && d.status === "active").sort((x, y) => x.seat - y.seat);
        if (devs.length < 3) return "先按「全班平板登入」";
        const t = now(), page = s.state.page || "", pick = [devs[1], devs[Math.floor(devs.length / 2)], devs[devs.length - 1]];
        db.focus = (db.focus || []).filter(f => !(f.session_id === s.id && f.end_ms == null && pick.some(d => d.device === f.device)));
        db.focus.push({ session_id: s.id, device: pick[0].device, seat: pick[0].seat, page, kind: "hidden", free: false, since_ms: t - 20000, end_ms: null });
        db.focus.push({ session_id: s.id, device: pick[1].device, seat: pick[1].seat, page, kind: "blur", free: false, since_ms: t - 95000, end_ms: t - 30000 });
        db.focus.push({ session_id: s.id, device: pick[1].device, seat: pick[1].seat, page, kind: "blur", free: false, since_ms: t - 8000, end_ms: null });
        db.focus.push({ session_id: s.id, device: pick[2].device, seat: pick[2].seat, page, kind: "gemini", free: false, since_ms: t - 40000, end_ms: null });
        return "已模擬：兩人離開、一人用 Gemini";
      }
      if (a === "sim") { const n = simulate(db, s, p); return n ? `已模擬 ${n} 份作答` : "這一頁沒有可以模擬的作答"; }
    });
    if (typeof msg === "string") { toast(msg); refresh(); } // 試上空間滿了會回錯誤物件，js/try.js 已經提示過
  });

  /* ---------- 模擬作答 ---------- */
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const PRODUCT_PAINS = { "手搖飲杯": "走路時還拿著課本，飲料很難拿穩", "無線耳機（含充電盒）": "收進充電盒時常掉一隻到座位底下", "水壺": "下午水喝完了，又不方便離開座位裝水", "書包": "要找悠遊卡時得把東西全部翻出來", "小卡卡冊": "卡片放進卡套時一直卡在袋口", "遊戲手把": "手比較小，有一個鍵要換握法才按得到" };
  function simulate(db, s, p) {
    const G = groupSeats(s.groups), seats = Object.keys(s.groups).map(Number), t0 = now() - 60000;
    let n = 0;
    const put = (owner, data, extra) => { const r = row(db, s.id, p.id, owner, true); r.data = data; r.sent = clone(data); r.sent_ms = t0 + Math.floor(Math.random() * 55000); r.updated_ms = now(); Object.assign(r, extra || {}); n++; return r; };
    const prodOf = g => (s.state.products && s.state.products[g]) || PRODUCTS[(g - 1) % PRODUCTS.length];
    const ownRow = (page, g) => row(db, s.id, page, "g" + g, false);
    if (p.scope !== "g") {
      seats.forEach(seat => {
        const g = +s.groups[seat];
        const tool = typeof toolOf === "function" && toolOf(p);
        if (tool && tool.demo) { const d = tool.demo(p, { seat, g, state: s.state }); if (d) put("p" + seat, d); return; }
        switch (p.type) {
          case "vote": put("p" + seat, { choice: p.options.length === 2 ? (Math.random() < .8 ? p.options[1] : p.options[0]) : (Math.random() < .6 ? p.options[0] : pick(p.options)) }); break;
          case "wall": put("p" + seat, { text: pick(p.id === "2-1" ? ["出國旅行的人，在飯店想喝熱水的時候會用", "上班族，在辦公室泡茶時會用", "爬山的人，想少背一點重量的時候", "小學生，在午休時喝一點水", "長輩出門散步，口渴時喝一點"] : ["珍珠卡在吸管，吸到臉都紅了", "耳機掉進捷運月台縫", "書包拉鍊卡住，上課遲到", "水壺打翻在課本上", "卡冊放卡時把卡片折到", "手把按鍵太遠按不到"]) }); break;
          case "presort": { const ok = Math.random() < .55; const o = STAGES.slice(); if (!ok) { const i = Math.floor(Math.random() * 5); [o[i], o[i + 1]] = [o[i + 1], o[i]]; } put("p" + seat, { order: o }); break; }
          case "wsq": put("p" + seat, simWSQ(p)); break;
          case "feedback": put("p" + seat, { a: p.questions.map((_, i) => pick(["我覺得是測試修正，因為大家急著上線，結果 bug 很多。", "第 3 列放錯，調查困擾應該在規劃，因為規劃要先找出使用者的問題。", "手指不靈活的人，在拿迴紋針這種小東西的時候，需要東西大一點、好抓。我是從手套挑戰第一輪知道的，戴手套時迴紋針一直拿不起來。", "我相信第 2 條，因為心聲卡有人寫過；我還不相信第 5 條，因為沒有資料。", "我們請 AI 列需求，然後用心聲卡逐條檢查。"])) }); break;
          case "survey": put("p" + seat, { conf: pick(p.items[0].options), verify: pick(["問家人", "上網找兩個來源比對", "自己觀察使用的人"]), how: [pick(p.items[2].options)], role: pick(p.items[3].options) }); break;
          case "glove": {
            const r = () => Math.random() < .55 ? "順利完成" : Math.random() < .7 ? "卡住了" : "時間到沒做完";
            const ops = n => gloveOpOf(pstate(s.state, p.id), G[g] || [], n, g) === seat;
            const why = i => GLOVE_REASONS[i].filter(() => Math.random() < .35).slice(0, 2);
            const rnd = (n, first) => { const o = {}; [first, r(), r()].forEach((a, i) => { o["a" + i] = a; if (a === "卡住了") { const c = why(i); o["c" + i] = c.length ? c : [GLOVE_REASONS[i][0]]; } }); if (ops(n)) o.op = true; return o; };
            put("p" + seat, { r1: rnd(1, r()), r2: rnd(2, Math.random() < .3 ? "順利完成" : "卡住了") }); break;
          }
          case "voice": { const pr = prodOf(g); const ex = VOICE_EXAMPLES[pr] || ["上課時要用", "某個動作卡住了", "希望能順利做到"]; put("p" + seat, { product: pr, a: ex.slice(), unused: Math.random() < .2 }); break; }
          case "tricolor": { const c = p.id === "2-9a" ? pick(["green", "green", "yellow"]) : p.id === "2-9b" ? pick(["red", "red", "yellow"]) : pick(["yellow", "red", "yellow"]); put("p" + seat, { c, why: { green: "長條圖第二輪真的比較多組卡住，對得到資料。", yellow: "聽起來有可能，但我們班沒有資料，要再問人。", red: "把一群人說成都一樣，沒有證據。" }[c] }); break; }
        }
      });
      if (p.type === "voice") Object.keys(G).forEach(g => { if (!(s.state.products || {})[g]) { const r = row(db, s.id, "2-6", "g" + g, true); r.data = { groupProduct: prodOf(+g) }; r.sent = clone(r.data); r.sent_ms = now(); } });
      return n;
    }
    Object.keys(G).forEach(gs => {
      const g = +gs, og = "g" + g, pr = prodOf(g);
      const tool = typeof toolOf === "function" && toolOf(p);
      if (tool && tool.demo) { const d = tool.demo(p, { g, state: s.state }); if (d) put(og, d); return; }
      switch (p.type) {
        case "sort": {
          const k = sortKey(), wrong = Math.random() < .4;
          const bad = { order: k.order.slice(), desc: k.desc.slice() }; if (wrong) { [bad.desc[2], bad.desc[3]] = [bad.desc[3], bad.desc[2]]; }
          const att = [{ order: bad.order, desc: bad.desc, orderOk: true, descOk: !wrong, ms: 60000 + g * 9000, n: 1 }];
          if (wrong && Math.random() < .8) att.push({ order: k.order, desc: k.desc, orderOk: true, descOk: true, ms: 150000 + g * 7000, n: 2 });
          put(og, { order: att[att.length - 1].order, desc: att[att.length - 1].desc }, { attempts: att }); break;
        }
        case "judge": { const ans = judgeAnswers(s) || p.rows.map(() => ({ v: "對" })); put(og, { rows: ans.map((a, i) => Math.random() < .7 ? { v: a.v, to: a.to, basis: DESC_ORDER[i], rewrite: a.v === "籠統" ? "選握起來不滑手的材質，重量控制在 100 公克內" : "" } : { v: "對", basis: DESC_ORDER[i] }) }); break; }
        case "form":
          if (p.id === "1-8") put(og, { product: { choice: pr }, pain: PRODUCT_PAINS[pr] || "用起來不方便", stages: ["訪問同學什麼時候最不方便", "畫 3 種改法的草圖，查市面產品", "想要搭配什麼配件", "決定尺寸和材料", "請同學試用一週，看哪裡還卡", "先做 10 個給班上試用"] });
          else { const own = ownRow("2-7", g); const needs = ((own && own.data && own.data.needs) || []).map(x => `${x.who}在${x.when}，需要${x.need}`); put(og, { target: pick(["每天搭公車上學的國中生", "下午有體育課的學生", "放學要去補習的學生"]), basis: pick(["使用情境", "通勤方式", "每天用多久"]), needs: needs.length >= 3 ? needs.slice(0, 3) : ["一手就能打開", "放進書包不會漏", "下午也有水喝"], needSrc: [1, 2, 3] }); }
          break;
        case "rubric": put(og, { stars: p.items.map(() => 1 + Math.floor(Math.random() * 3)), suggest: pick(["如果是我，我會把「試產」改成先做 5 個給班上試用一週。", "如果是我，我會把規劃寫得更具體：要問誰、問什麼。", "如果是我，我會把細部設計補上尺寸和材料。"]) }); break;
        case "cards": put(og, { cards: [1 + (g % 6), 1 + ((g + 2) % 6)], needs: [
          { who: "上課一整天的學生", when: "下午在座位上", need: "不用離開座位也有水喝", src: { voice: [1], glove: false } },
          { who: "只能用一隻手的人", when: "在公車上抓吊環時", need: "單手就能打開和蓋好", src: { role: [1 + (g % 6)], glove: true } },
          { who: "手指沒什麼力氣的人", when: "要轉開蓋子時", need: "不用很大力也能打開", src: { role: [2], guess: Math.random() < .3 } }] }); break;
        case "needcheck": put(og, { pick: Math.floor(Math.random() * 3), check: { c: [true, Math.random() < .7, Math.random() < .6], suggest: pick(["「在什麼情況下」可以寫得更具體，例如哪一節課。", "這條比較像做法（加大容量），可以改成要達成什麼。", "建議標出是哪一張心聲卡說的。"]) } }); break;
        case "aicompare": { const lines = ["通勤族：需要單手就能打開", "長輩：需要不用很大力就能轉開", "學生：需要放進書包不會漏水", "運動的人：需要手濕也能拿穩", "上班族：需要大容量", "女生：需要粉紅色的外觀"]; const j = {}; lines.forEach((l, i) => { j[l] = { t: i < 3 ? "有" : "沒有", c: i < 2 ? "green" : i < 4 ? "yellow" : "red" }; }); put(og, { ai: { raw: lines.join("\n"), lines, handed: true }, judge: j }); break; }
        case "pickone": put(og, { line: "女生：需要粉紅色的外觀", c: "red", why: "把所有女生說成一樣，我們的心聲卡也沒有人提到顏色。" }); break;
      }
    });
    return n;
  }
  /* ---------- 補課堂：同一班的前面幾節、別班的同一節（給學習紀錄、課程成績表、跨班對照看畫面用） ----------
     補出來的一律「已結束」而且日期比現在這一堂早：不然班級的固定網址（lesson_find）會改接到舊課，班級卡的「上次」也會跟著錯。 */
  const MIN = 60000, DAY = 24 * 60 * MIN, CLASS_MIN = 45;
  // 同一門課、同一個版本，排在這一節之前的節次
  function pastLessons(n) { const c = courseOfLesson(n); return c ? c.lessons.slice(0, c.lessons.indexOf(+n)).filter(m => lessonV2(m) === lessonV2(n)) : []; }
  // 同一班：先比班級代號，舊課堂沒有代號就比名稱（和 js/records.js 的 recSameClass 同一套）
  const plainName = s => (s.class_label || "").replace(/\s/g, "");
  const sameClass = (a, b) => a.state.classKey ? a.state.classKey === b.state.classKey : plainName(a) === plainName(b);
  /* 要補哪幾堂；已經有的不重複。每一筆：lesson、label、at（開課時間）、full（完整分組）、roster、absent、classKey、profileId、focus（要放的離開紀錄） */
  function oldSessionPlans(db, s, kind) {
    const st = s.state, start = ms(s.created_at);
    let plans;
    if (kind === "past") {
      // 完整分組含今天缺席的人；上課中重新分過組、原本那一組已經不在的，放到第一組
      const ids = groupIds(s.groups), full = Object.assign({}, st.baseGroups, s.groups);
      Object.keys(full).forEach(seat => { if (!ids.includes(+full[seat])) full[seat] = ids[0]; });
      const list = pastLessons(s.lesson);
      plans = list.map((n, i) => ({ lesson: n, label: s.class_label, at: start - (list.length - i) * 7 * DAY, full, absent: [], classKey: st.classKey, profileId: st.profileId, focus: [] }));
    } else {
      const grade = (courseOfLesson(s.lesson) || {}).grade || 9, base = seed().classes[0];
      plans = [2, 3].map(no => ({ lesson: s.lesson, label: `示範班（${GRADE_ZH[grade].slice(0, 2)} ${no} 班）`, at: start - (no - 1) * DAY, full: base.groups,
        absent: no === 3 ? [4, 17] : [], classKey: "DEMO" + grade + no, focus: DEMO_AWAY[no] }));
    }
    return plans.filter(o => !db.sessions.some(x => !x.archived && x.lesson === o.lesson && sameClass({ class_label: o.label, state: { classKey: o.classKey } }, x)));
  }
  /* 兩個示範班的離開紀錄：[第幾台平板, 方式, 上課第幾分鐘, 離開幾秒（null＝到下課都沒回來）, 那一頁可以離開] */
  const DEMO_AWAY = {
    2: [[1, "hidden", 12, 40], [5, "blur", 20, 95], [1, "hidden", 30, 25]],
    3: [[2, "hidden", 8, 130], [7, "gemini", 15, 60], [9, "hidden", 18, 20, true], [12, "blur", 25, 45], [2, "hidden", 41, null]]
  };
  function addOldSession(db, o) {
    const roster = Object.keys(o.full).map(Number).sort((a, b) => a - b), here = roster.filter(n => !o.absent.includes(n));
    const groups = Object.fromEntries(here.map(n => [n, +o.full[n]])), roles = buildRoles(groups, o.lesson), pages = LESSONS[o.lesson].pages;
    const s = { id: uid(), code: code(db), lesson: o.lesson, class_label: o.label, seats: here.length, groups, reps: roles.reps, ai_ops: roles.ai, rev: 1, active: false, created_at: new Date(o.at).toISOString(),
      state: { draftId: uid(), page: pages[pages.length - 1].id, pages: {}, classStart: o.at, classKey: o.classKey, profileId: o.profileId, roster, absent: o.absent.slice(), baseGroups: Object.assign({}, o.full) } };
    db.sessions.push(s);
    const end = o.at + CLASS_MIN * MIN, devs = here.map(seat => ({ session_id: s.id, device: "sim-" + seat + "-" + uid().slice(0, 6), seat, status: "active", created_ms: o.at, seen_ms: end }));
    db.devices.push(...devs);
    // 競賽計分板不收學生作答（answerable 是 false），成績由工具的 demo() 寫進課堂狀態，所以另外算進來
    const list = pages.filter(p => answerable(p) || p.type === "contest");
    list.forEach((p, i) => {
      const at = o.at + Math.round((3 + i * (CLASS_MIN - 5) / list.length) * MIN), x = s.state.pages[p.id] = { open: false, ended: true, openedAt: at };
      // 互評頁要先「發下各組作答」才有東西可以評
      if (p.peer) x.share = Object.fromEntries(groupIds(groups).map(g => [g, (row(db, s.id, p.peer.from, "g" + g, false) || {}).sent || {}]));
      simulate(db, s, p);
      // simulate 記的是現在的時間，搬回那一堂上到這一頁的時候
      const shift = at + MIN - now();
      db.responses.forEach(r => { if (r.session_id === s.id && r.page === p.id) { r.updated_ms += shift; if (r.sent_ms) r.sent_ms += shift; } });
    });
    db.focus = (db.focus || []).concat(o.focus.map(([i, kind, min, secs, free]) => {
      const d = devs[i % devs.length], since = o.at + min * MIN;
      return { session_id: s.id, device: d.device, seat: d.seat, page: list.length ? list[0].id : s.state.page, kind, free: !!free, since_ms: since, end_ms: secs === null ? null : since + secs * 1000 };
    }));
  }
  let adding = false;
  async function addOldSessions(kind) {
    if (adding) return;
    adding = true;
    try {
      const sid = T.sid, find = db => db.sessions.find(x => x.id === sid), db0 = load(), cur = find(db0); if (!cur) return;
      // 教材要先載好才能模擬作答；transact 裡面不能等，所以在外面載。少一節就整批不建
      for (const n of new Set(oldSessionPlans(db0, cur, kind).map(o => o.lesson))) if (!await CourseLoader.ensure(n)) { toast(`${lessonName(n)}的教材載不到，沒有補課堂，請再試一次`); return; }
      const n = await transact(db => { const s = find(db); if (!s) return 0; const plans = oldSessionPlans(db, s, kind); plans.forEach(o => addOldSession(db, o)); return plans.length; });
      if (n && n.ok === false) return; // 試上空間滿了，js/try.js 已經提示過
      if (!n) { toast(kind === "past" ? "前面幾節都已經有課堂了" : "這兩個班都已經有這一節的課堂了"); return; }
      // 重新開一次控制台，「資料」分頁才會重抓課堂清單；訊息留到開好再顯示
      sessionStorage.setItem("pdc-demo-msg", kind === "past" ? `已補上前面 ${n} 節（都已結束）` : `已加上 ${n} 個班的這一節（都已結束）`);
      location.reload();
    } catch (e) { console.warn(e); toast("沒有補成功，可能是這台電腦的" + (TRY ? "試上資料滿了，請按「清空，重新開始」再試" : "示範資料滿了，請按「清空示範資料」再試")); }
    finally { adding = false; }
  }
  /* 給 tools/ui-check.js（全課程畫面檢查）用：一次讓某堂課全班登入、每一頁都模擬作答 */
  window.DEMO_SIM = {
    fill(sid) {
      const db = load(), s = db.sessions.find(x => x.id === sid); if (!s) return 0;
      Object.keys(s.groups).map(Number).forEach(seat => { if (!db.devices.some(d => d.session_id === s.id && d.seat === seat && d.status === "active")) db.devices.push({ session_id: s.id, device: "sim-" + seat + "-" + uid().slice(0, 6), seat, status: "active", created_ms: now(), seen_ms: now() }); });
      let n = 0; LESSONS[s.lesson].pages.forEach(p => { if (answerable(p)) n += simulate(db, s, p); });
      save(db); return n;
    }
  };
  function simWSQ(p) {
    const d = {};
    p.sections.forEach(sec => sec.items.forEach(it => {
      if (it.kind === "order6") d[it.key] = Math.random() < .7 ? STAGES.slice() : STAGES.slice(0, 4).concat([STAGES[5], STAGES[4]]);
      else if (it.kind === "choice") d[it.key] = Math.random() < .75 ? (p.id === "1-3w" ? "測試修正" : it.key === "w2" ? "實地觀察" : "資料分析") : pick(it.options);
      else if (it.kind === "stagepair") { const i = Math.floor(Math.random() * 6); d[it.key] = { stage: STAGES[i], text: DESC_CARDS[DESC_ORDER[i]] }; }
      else if (it.qwall) d[it.key] = pick(p.id === "1-3w" ? ["試產和測試修正差在哪裡？", "為什麼不能直接量產？", "概念發展和系統整體設計怎麼分？", "如果測試發現大問題，要回到哪一個階段？", "細部設計的公差是什麼意思？", "遊戲上線後還能更新，產品可以嗎？"] : ["如果使用者自己也說不清楚，要怎麼訪談？", "資料分析一定要有很多人嗎？", "觀察的時候要不要讓對方知道？", "同理心和猜測差在哪裡？"]);
      else d[it.key] = pick(["因為量產後很難改，先少量試產可以找出問題。", "站在使用者的角度想他會遇到什麼困難。", "還要訪談，問操作的人為什麼卡住。", "做產品做好就很難改，遊戲可以一直更新。"]);
    }));
    return d;
  }

  /* 老師限定資料（答案、追問提示）放在本機的 js/demo-private.js（不進 git、不上線）。
     沒有那個檔案時，示範一樣能跑，只是沒有答案和提示；排序賽的對錯用公開的階段順序判斷。 */
  const PUBLIC_KEY = typeof STAGES === "undefined" ? null : { order: STAGES.slice(), desc: DESC_ORDER.slice() }; // 作業頁（hw.html）不載入課程內容
  const DEMO_PRIVATE = window.DEMO_PRIVATE || (PUBLIC_KEY ? { "1-5": { key: PUBLIC_KEY }, notes: {} } : {});
  /* 正式資料庫裡新版有自己的一份（v2- 開頭）；示範時新舊版共用同一份內容 */
  ["1-6", "1-7", "2-8", "notes"].forEach(k => { if (DEMO_PRIVATE[k] !== undefined && DEMO_PRIVATE["v2-" + k] === undefined) DEMO_PRIVATE["v2-" + k] = DEMO_PRIVATE[k]; });

  /* 頁面角落的示範標記 */
  addEventListener("load", () => {
    const b = document.createElement("div"); b.className = "demo-badge";
    b.innerHTML = TRY ? `試上中・不接學生、不留紀錄` : `示範模式・資料只存在這台電腦，不會上線`;
    document.body.appendChild(b);
    const msg = sessionStorage.getItem("pdc-demo-msg"); if (msg) { sessionStorage.removeItem("pdc-demo-msg"); toast(msg); }
  });
})();
