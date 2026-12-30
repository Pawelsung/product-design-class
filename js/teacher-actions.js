/* 老師頁按鈕的動作表 T_ACTIONS（data-act="名稱" 對到同名函式），以及幾個動作共用的儲存、重設函式。
   點擊監聽在 js/teacher.js。
   載入當下只宣告；T、render、act 這些在 js/teacher.js（比這支晚載入），只能在函式裡用。 */

// 提詞的儲存／還原，用 x.a 分辨
async function saveNotes(x) {
  const { a, t, token, sid } = x;
  if (!T.noteEdit) return;
  if (a === "notereset" && askTwice(t)) return;
  const page = T.noteEdit.page;
  const lines = a === "notereset" ? null : T.noteEdit.lines.map(l => ({ t: l.t.trim(), c: l.c })).filter(l => l.t);
  t.disabled = true;
  const r = await rpc("lesson_teacher_set_notes", { p_token: T.token, p_page: privKey(T.session.lesson, page), p_lines: lines });
  if (!canPoll(token, sid) || !T.priv) return;
  if (r && r.ok) { T.priv.my_notes = r.notes || {}; Object.assign(T, { noteEdit: null, sheet: null, cue: 0 }); toast(a === "notereset" ? "已還原成原本內容" : "已儲存"); }
  else toast(r && r.error === "TOO_LARGE" ? "內容太長，請刪掉一些再儲存" : "沒有存成功，請再按一次");
  render(true);
}
// 便條的儲存／刪除，用 x.a 分辨
async function saveMemo(x) {
  const { a, t, token, sid } = x;
  if (!T.memoEdit) return;
  if (a === "memodel" && askTwice(t)) return;
  const page = T.memoEdit.page, text = T.memoEdit.t.trim(), del = a === "memodel" || !text, show = !del && t.dataset.v === "1";
  t.disabled = true;
  const r = await rpc("lesson_teacher_set_notes", { p_token: T.token, p_page: privKey(T.session.lesson, "memo-" + page), p_lines: del ? null : [{ t: text, c: T.memoEdit.c }] });
  if (!canPoll(token, sid) || !T.priv) return;
  if (!r || !r.ok) { toast("沒有存成功，請再按一次"); render(true); return; }
  T.priv.my_notes = r.notes || {}; T.memoEdit = null;
  // memoRev 讓投影那一台馬上重抓文字；刪掉就一併收起，「儲存並顯示」就一併顯示
  const ok = await patchState(s => { s.memoRev = Clock.now(); if (del) pg(s, page).memo = false; else if (show) pg(s, page).memo = true; });
  toast(del ? "已刪除便條" : !ok ? "便條已儲存，但投影還沒更新，請再按一次顯示" : show ? "已顯示在投影" : "已儲存");
  render(true);
}
// 重設這一頁／整堂重來／從清單移除：共用「再按一次確定」，用 x.a 分辨
async function resetOrArchive(x) {
  const { a, t, p } = x;
  // 上一下備份沒成功、按鈕還停在「再按一次確定」：這一下不再備份，直接重設
  const skipBackup = a !== "archive" && confirmOn(a, t.dataset.id) && !!T.confirm.noBackup;
  if (askTwice(t)) return;
  t.disabled = true;
  let r;
  if (a === "archive") { r = await rpc("lesson_teacher_archive", { p_token: T.token, p_id: t.dataset.id }); if (r && r.ok) CM.forget(t.dataset.id); toast(r && r.ok ? "已從清單移除" : "沒有成功"); await loadSessions(); return; }
  // 重設之前先下載一份備份。下載不了就先不重設，按鈕留在「再按一次確定」，再按一下才重設
  let saved = false;
  if (!skipBackup) {
    try { saved = backupBeforeReset(a === "resetpage" ? p.id : ""); }
    catch {
      const mine = T.confirm = { key: confirmKey(a, t.dataset.id), until: Date.now() + CONFIRM_MS, noBackup: true };
      setTimeout(() => { if (T.confirm === mine) { T.confirm = null; render(); } }, CONFIRM_MS);
      toast("沒有備份成功，還沒重設。再按一次就直接重設");
      render(true); return;
    }
  }
  const s2 = JSON.parse(JSON.stringify(T.session.state || {})); s2.pages = s2.pages || {};
  if (a === "resetpage") { const { at } = s2.pages[p.id] || {}; s2.pages[p.id] = Object.assign({ resetAt: Clock.now() }, at && { at }); /* 教過這一頁的紀錄留著，課後頁才看得到 */ if (p.id === "2-2" || p.type === "glove") s2.timer = null; }
  else { const keep = { products: s2.products, classKey: s2.classKey, geminiUrl: s2.geminiUrl, draftId: s2.draftId };   /* Gemini 連結是一學期設定一次的，重來也保留 */ Object.keys(s2).forEach(k => delete s2[k]); Object.assign(s2, keep, { page: L().pages[0].id, pages: {}, resetAt: Clock.now() }); }
  r = await rpc("lesson_teacher_reset", { p_token: T.token, p_id: T.sid, p_page: a === "resetpage" ? p.id : null, p_state: s2, p_logout: a === "resetall" });
  toast(r && r.ok ? (saved ? "已先下載一份備份。" : "") + (a === "resetpage" ? `${p.id} 已重設` : "整堂課已重設，請學生重新輸入座號") : "沒有成功，請再按一次");
  await refresh();
}
/* 按鈕 data-act="名稱" 對到這裡的同名函式。x = { a, t, e, p, token, sid, settle }，都是按下當下的值。
   函式體裡才查全域名稱，不把全域函式存成參照；沒寫 await 的是刻意不等 */
const T_ACTIONS = {
  // 導覽與面板
  sessions() { location.href = location.pathname; },
  tab({ t }) { T.sheet = null; T.tab = t.dataset.v; render(true); },
  cue({ t }) { T.cue = +t.dataset.v; render(true); },
  sheet({ t }) { T.sheet = t.dataset.v; render(true); },
  dismiss() { dismissSheet(); },
  // 出缺席、分組、資料、CSV
  async mkopen() { await makeupOpen(); },
  async mkkeys() { const job = makeupIssue(); render(true); await job; },
  async mkday() { await makeupSet((m, now) => { m.until = Math.max(now, m.until || 0) + MAKEUP_DAY; }); },
  async mkend() { await makeupSet((m, now) => { m.until = now; }); },
  async mkoff() { if (await makeupSet(m => { m.review = false; })) toast("已全部關閉，QR code 打不開了"); },
  async recload() { REC.list = null; await recLoad(); },
  async recsheet() { await recExport("sheet"); },
  async recgroups({ t }) { await recExport(t.dataset.v); },
  async attend({ t }) {
    const n = +t.dataset.v;
    if (seatDevices(n).length) { T.sheet = "seat:" + n; render(true); } else await setAttendance(n, !sessionSeatNumbers(T.session).includes(n));
  },
  async setatt({ t }) { T.sheet = null; render(true); await setAttendance(+t.dataset.v, !!t.dataset.on); },
  async dev({ t }) {
    const r = await rpc("lesson_teacher_device", { p_token: T.token, p_id: T.sid, p_device: t.dataset.d, p_action: t.dataset.v });
    if (!r || !r.ok) toast("沒有成功，請再按一次");
    else if ((T.sheet || "").startsWith("seat:")) { toast({ allow: "已允許新的平板登入", logout: "平板已登出" }[t.dataset.v] || "已拒絕"); dismissSheet(); }
    await refresh();
  },
  async hide({ t, p }) { await teacherWrite(p.id, t.dataset.o, null, null, { p_hidden: t.dataset.v === "1" }); },
  async savegemini() {
    const u = (document.getElementById("gemini-url").value || "").trim();
    if (u && !geminiLink({ geminiUrl: u })) { toast("請貼 gemini.google.com 或 classroom.google.com 開頭的網址"); return; }
    try { localStorage.setItem("lesson-gemini-url", u); } catch (e) {}
    if (await patchState(s => { s.geminiUrl = u; })) toast(u ? "已儲存 Gemini 連結" : "已改回一般 Gemini");
  },
  async saveprod() {
    const pr = Object.assign({}, st().products);
    document.querySelectorAll('[data-bind="prod"]').forEach(el => { pr[el.dataset.g] = el.value.trim(); });
    if (await patchState(s => { s.products = pr; })) toast("已儲存產品");
  },
  async regroup({ token, sid }) {
    const parsed = parseRoster(document.getElementById("regroup").value, sessionSeatNumbers(T.session));
    if (parsed.error) { toast(parsed.error); return; }
    const roles = buildRoles(parsed.map, T.session.lesson);
    const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_reps: roles.reps, p_ai: roles.ai, p_groups: parsed.map });
    if (!canPoll(token, sid) || !T.session) return;
    if (r && r.ok) { toast("已更新分組"); LS.set("lesson-roster", { seats: T.session.seats, text: document.getElementById("regroup").value }); } else toast("沒有成功");
    await refresh();
  },
  async rerole({ t }) {
    if (askTwice(t)) return;
    const roles = buildRoles(groupsMap(), T.session.lesson);
    const r = await rpc("lesson_teacher_update", { p_token: T.token, p_id: T.sid, p_rev: null, p_state: null, p_reps: roles.reps, p_ai: roles.ai });
    toast(r && r.ok ? "已重新排代表" : "沒有成功"); await refresh();
  },
  async csv({ t }) { await recExport("csv", t.dataset.v); },
  // 便條與提詞
  noteedit({ p }) {
    T.sheet = "notes";
    const lines = noteLines(p.id);
    T.noteEdit = { page: p.id, lines: lines.length ? lines : [{ t: "", c: "" }] }; render(true);
  },
  notecancel() { dismissSheet(); },
  noteadd() {
    if (!T.noteEdit) return;
    T.noteEdit.lines.push({ t: "", c: "" }); render(true);
    const el = document.getElementById("note-" + (T.noteEdit.lines.length - 1)); if (el) el.focus();
  },
  notedel({ t }) { if (T.noteEdit) { T.noteEdit.lines.splice(+t.dataset.i, 1); render(true); } },
  notecolor({ t }) { if (T.noteEdit && T.noteEdit.lines[+t.dataset.i]) { T.noteEdit.lines[+t.dataset.i].c = noteColor(t.dataset.v); render(true); } },
  notesave: x => saveNotes(x),
  notereset: x => saveNotes(x),
  memoedit({ p }) { const m = memoOf(p.id); T.memoEdit = { page: p.id, t: m ? m.t : "", c: m ? m.c : "" }; render(true); const el = document.getElementById("memo-text"); if (el) el.focus(); },
  memocancel() { T.memoEdit = null; render(true); },
  memocolor({ t }) { if (T.memoEdit) { T.memoEdit.c = noteColor(t.dataset.v); render(true); } },
  memoshow({ t, p }) { patchState(s => { pg(s, p.id).memo = t.dataset.v === "1"; }); },
  memosave: x => saveMemo(x),
  memodel: x => saveMemo(x),
  // 畫板、點將、Q 牆、AI
  async tool({ t, p }) { const tool = toolOf(p); if (tool && tool.teacherClick) await tool.teacherClick(p, t, TAPI); },
  async skopen({ p, settle }) {
    if (!canSketch(p)) return;
    const f = T.skForm || {}, now = Clock.now();
    if (await settle(patchState(s => { SKWALL.live.adhocOpen(s, { title: f.title, prompt: f.prompt, now }); }))) { T.skForm = null; toast("畫板開了，學生的平板會換成畫板"); }
  },
  async skshow({ t, p, settle }) { const id = t.dataset.v; if (canSketch(p)) await settle(patchState(s => { SKWALL.live.adhocShow(s, id); })); },
  async skend({ p, settle }) { if (p.adhoc && await settle(patchState(s => { SKWALL.live.adhocClose(s); }))) window.scrollTo(0, 0); },
  async skdrive({ t }) { if (sketchOn()) await SKWALL.drive.click(t, TAPI); },
  pick({ t }) { doPick(t); },
  pickhelp() { patchState(s => { if (s.pick) s.pick.help = true; if (!(s.timer && s.timer.end > Clock.now())) s.timer = { end: Clock.now() + 30000, total: 30 }; }); },
  pickclear() { patchState(s => { s.pick = null; }); },
  qfocus({ t, p }) { patchState(s => { const x = pg(s, p.id); x.focusQ = x.focusQ === t.dataset.v ? null : t.dataset.v; }); },
  qdone({ t, p }) { patchState(s => { const x = pg(s, p.id), d = (x.done || []).filter(v => v !== t.dataset.v); if (d.length === (x.done || []).length) d.push(t.dataset.v); x.done = d; }); },
  hold({ t }) { const g = +t.dataset.g; act.hold(g, st().hold && st().hold[g] ? null : "2-8"); },
  async backup({ t }) {
    const g = +t.dataset.g; const prod = T.backupProduct[g] || productOf(g) || PRODUCTS[0];
    const list = ((privGet(T.priv, T.session.lesson, "2-8") || {}).backup || {})[prod]; if (!list) { toast("找不到這個產品的備用回答"); return; }
    const lines = list.map(x => x[0]);
    if (await teacherWrite("2-8", "g" + g, "ai", { raw: lines.join("\n"), lines, handed: false, backup: prod })) toast(`已把「${prod}」的備用回答貼到第 ${g} 組`);
  },
  async aireopen({ t }) {
    const g = +t.dataset.g; const r = groupResponse(T.responses, "2-8", g); const ai = Object.assign({}, (r && r.data && r.data.ai) || {}, { handed: false });
    if (await teacherWrite("2-8", "g" + g, "ai", ai)) toast(`第 ${g} 組的 AI 回答區已重新開放`);
  },
  // 離開提醒
  focusfree({ e, p }) { const id = p.id; e.preventDefault(); patchState(s => { s.focus = s.focus || {}; s.focus.free = s.focus.free || {}; if (s.focus.free[id]) delete s.focus.free[id]; else s.focus.free[id] = true; }); },
  focusshow({ t }) { patchState(s => { s.focus = s.focus || {}; s.focus.show = t.dataset.v; }); },
  focusoff({ t }) { patchState(s => { s.focus = s.focus || {}; s.focus.off = t.dataset.v === "1"; }); },
  focuslog() { FocusTeacher.loadLog(); },
  focuscsv() { FocusTeacher.csv(); },
  // 帳號與課堂清單
  async login() {
    const r = await rpc("lesson_teacher_login", { p_pin: T.pin, p_label: deviceLabel(), p_shared: !!T.sharedPc, p_device: TEACHER_DEVICE });
    if (r && r.ok) {
      T.pin = ""; T.token = r.token; TeacherToken.set(r.token, T.sharedPc); T.msg = "";
      T.weakPin = !!r.weak; LS.set("lesson-weak-pin", T.weakPin); boot();
    } else {
      const min = r && r.until ? Math.max(1, Math.ceil((Date.parse(r.until) - Clock.now()) / 60000)) : 5;
      T.msg = !r || r.error !== "LOCKED" ? "PIN 不對。"
        : r.scope === "all" ? `有人一直打錯 PIN，登入暫停約 ${min} 分鐘。登入過的裝置（例如你的手機）不受影響。`
        : `這台錯太多次，請約 ${min} 分鐘後再試。`;
      render(true);
    }
  },
  logout() { logout(); },
  newform() { CM.open(); },
  cancelform() { T.form = null; render(true); },
  flesson({ t }) { T.form.lesson = +t.dataset.v; if (T.form.id) T.form.from = CM.defaultFrom(T.form); render(true); },
  async create() { if (T.form) await CM.create(T.form); },
  classqr() {
    if (!st().classKey) { toast("這堂舊課沒有固定班級代號。請回班級清單建立班級後產生桌卡。"); return; }
    QRDesk.open({label:T.session.class_label,class_key:st().classKey,groups:st().baseGroups || groupsMap()});
  },
  async setpin() {
    const v = document.getElementById("newpin").value;
    const r = await rpc("lesson_teacher_set_pin", { p_token: T.token, p_new: v, p_device: TEACHER_DEVICE });
    toast(r && r.ok ? (r.revoked ? `已更改 PIN，其他 ${r.revoked} 台裝置已登出` : "已更改 PIN")
      : r && r.error === "SHORT" ? "PIN 至少 8 碼"
      : r && r.error === "WEAK" ? "太好猜了（同一個數字或連號），請換一組"
      : "沒有成功");
    if (r && r.ok) { T.weakPin = false; LS.set("lesson-weak-pin", false); await loadTokens(true); render(true); }
  },
  async tokrevoke({ t }) {
    const id = t.dataset.id || null, me = !!t.dataset.me;
    const r = await rpc("lesson_teacher_tokens_revoke", { p_token: T.token, p_id: id });
    if (!r || !r.ok) { toast("沒有成功，請再按一次"); return; }
    if (me) { logout(); return; }
    toast(id ? "已登出那台裝置" : `已登出其他 ${r.count} 台裝置`);
    await loadTokens(true);
  },
  // 上課流程
  async nextperiod({ t }) { await startNextPeriod(T.sid, t.dataset.v === "plain"); },
  async nextfrom({ t }) {
    if (askTwice(t)) return;
    await startNextPeriod(t.dataset.id);
  },
  async go({ t, p, settle }) {
    if (p.adhoc && t.dataset.v === st().page) { T.sheet = null; await settle(patchState(s => { SKWALL.live.adhocClose(s); })); } // 從目錄點原本那一頁＝結束臨時畫板
    else if (!t.dataset.v || t.dataset.v === p.id) dismissSheet();
    else if (answerable(p) && PS(p.id).open && !p.linger) { T.jumpTo = t.dataset.v; T.sheet = "jump"; render(true); }
    else await settle(act.go(t.dataset.v));
  },
  async endgo({ t, p, settle }) {
    const dest = t.dataset.v;
    if (T.jumpTo !== dest || !PS(p.id).open) { dismissSheet(); return; }
    await settle(act.go(dest, p.id));
  },
  async golate({ t, p, settle }) {
    const dest = t.dataset.v, x = PS(p.id);
    if (T.jumpTo !== dest || !x.open || !makeupOn("late") || !lateAllowed(p, x)) { dismissSheet(); return; }
    await settle(act.goLate(dest, p.id));
  },
  async lateend({ t }) {
    const id = t.dataset.id;
    if (!lateList().some(q => q.id === id)) { render(true); return; } // 別台控制台剛收掉，或已經翻回那一頁
    if (askTwice(t)) return;
    if (await act.end(id)) toast(`${id} 已收件`);
  },
  classstart({ t }) { act.classStart(t.dataset.v === "1"); },
  livehere() { liveSync("force"); },
  async reopenclass({ t }) {
    t.disabled = true;
    const r = await rpc("lesson_teacher_close", { p_token: T.token, p_id: T.sid, p_active: true });
    if (r && r.ok) {
      toast("這堂課已恢復"); await refresh(); liveSync("force");
      // 按錯重來：接著上的那一堂已經從清單移除，上一節留的記號就拿掉，「接著上」才會再出現
      if (st().nextSession && await CM.nextAlive(st()) === null) await patchState(s => { delete s.nextSession; });
    }
    else { t.disabled = false; toast(r && r.error === "CODE_IN_USE" ? "這個課堂代碼已經被另一堂課使用，請開新的一堂" : "沒有成功，請再按一次"); }
  },
  async open({ p, settle }) { await settle(act.open(p.id)); },
  async end(x) { // 還有人沒交就先列出座號，問一次
    const { p } = x;
    if (PS(p.id).open && nbProgress(p, PS(p.id)).missing.length) { T.sheet = "end"; render(true); return; }
    await T_ACTIONS.confirmend(x); // 沒有要問的就直接結束
  },
  async confirmend({ p, settle }) {
    if (!PS(p.id).open) { dismissSheet(); return; }
    if (await settle(act.end(p.id))) { dismissSheet(); window.scrollTo(0, 0); }
  },
  async reopen({ p, settle }) { await settle(act.reopen(p.id)); },
  async publish({ p, settle }) { await settle(act.publish(p.id)); },
  step({ t, p }) { act.step(p.id, +t.dataset.v); },
  pager({ t, p }) { act.pager(p.id, t.dataset.v); },
  panel({ t, p }) { patchState(s => { pg(s, p.id).panel = Number(t.dataset.v); }); },
  reveal2({ p }) { patchState(s => { pg(s, p.id).reveal2 = !pg(s, p.id).reveal2; }); },
  async timer({ t }) { if (await act.timer(+t.dataset.v)) dismissSheet(); },
  async extend({ t }) { if (await act.extend(+t.dataset.v)) dismissSheet(); },
  glove({ t }) { act.glove(t.dataset.v); },
  seg({ t }) { act.seg(+t.dataset.v); },
  focus({ t, p }) { act.focus(p.id, +t.dataset.v); },
  resetpage: x => resetOrArchive(x),
  resetall: x => resetOrArchive(x),
  archive: x => resetOrArchive(x),
  async close({ t }) {
    if (askTwice(t)) return;
    const r = await rpc("lesson_teacher_close", { p_token: T.token, p_id: T.sid, p_active: false });
    if (r && r.ok && T.session) { T.session.active = false; render(true); } // 計時和離開提醒馬上停，不等下一次輪詢
    toast(r && r.ok ? "這堂課已結束" : "沒有成功");
  }
};
