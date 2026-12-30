// Karel 互動講義（karel/notes.js）：八節都有內容、例子真的跑得出講義寫的結果、例子過不了任何一題、問的都教過。
// 這個檔案不能出現任何一題的解法。
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm"), fs = require("fs"), path = require("path");
const { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "../");
const read = f => fs.readFileSync(root + f, "utf8");
const plain = v => JSON.parse(JSON.stringify(v ?? null));

const note = vm.createContext({});
vm.runInContext(read("karel/notes.js") + "\n;this.api={units,map,result,after,describe,blocks,HOMEWORK}", note);
const { units, map, result, after, describe, blocks, HOMEWORK } = note.api;
const lab = vm.createContext({});
vm.runInContext(read("karel/course.js") + "\n;this.api={lessons,parse}", lab);
const { lessons, parse } = lab.api, raw = JSON.parse(read("karel/worlds.json"));

const python = spawnSync("python3", ["--version"]).status === 0;
const skip = { skip: !python && "這台電腦沒有 python3" };
// 一次送很多份，只開一次 python
function judge(requests) {
  const driver = "import sys\nexec(open(sys.argv[1], encoding='utf-8').read())\nfor r in json.loads(sys.stdin.read()): print(evaluate(json.dumps(r)))";
  const r = spawnSync("python3", ["-I", "-B", "-c", driver, root + "karel/engine.py"], { input: JSON.stringify(requests), encoding: "utf8", maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split("\n").map(l => JSON.parse(l));
}
const world = m => ({ W: m.W, H: m.H, x: m.k ? m.k[0] : 1, y: m.k ? m.k[1] : 1, walls: plain(m.w) || [], points: plain(m.b) || {} });
const worldsOf = l => l.maps.map((n, j) => Object.assign(plain(parse(raw[n], n)), l.check && { check: plain(Array.isArray(l.check) ? l.check[j] : l.check) }));
const bodies = u => [...u.teach, ...u.bugs].flatMap(s => s.body);
const examples = units.flatMap((u, i) => bodies(u).filter(e => e.code && e.map).map(e => ({ e, i, name: `第 ${i + 1} 節「${e.end}」` })));
// 一節裡所有的圖
const figures = u => [...bodies(u).flatMap(e => [...(e.figs || []), ...(e.map ? [e.map, result(e)] : [])]), ...(u.quiz.figs || []), u.try.map, u.task.start, ...(u.task.more || []), after(u.task)];

test("八節都有內容，順序和題名跟 Karel Lab 一樣", () => {
  assert.equal(units.length, 8);
  units.forEach((u, i) => {
    const at = `第 ${i + 1} 節`;
    assert.equal(u.title, lessons[i].title, at);
    assert.equal(u.file, lessons[i].file, at);
    assert.ok(u.concept && u.goal && u.reflect && u.try.text, at);
    assert.ok(u.teach.length >= 5, at + " 觀念");
    assert.ok(u.bugs.length >= 3, at + " 常見的錯");
    assert.ok(u.task.steps.length >= 4 && u.task.checks.length >= 3, at + " 步驟和檢查清單");
    assert.ok(bodies(u).some(e => e.code && e.map), at + " 要有例子程式");
    assert.ok(bodies(u).some(e => e.ask), at + " 要有先想再看的問題");
    assert.equal(!!u.task.homework, i >= 4, at + " 第 5–8 節是作業一");
    if (i >= 4) assert.equal(u.source, `作業一 · 第 ${i - 3} 題`);
  });
});

test("每張圖都畫得出來：東西都在地圖裡，文字說明不缺", () => {
  units.forEach((u, i) => figures(u).forEach(m => {
    const at = `第 ${i + 1} 節 ${m.t || describe(m)}`, inside = (x, y) => x >= 1 && x <= m.W && y >= 1 && y <= m.H;
    if (m.k) assert.ok(inside(m.k[0], m.k[1]) && [0, 1, 2, 3].includes(m.k[2]), at + " Karel");
    for (const c in m.b || {}) assert.ok(inside(...c.split(",").map(Number)) && m.b[c] > 0, at + " Beeper " + c);
    for (const [x, y] of [...(m.q || []), ...(m.path || []), ...(m.w || [])]) assert.ok(inside(x, y), at);
    const svg = map(m);
    assert.match(svg, /^<svg role="img" aria-label="地圖/);
    assert.doesNotMatch(svg, /NaN|undefined/, at);
  }));
  // 反引號要成對，不然畫面上會看到 `
  units.forEach(u => assert.doesNotMatch(blocks(bodies(u)).replace(/<pre>[\s\S]*?<\/pre>/g, ""), /`/));
});

test("例子程式跑出來，和講義寫的結果一樣", skip, () => {
  assert.ok(examples.length >= 20);
  const out = judge(examples.map(({ e }) => ({ task: 0, code: e.code, check: { beepers: {} }, worlds: [world(e.map)] })));
  examples.forEach(({ e, name }, n) => {
    const got = out[n][0];
    if (e.loop) return assert.match(got.message, /80,000/, name);
    assert.equal(got.crash, e.crash, name + " " + got.message);
    const [x, y, d, points] = got.last;
    assert.deepEqual([x, y, d], plain(e.to.k), name);
    assert.deepEqual(points, plain(e.to.b) || {}, name);
  });
});

test("例子程式過不了任何一題（基本題、挑戰題、作業）", skip, () => {
  const goals = lessons.flatMap((l, task) => [l, ...(l.extra || [])].map(c => ({ task, title: c.title, worlds: worldsOf(c) })));
  const jobs = examples.filter(({ e }) => !e.loop).flatMap(({ e, name }) => goals.map(g => ({ g, name, r: { task: g.task, code: e.code, worlds: g.worlds } })));
  judge(jobs.map(j => j.r)).forEach((got, n) => assert.ok(got.some(r => !r.ok), `${jobs[n].name} 直接通過了「${jobs[n].g.title}」`));
});

test("題目的開始圖等於 Lab 的地圖 1，結束圖等於過關條件", skip, () => {
  const sorted = w => plain(w || []).map(String).sort();
  // 外框本來就會畫，外框上的牆寫不寫都一樣
  const inner = (m, w) => sorted(w).filter(s => { const [a, b, k] = s.split(",").map(Number); return k ? b < m.H : a < m.W; });
  units.forEach((u, i) => {
    const m = plain(parse(raw[lessons[i].maps[0]], lessons[i].maps[0])), s = u.task.start, at = `第 ${i + 1} 節`;
    assert.deepEqual([s.W, s.H, plain(s.k)], [m.W, m.H, [m.x, m.y, 0]], at);
    assert.deepEqual(plain(s.b) || {}, m.points, at);
    assert.deepEqual(inner(s, s.w), inner(m, m.walls), at);
    (u.task.more || []).forEach((f, j) => {
      const other = plain(parse(raw[lessons[i].maps[j + 1]], lessons[i].maps[j + 1]));
      assert.deepEqual(plain(f.b) || {}, other.points, at + ` 地圖 ${j + 2}`);
    });
  });
  // 把結束圖當成地圖，什麼都不做，就應該直接過關
  const still = judge(units.map((u, i) => ({ task: i, code: "def main():\n    pass", worlds: [world(after(u.task))] })));
  still.forEach((r, i) => assert.ok(r[0].ok, `第 ${i + 1} 節：${r[0].message}`));
});

test("每個問題用到的指令，前面都教過；要回答的地方都有圖或程式可以看", () => {
  const words = /\b(move|turn_left|pick_beeper|put_beeper|front_is_clear|left_is_clear|right_is_clear|on_beeper|facing_\w+|for|while|if|else|not|def|range)\b/g;
  const used = s => new Set(String(s).match(words) || []);
  const taught = new Set(), text = e => [e.p, e.code, ...(e.list || []), ...(e.rows || []).flat()].join(" ");
  units.forEach((u, i) => {
    const at = `第 ${i + 1} 節`;
    let seen = false;
    const need = (s, where) => used(s).forEach(w => assert.ok(taught.has(w), `${at} ${where}：還沒教 ${w}`));
    u.teach.forEach(s => {
      let local = false;
      s.body.forEach(e => {
        if (e.ask) {
          need([e.ask, e.code, e.a].join(" "), e.ask);
          assert.ok(e.figs || e.code || local, `${at} ${e.ask}：沒有圖可以看`);
          assert.ok(e.a, e.ask);
          seen = true;
        } else {
          used(text(e)).forEach(w => taught.add(w));
          if (e.figs || e.code) local = true;
        }
      });
    });
    assert.ok(seen, at);
    // 後面的段落只能用教過的
    need(u.bugs.flatMap(s => [s.h, ...s.body.map(text)]).join(" "), "常見的錯");
    need(u.try.text, "動手試");
    need([u.quiz.q, ...u.quiz.a, u.quiz.hint].join(" "), "填空自測");
    need([u.task.text, ...u.task.steps, ...u.task.checks, ...(u.task.rules || []), u.reflect].join(" "), "題目說明");
    assert.ok(i === 0 || u.quiz.figs, at + " 填空要有圖");
  });
});

test("第 8 節的例子照規定寫：沒有變數、for，括號裡是空的", skip, () => {
  const last = examples.filter(x => x.i === 7);
  judge(last.map(({ e }) => ({ task: 7, code: e.code, worlds: [world(e.map)] }))).forEach((r, n) => assert.doesNotMatch(r[0].message, /不能用變數/, last[n].name));
  // 講義說「不行」的寫法，判定程式真的會擋
  for (const code of ["def main():\n    n = 5", "def main():\n    for i in range(3):\n        turn_left()", "def walk(n):\n    move()\ndef main():\n    walk(1)"])
    assert.match(judge([{ task: 7, code, worlds: [world(units[7].task.start)] }])[0][0].message, /不能用變數/);
});

test("用詞和版權：名詞統一，沒有破折號，題目說明不貼程式", () => {
  const all = JSON.stringify(units) + HOMEWORK;
  assert.doesNotMatch(all, /——|—|Street|Avenue|嗶嗶|不是[^。？」]{1,20}而是/);
  units.forEach(u => assert.doesNotMatch(JSON.stringify(u.task), /\\n/, u.title + " 的題目說明只寫步驟"));
});

test("原有的功能都在：列印、試指令、自測、回顧、我的繳交", () => {
  const page = read("karel/notes.html"), js = read("karel/notes.js");
  for (const id of ["unit", "print", "mine", "score", "program", "grid", "state", "buttons", "history", "quiz", "answer", "feedback", "reflect", "memo", "memoPrint"]) assert.match(page, new RegExp(`id="${id}"`), id);
  for (const step of ["move", "turn_left", "pick_beeper", "put_beeper", "repeat", "reset"]) assert.match(page, new RegExp(`data-step="${step}"`), step);
  assert.match(js, /kind:'notesReady'/);
  // 兩個檔案都帶版本號，平板才不會拿到新網頁配舊程式
  assert.equal(new Set(page.match(/notes\.(?:css|js)\?v=([\d-]+)/g).map(s => s.split("v=")[1])).size, 1);
  assert.doesNotMatch(read("karel/notes.css"), /font-family/);
});
