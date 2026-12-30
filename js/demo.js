/* 示範模式：只在本機預覽（localhost／127.0.0.1）時啟用，正式網站（GitHub Pages）不會啟用。
   把資料庫函式換成存在這台電腦瀏覽器裡的假資料庫，不連 Supabase、不用老師 PIN。
   同一個瀏覽器開的老師控制台、投影、學生分頁共用同一份資料，可以完整走一遍上課流程。
   網址加 ?demo=0 可改回連正式資料庫（仍在本機），?demo=1 再切回示範。 */
(function () {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!local) return;
  const q = new URLSearchParams(location.search);
  try {
    if (q.get("demo") === "0") localStorage.setItem("pdc-demo", "0");
    if (q.get("demo") === "1") localStorage.setItem("pdc-demo", "1");
    if (localStorage.getItem("pdc-demo") === "0") return;
  } catch (e) { return; }
  window.DEMO = true;
  const KEY = "pdc-demo-db";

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
    return {
      sessions: [], devices: [], responses: [],
      classes: [{ id: "demo-class", label: "示範班（九年 1 班）", grade: 9, class_no: 1, max_seat: 28, roster, groups, class_key: "DEMO01", rev: 1, updated_at: new Date().toISOString() }],
      my_notes: {}
    };
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { return seed(); } }
  function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); }
  /* 讀出、修改、寫回要一次做完：控制台、投影、學生分頁共用同一份資料，用瀏覽器的鎖排隊，
     不然慢一步的分頁會拿舊資料蓋掉別人剛寫的，版本號倒退，控制台就一直衝突。
     沒有改到資料（例如老師輪詢）就不寫回。 */
  const locks = typeof navigator !== "undefined" && navigator.locks;
  function transact(fn) {
    const run = () => { const raw = localStorage.getItem(KEY), db = load(), out = fn(db); if (JSON.stringify(db) !== raw) save(db); return clone(out); };
    return locks ? locks.request(KEY, run) : run();
  }
  function code(db) { let c; do c = String(1000 + Math.floor(Math.random() * 9000)); while (db.sessions.some(s => s.active && s.code === c)); return c; }
  const ms = d => d ? new Date(d).getTime() : null;
  function ctx(db, c, dev) {
    const s = db.sessions.filter(x => x.code === c && x.active).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!s) return { err: "NO_SESSION" };
    const d = db.devices.find(x => x.session_id === s.id && x.device === dev && x.status === "active");
    if (!d) return { err: "NO_DEVICE", s };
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
  const pub = r => ({ page: r.page, owner: r.owner, data: r.data, sent: r.sent, sent_ms: r.sent_ms, attempts: r.attempts, hidden: r.hidden, updated_ms: r.updated_ms, by: r.updated_by });
  const sessionRow = s => clone(s);
  // 和 db/class_live.sql 的 lesson__class_current 同一套規則
  const classCurrent = (db, key) => {
    const p = db.live && db.live[key] && db.sessions.find(x => x.id === db.live[key] && x.active);
    return p || db.sessions.filter(x => x.active && x.state.classKey === key).sort((x, y) => y.created_at.localeCompare(x.created_at))[0] || null;
  };

  const H = {
    lesson_teacher_login: () => ({ ok: true, token: "demo" }),
    lesson_teacher_set_pin: () => ({ ok: true }),
    lesson_teacher_sessions: db => db.sessions.filter(s => !s.archived).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(s => ({ id: s.id, code: s.code, lesson: s.lesson, label: s.class_label, created_at: s.created_at, active: s.active, classKey: s.state.classKey, profileId: s.state.profileId })),
    lesson_classes: db => clone(db.classes),
    lesson_class_archive: (db, a) => { const c = db.classes.find(x => x.id === a.p_id); if (!c) return { ok: false, error: "NOT_FOUND" }; c.archived_at = a.p_archived ? new Date().toISOString() : null; c.rev = (c.rev || 0) + 1; return { ok: true, profile: clone(c) }; },
    lesson_class_save: (db, a) => {
      const p = a.p_profile; let c = db.classes.find(x => x.id === p.id);
      if (c && a.p_rev && c.rev !== a.p_rev) return { ok: false, error: "CONFLICT" };
      if (!c) { c = { id: "demo-" + uid().slice(0, 8), class_key: "D" + Math.random().toString(36).slice(2, 7).toUpperCase(), rev: 0 }; db.classes.push(c); }
      Object.assign(c, { label: p.label, grade: p.grade, class_no: p.class_no, max_seat: p.max_seat, roster: p.roster, groups: p.groups, rev: (c.rev || 0) + 1, updated_at: new Date().toISOString() });
      return { ok: true, profile: clone(c) };
    },
    lesson_create: (db, a) => {
      const s = { id: uid(), code: code(db), lesson: a.p_lesson, class_label: a.p_label || "", seats: a.p_seats, groups: a.p_groups, reps: a.p_reps || {}, ai_ops: a.p_ai || {}, state: a.p_state || {}, rev: 1, active: true, created_at: new Date().toISOString() };
      db.sessions.push(s); workSeed(db, s); return { ok: true, id: s.id, code: s.code };
    },
    lesson_teacher_poll: (db, a) => {
      const s = db.sessions.find(x => x.id === a.p_id); if (!s) return { ok: false, error: "NO_SESSION" };
      return { ok: true, now: now(), session: sessionRow(s),
        devices: db.devices.filter(d => d.session_id === s.id).map(d => ({ device: d.device, seat: d.seat, status: d.status, created_ms: d.created_ms, seen_ms: d.seen_ms })),
        responses: db.responses.filter(r => r.session_id === s.id && !r.page.includes("~")).map(pub),
        private: a.p_with_private ? Object.assign(clone(DEMO_PRIVATE), { my_notes: clone(db.my_notes || {}) }) : null };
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
    lesson_course_names: (db, a) => { db.course_names = db.course_names || {}; if (a.p_id) { const nm = String(a.p_name || "").trim(); if (nm.length > 40) return { ok: false, error: "TOO_LONG" }; if (nm) db.course_names[a.p_id] = nm; else delete db.course_names[a.p_id]; } return { ok: true, names: clone(db.course_names) }; },
    lesson_teacher_set_notes: (db, a) => { db.my_notes = db.my_notes || {}; if (a.p_lines) db.my_notes[a.p_page] = a.p_lines; else delete db.my_notes[a.p_page]; return { ok: true, notes: clone(db.my_notes) }; },
    lesson_find: (db, a) => { const s = classCurrent(db, a.p_key); return { ok: true, code: s ? s.code : null }; },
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
      const mine = db.responses.filter(r => r.session_id === s.id && r.owner === "p" + d.seat).map(pub);
      const grp = db.responses.filter(r => r.session_id === s.id && r.owner === "g" + g).map(pub);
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
      const k = DEMO_PRIVATE["1-5"].key, opened = (c.s.state.pages["1-5"] || {}).openedAt || now();
      const at = { order: a.p_order, desc: a.p_desc, orderOk: JSON.stringify(a.p_order) === JSON.stringify(k.order), descOk: JSON.stringify(a.p_desc) === JSON.stringify(k.desc), ms: now() - opened, n: att.length + 1, by: c.seat };
      r.attempts = att.concat([at]); r.data = { order: a.p_order, desc: a.p_desc }; r.sent = clone(r.data); r.sent_ms = now(); r.last_req = a.p_req;
      return { ok: true, orderOk: at.orderOk, descOk: at.descOk, left: 2 - r.attempts.length };
    },
    lesson_draw_cards: (db, a) => {
      const c = ctx(db, a.p_code, a.p_device); if (c.err) return { ok: false, error: c.err };
      const err = can(c.s, "2-7", "g", null, "2-7a", c.seat, c.g); if (err) return { ok: false, error: err };
      const r = row(db, c.s.id, "2-7", "g" + c.g, true), d = r.data || {};
      if (a.p_swap == null) { if (!(d.cards && d.cards.length === 2)) d.cards = seededShuffle([1, 2, 3, 4, 5, 6], uid()).slice(0, 2); }
      else {
        if (d.swap) return { ok: false, error: "NO_SWAP" };
        const pick = [1, 2, 3, 4, 5, 6].filter(x => !d.cards.includes(x))[Math.floor(Math.random() * 4)];
        d.cards = d.cards.map(x => x === a.p_swap ? pick : x); d.swap = { from: a.p_swap, to: pick, reason: a.p_reason || "" };
      }
      r.data = d; r.updated_ms = now(); r.updated_by = c.seat; return { ok: true, cards: d.cards };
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
    await new Promise(r => setTimeout(r, 60));
    const h = H[fn]; if (!h) return { ok: false, error: "SERVER", detail: "示範模式沒有 " + fn };
    return transact(db => h(db, args || {}));
  };

  /* ---------- 學生分頁：網址帶 &seat=座號 就直接用那個座號登入（方便一次開好幾台） ---------- */
  const seatQ = +q.get("seat"), codeQ = (q.get("c") || "").replace(/\D/g, "");
  if (seatQ && codeQ && !/teacher\.html$/.test(location.pathname)) {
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
      const seats = sessionSeatNumbers(s), base = new URL("index.html", location.href).href.split("?")[0];
      const G = groupSeats(s.groups || {});
      return `<details class="box demo-box" id="d-demo" open><summary>示範工具（只在本機預覽）</summary><div class="stack" style="margin-top:8px">
        <div class="row"><button class="btn" data-demo="login">全班平板登入</button><button class="btn gold" data-demo="sim" ${answerable(p) ? "" : "disabled"}>模擬全班作答這一頁</button><button class="btn ghost sm" data-demo="away">模擬 3 人離開</button><button class="btn ghost sm" data-demo="wipe">清空示範資料</button></div>
        <p class="small muted">「模擬全班作答」會替每個人或每組填一份範例答案並送出，投影就看得到結果。要自己操作學生畫面，點下面的座號開一台平板（新分頁）。</p>
        <div class="demo-seats">${Object.entries(G).map(([g, S]) => `<span><b>第 ${g} 組</b>${S.map(n => `<a href="${base}?c=${s.code}&seat=${n}" target="_blank" rel="noopener">${n}</a>`).join("")}</span>`).join("")}</div></div></details>`;
    }
  };
  document.addEventListener("click", async e => {
    const t = e.target.closest("[data-demo]"); if (!t) return;
    const a = t.dataset.demo;
    if (a === "wipe") { if (!confirm("清空所有示範資料（課堂、作答），回到剛開始的樣子？")) return; localStorage.removeItem(KEY); location.href = location.pathname; return; }
    const sid = T.sid, p = a === "sim" ? curP() : null;
    const msg = await transact(db => {
      const s = db.sessions.find(x => x.id === sid); if (!s) return;
      if (a === "login") {
        Object.keys(s.groups).map(Number).forEach(seat => { if (!db.devices.some(d => d.session_id === s.id && d.seat === seat && d.status === "active")) db.devices.push({ session_id: s.id, device: "sim-" + seat + "-" + uid().slice(0, 6), seat, status: "active", created_ms: now(), seen_ms: now() }); });
        return "全班已登入（模擬）";
      }
      /* 模擬離開：兩人切到別的畫面（一人已回來）、一人用 Gemini；沒有登入的平板就先全班登入 */
      if (a === "away") {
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
    if (msg) { toast(msg); refresh(); }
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
          const k = DEMO_PRIVATE["1-5"].key, wrong = Math.random() < .4;
          const bad = { order: k.order.slice(), desc: k.desc.slice() }; if (wrong) { [bad.desc[2], bad.desc[3]] = [bad.desc[3], bad.desc[2]]; }
          const att = [{ order: bad.order, desc: bad.desc, orderOk: true, descOk: !wrong, ms: 60000 + g * 9000, n: 1 }];
          if (wrong && Math.random() < .8) att.push({ order: k.order, desc: k.desc, orderOk: true, descOk: true, ms: 150000 + g * 7000, n: 2 });
          put(og, { order: att[att.length - 1].order, desc: att[att.length - 1].desc }, { attempts: att }); break;
        }
        case "judge": { const ans = (DEMO_PRIVATE["1-7"] || {}).answers || p.rows.map(() => ({ v: "對" })); put(og, { rows: ans.map((a, i) => Math.random() < .7 ? { v: a.v, to: a.to, basis: DESC_ORDER[i], rewrite: a.v === "籠統" ? "選握起來不滑手的材質，重量控制在 100 公克內" : "" } : { v: "對", basis: DESC_ORDER[i] }) }); break; }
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
  const DEMO_PRIVATE = window.DEMO_PRIVATE || (typeof STAGES === "undefined" /* 作業頁不載入課程內容 */ ? {} : { "1-5": { key: { order: STAGES.slice(), desc: DESC_ORDER.slice() } }, notes: {} });
  /* 正式資料庫裡新版有自己的一份（v2- 開頭）；示範時新舊版共用同一份內容 */
  ["1-6", "1-7", "2-8", "notes"].forEach(k => { if (DEMO_PRIVATE[k] !== undefined && DEMO_PRIVATE["v2-" + k] === undefined) DEMO_PRIVATE["v2-" + k] = DEMO_PRIVATE[k]; });

  /* 頁面角落的示範標記 */
  addEventListener("load", () => {
    const b = document.createElement("div"); b.className = "demo-badge";
    b.innerHTML = `示範模式・資料只存在這台電腦，不會上線`;
    document.body.appendChild(b);
  });
})();
