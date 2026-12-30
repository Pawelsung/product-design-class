const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup() {
  const handlers = {}, calls = [], files = [], popups = [];
  const sessions = [1, 2].map(lesson => ({
    lesson, id: "session" + lesson, code: "demo", class_label: "測試班",
    groups: { 1: 1 }, state: { classKey: "sample", draftId: "sample-id", page: "1-6" }
  }));
  const polls = Object.fromEntries(sessions.map(session => [session.id, { session, responses: [] }]));
  const list = sessions.map(s => ({ ...s, classKey: s.state.classKey, label: s.class_label }));
  const ctx = vm.createContext({
    URLSearchParams, location: { search: "" }, setTimeout() {}, setInterval() {},
    Blob, URL: { createObjectURL(file) { files.push(file); return "blob:test" + files.length; } },
    document: {
      getElementById() {}, body: { appendChild() {} }, createElement: () => ({ click() {} }),
      addEventListener(name, handler) { handlers[name] = handler; }
    },
    window: { addEventListener() {}, open() {
      calls.push("open");
      const w = { document: { body: {} }, close() { this.closed = true; }, location: { replace(url) { this.href = url; } } };
      popups.push(w);
      return w;
    } }
  });
  const run = src => vm.runInContext(src, ctx);
  for (const name of ["content", "catalog", "common", "tools", "makeup", "focus", "class-manager", "records", ...require("./helpers/env.cjs").partNames("teacher")]) {
    run(fs.readFileSync(path.join(__dirname, "../js", name + ".js"), "utf8").replace(/\nboot\(\);/, ""));
  }
  run("render = toast = refresh = () => {}");
  const T = run("T");
  Object.assign(T, {
    sid: sessions[0].id, session: sessions[0], token: "demo",
    priv: { "1-6": { answer: "規劃" }, "1-7": { answers: Array.from({ length: 6 }, () => ({ v: "對" })) } }
  });
  ctx.rpc = async (name, args) => {
    if (name === "lesson_teacher_sessions") return list;
    assert.equal(name, "lesson_teacher_poll");
    calls.push(args.p_id);
    return structuredClone(polls[args.p_id]);
  };
  const click = (act, v, confirm) => handlers.click({ target: { closest: q => q === "[data-act]" ? { dataset: { act, v, confirm } } : null } });
  const select = (v, value) => handlers.change({ target: { dataset: { bind: "recsel", v }, value } });
  return { ctx, click, select, run, polls, calls, files, popups, T };
}

test("每次下載都讀取勾選的兩節，包含晚交並排除重設前的作答", async () => {
  const { click, select, polls, files, calls } = setup();
  await click("recload");
  await click("recsheet");
  polls.session1.responses.push({ page: "1-6", owner: "p1", sent: { choice: "晚交" } });
  polls.session2.responses.push({ page: "2-6", owner: "p1", sent: { a: ["晚交第二節"] } });
  await click("recsheet");
  polls.session1.responses = [];
  await click("recsheet");
  assert.deepEqual(calls, Array(3).fill(["session1", "session2"]).flat());
  assert.doesNotMatch(await files[0].text(), /晚交/);
  assert.match(await files[1].text(), /晚交,錯.*晚交第二節/);
  assert.doesNotMatch(await files[2].text(), /晚交,錯/);
  await select("2", "");
  await click("recsheet");
  assert.equal(calls.length, 7);
  assert.equal(calls.at(-1), "session1");
  assert.doesNotMatch(await files[3].text(), /晚交第二節/);
});

test("單節斷線或回應錯誤時停止全部匯出、關閉預開視窗，重試時重抓兩節", async () => {
  const { click, polls, files, calls, popups, run } = setup();
  await click("recload");
  const original = polls.session2;
  for (const bad of [{ ok: false, error: "NETWORK" }, polls.session1, { session: original.session }]) {
    polls.session2 = bad;
    await click("recsheet");
    assert.match(run("recPanel()"), /第 2 節的最新作答，未匯出.*重試/);
  }
  calls.length = 0;
  await click("recgroups", "student");
  assert.deepEqual(calls, ["open", "session1", "session2"]);
  assert.equal(popups[0].closed, true);
  assert.equal(files.length, 0);
  polls.session2 = original;
  await click("recgroups", "student");
  assert.deepEqual(calls.slice(3), ["open", "session1", "session2"]);
  assert.equal(popups[1].location.href, "blob:test1");
  assert.doesNotMatch(run("recPanel()"), /未匯出/);
});

test("草稿不判分，修改後未重交則沿用上次正式送出的內容與成績", async () => {
  const { click, polls, files } = setup();
  await click("recload");
  const rows = v => Array.from({ length: 6 }, () => ({ v }));
  const sort = { page: "1-5", owner: "g1", data: { order: ["規劃"] }, attempts: [] };
  const vote = { page: "1-6", owner: "p1", data: { choice: "規劃" } };
  const judge = { page: "1-7", owner: "g1", data: { rows: rows("對") } };
  polls.session1.responses = [sort, vote, judge];
  await click("recsheet");
  await click("recgroups", "teacher");
  assert.equal((await files[0].text()).match(/,未交,/g).length, 2);
  assert.match(await files[0].text(), /（草稿）規劃,未交/);
  assert.doesNotMatch(await files[1].text(), /六列答對|次答對|✓|✗/);
  sort.sent = null;
  sort.attempts.push({ orderOk: true, descOk: true, ms: 1000 });
  vote.sent = { choice: "已交答案" };
  judge.sent = { rows: rows("錯") };
  await click("recsheet");
  await click("recgroups", "teacher");
  assert.match(await files[2].text(), /第 1 次答對.*已交答案,錯,.*放錯.*?,0,/);
  assert.match(await files[3].text(), /六列答對 0 列/);
  assert.match(await files[3].text(), /第 1 次答對/);
  await click("csv", "1-5");
  sort.data.order = ["未送出的排序"];
  await click("recgroups", "student");
  assert.match(await files[5].text(), /第 1 次答對/);
  assert.doesNotMatch(await files[5].text(), /未送出的排序|草稿/);
  assert.match(await files[4].text(), /排序第 1 次,第 1 組,答對/);
});

test("單頁與單節 CSV 都從該堂最新資料匯出，失敗時不沿用教師端的舊作答", async () => {
  const { click, polls, files, calls, T, run } = setup();
  T.responses = [{ page: "1-6", owner: "p1", sent: { choice: "舊作答" } }];
  polls.session1.responses = [{ page: "1-6", owner: "p1", sent: { choice: "最新作答" } }];
  await click("csv", "1-6");
  assert.match(await files[0].text(), /最新作答/);
  polls.session1.responses = [];
  await click("csv", "");
  assert.doesNotMatch(await files[1].text(), /作答/);
  polls.session1 = null;
  await click("csv", "");
  assert.deepEqual(calls, ["session1", "session1", "session1"]);
  assert.equal(files.length, 2);
  assert.match(run("REC.csvError"), /這堂課/);
});

test("整堂重設保留課堂草稿識別碼，更新重設版本", async () => {
  const { click, ctx } = setup();
  let state;
  ctx.rpc = async (name, args) => { assert.equal(name, "lesson_teacher_reset"); state = args.p_state; return { ok: true }; };
  // 確認狀態記在程式裡（T.confirm），不再看按鈕上的 data-confirm：要真的按兩下
  await click("resetall", "");
  assert.equal(state, undefined);
  await click("resetall", "");
  assert.equal(state.draftId, "sample-id");
  assert.ok(state.resetAt > 0);
});

test("無效角色卡不會中斷投影、下載摘要或學習紀錄", () => {
  const { run, T } = setup();
  T.session.lesson = 2;
  T.responses = [{ page: "2-7", owner: "g1", data: { cards: [0, 1] } }];
  run('const page = pageById(2, "2-7"), data = T.responses[0].data');
  for (const expr of ["screenBody(page, {})", "summarize(page, data)", "recDetail(page, data)"]) {
    const result = run(expr);
    assert.match(result, /未知角色卡/);
    assert.match(result, /通勤族/);
  }
});
