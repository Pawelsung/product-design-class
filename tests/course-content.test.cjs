// 所有課程通用的內容結構檢查：每一門課的每一節都跑同一套，新增一門課不必改這個檔。
// 規則都照程式實際讀的欄位訂（js/student.js、js/teacher.js、js/tools/*.js），失敗訊息寫「課程｜節次｜頁面｜欄位：哪裡不對」。
const test = require("node:test");
const assert = require("node:assert/strict");
const { exists, scriptsOf, isLessonFile, catalogFiles, lessonFiles, base, loadAll, eachLesson } = require("./helpers/courses.cjs");

/* 已知待修：現有課程內容真的違規、但還沒修的地方。
   一筆寫 { at: "課程｜節次｜頁面｜欄位", why: "為什麼先放著" }，at 要和失敗訊息冒號前面那一段一模一樣。
   清單外的新違規照樣會失敗；清單裡的修好之後，最後一個測試會提醒把它拿掉。
   目前沒有待修的項目。 */
const KNOWN = [];

const env = loadAll();
const units = eachLesson(env);

/* ---------- 小工具 ---------- */
const isStr = v => typeof v === "string" && v.trim() !== "";
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const show = v => v === undefined ? "沒有寫" : JSON.stringify(v).slice(0, 60);
const dup = list => [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];

/* 一項檢查跑過所有節次，回傳 [{ at, msg }]。check(unit, bad)；bad(頁面代號或 null, 欄位, 說明) */
function collect(check, list = units) {
  const out = [];
  for (const u of list) check(u, (page, field, msg) => out.push({ at: `${u.course ? u.course.id : "（不屬於任何課程）"}｜${u.n}｜${page || "（這一節）"}｜${field}`, msg }));
  return out;
}
const known = v => KNOWN.some(k => k.at === v.at);
function clean(check, list) {
  const left = collect(check, list).filter(v => !known(v)).map(v => `${v.at}：${v.msg}`);
  assert.deepEqual(left, [], "\n" + left.join("\n") + "\n");
}

/* 欄位檢查用的寫法：v.str(物件, 欄位, 前綴) 之類，不合就記一筆 */
function rules(bad) {
  const v = {
    bad,
    str(o, k, at = "") { if (!isStr(o?.[k])) bad(at + k, "要是有內容的文字，實際是 " + show(o?.[k])); },
    optStr(o, k, at = "") { if (o?.[k] !== undefined) v.str(o, k, at); },
    num(o, k, at = "", { min = -Infinity, max = Infinity, int = false } = {}) {
      const x = o?.[k];
      if (typeof x !== "number" || !Number.isFinite(x) || x < min || x > max || (int && !Number.isInteger(x))) bad(at + k, `要是${int ? "整數" : "數字"}${min > -Infinity ? `，最小 ${min}` : ""}${max < Infinity ? `，最大 ${max}` : ""}，實際是 ${show(x)}`);
    },
    optNum(o, k, at, opt) { if (o?.[k] !== undefined) v.num(o, k, at, opt); },
    bool(o, k, at = "") { if (typeof o?.[k] !== "boolean") bad(at + k, "要是 true 或 false，實際是 " + show(o?.[k])); },
    arr(o, k, at = "", min = 1) {
      const a = o?.[k];
      if (!Array.isArray(a)) { bad(at + k, "要是陣列，實際是 " + show(a)); return []; }
      if (a.length < min) bad(at + k, `至少要有 ${min} 項，實際 ${a.length} 項`);
      return a;
    },
    optArr(o, k, at, min) { return o?.[k] === undefined ? [] : v.arr(o, k, at, min); },
    strs(o, k, at = "", min = 1) { v.arr(o, k, at, min).forEach((s, i) => { if (!isStr(s)) bad(`${at}${k}[${i}]`, "要是有內容的文字，實際是 " + show(s)); }); },
    optStrs(o, k, at, min) { if (o?.[k] !== undefined) v.strs(o, k, at, min); },
    obj(o, k, at = "") { if (!isObj(o?.[k])) { bad(at + k, "要是物件，實際是 " + show(o?.[k])); return null; } return o[k]; },
    oneOf(o, k, at, set) { if (!set.includes(o?.[k])) bad(at + k, `要是 ${set.join("、")} 其中一個，實際是 ${show(o?.[k])}`); },
    uniq(list, k, at) { dup(list.map(x => x?.[k])).forEach(x => bad(at, `${k} 重複：${show(x)}`)); },
    /* 雙語文字 { en, zh }：英文一定要有，中文可省 */
    bi(o, k, at = "") { const b = v.obj(o, k, at); if (b) { v.str(b, "en", `${at}${k}.`); v.optStr(b, "zh", `${at}${k}.`); } },
    optBi(o, k, at) { if (o?.[k] !== undefined) v.bi(o, k, at); },
    /* 表格：每一列的格數要和欄位數一樣 */
    table(t, at) {
      const cols = v.arr(t, "cols", at);
      v.arr(t, "rows", at).forEach((r, i) => { if (!Array.isArray(r) || r.length !== cols.length) bad(`${at}rows[${i}]`, `這一列要有 ${cols.length} 格（和 cols 一樣多），實際是 ${show(r)}`); });
    }
  };
  return v;
}

/* ---------- 1. 每一節的基本資料 ---------- */
function checkLesson({ n, L, course }, bad) {
  const v = rules((f, m) => bad(null, f, m));
  if (!course) bad(null, "COURSES", "這一節沒有列在任何一門課的 lessons 裡，開課畫面選不到");
  for (const k of ["title", "chip", "book"]) v.str(L, k);
  v.strs(L, "agenda");
  v.bool(L, "usesAI");
  v.arr(L, "slots", "", 0).forEach((s, i) => { if (!isStr(s)) bad(null, `slots[${i}]`, "要是頁面代號，實際是 " + show(s)); });
  const pages = v.arr(L, "pages");
  if (pages[0] && pages[0].type !== "login") bad(pages[0].id, "type", "每一節的第一頁是登入封面（type: \"login\"），實際是 " + show(pages[0].type));
  /* 第幾節的寫法由 lessonName() 組出來，不能出現 undefined */
  const name = env.get(`lessonName(${n})`);
  if (/undefined|NaN|null/.test(name)) bad(null, "period", "節次名稱組出來是「" + name + "」");
  if (L.cycles !== undefined) v.strs(L, "cycles");
}

/* ---------- 2. 每一頁的代號與類型 ---------- */
function checkPages({ L }, bad) {
  const pages = L.pages || [], ids = pages.map(p => p && p.id);
  pages.forEach((p, i) => {
    const id = isStr(p?.id) ? p.id : `第 ${i + 1} 頁`;
    if (!isStr(p?.id)) bad(id, "id", "每一頁都要有代號，實際是 " + show(p?.id));
    else if (ids.indexOf(p.id) !== i) bad(id, "id", "同一節裡代號重複");
    if (!env.builtin.includes(p?.type) && !env.TOOLS[p?.type]) bad(id, "type", `不是學生頁認得的類型，也沒有工具登記：${show(p?.type)}`);
    const v = rules((f, m) => bad(id, f, m));
    v.str(p, "title"); v.str(p, "time"); v.optStr(p, "sub");
    if (p.scope !== undefined && p.scope !== "g") bad(id, "scope", "小組頁寫 \"g\"，個人頁不寫，實際是 " + show(p.scope));
    if (p.cycle !== undefined) v.num(p, "cycle", "", { min: 1, max: (L.cycles || []).length, int: true });
  });
}

/* ---------- 3. 各種頁面類型自己的欄位 ---------- */
const ITEM_KINDS = ["text", "area", "choice", "radio", "check", "order6", "stagepair"];   // 課前問卷、自學單的題型（student.js）
const WITH_OPTIONS = ["choice", "radio", "check"];
const CARD_KINDS = ["cover", "points", "big", "vs", "flow", "quiz", "youtube", "photo", "gallery", "table", "html", "end"]; // 講解卡（tools/lesson.js）
const RFORM_KINDS = ["text", "long", "num", "list", "table", "choice", "check", "link"];  // 研究課表單欄位（tools/research.js）

function items(v, list, at) {
  list.forEach((it, i) => {
    const a = `${at}[${i}].`;
    v.str(it, "key", a); v.str(it, "label", a); v.oneOf(it, "kind", a, ITEM_KINDS);
    if (WITH_OPTIONS.includes(it?.kind)) v.strs(it, "options", a, 2);
  });
}
const panels = (v, p) => { if (p.panels !== undefined) { if (!Array.isArray(p.panels) || p.panels.length !== 2) v.bad("panels", "雙欄圖一次看一側，要剛好兩個說明"); else v.strs(p, "panels"); if (!p.img) v.bad("img", "有 panels 就要有圖"); } };
const pairs = (v, p, k) => v.arr(p, k).forEach((r, i) => { if (!Array.isArray(r) || r.length !== 2 || !r.every(isStr)) v.bad(`${k}[${i}]`, "要是兩段文字，實際是 " + show(r)); });

const SPEC = {
  login(v, p) { v.str(p, "sub"); },
  vote(v, p) { v.strs(p, "options", "", 2); panels(v, p); v.optStrs(p, "lines"); if (p.intro3 !== undefined) pairs(v, p, "intro3"); for (const k of ["caption", "revealCaption", "intro", "question", "foot"]) v.optStr(p, k); },
  wall(v, p) { v.str(p, "prompt"); v.str(p, "placeholder"); v.num(p, "max", "", { min: 1, int: true }); v.optStrs(p, "lines"); v.optStr(p, "source"); v.optStr(p, "revealTitle"); },
  reveal(v, p) { v.str(p, "left"); v.str(p, "right"); pairs(v, p, "rows"); },
  info(v, p) { panels(v, p); v.optStrs(p, "lines"); if (p.pair !== undefined) pairs(v, p, "pair"); v.optStr(p, "foot"); v.optStr(p, "ask"); },
  judge(v, p) { pairs(v, p, "rows"); },
  form(v, p) {
    const fields = v.arr(p, "fields");
    fields.forEach((f, i) => { const a = `fields[${i}].`; v.str(f, "key", a); v.str(f, "label", a); v.oneOf(f, "kind", a, ["text", "product", "stages", "list3", "list3src"]); });
    v.uniq(fields, "key", "fields"); v.strs(p, "card");
  },
  feedback(v, p) {
    const q = v.arr(p, "questions"); v.strs(p, "questions");
    /* 提示、範例照題號一題對一個，那一題沒有就留空字串 */
    for (const k of ["hints", "examples"]) { v.optArr(p, k, "", 0).forEach((s, i) => { if (typeof s !== "string") v.bad(`${k}[${i}]`, "要是文字，實際是 " + show(s)); }); if ((p[k] || []).length > q.length) v.bad(k, `一題對一個，題目只有 ${q.length} 題`); }
  },
  voice(v, p) { v.strs(p, "used"); v.strs(p, "unused"); },
  cards(v, p) { v.str(p, "slot2"); },
  aicompare(v, p) { v.str(p, "prompt"); },
  tricolor(v, p) { v.str(p, "quote"); const e = v.obj(p, "evidence"); if (e) { v.oneOf(e, "kind", "evidence.", ["glove", "wall", "text"]); v.str(e, "text", "evidence."); v.optStrs(e, "words", "evidence."); } },
  survey(v, p) { const list = v.arr(p, "items"); items(v, list, "items"); v.uniq(list, "key", "items"); },
  wsq(v, p) {
    const all = [];
    v.arr(p, "sections").forEach((s, i) => {
      const a = `sections[${i}].`;
      for (const k of ["tag", "title", "task"]) v.str(s, k, a);
      const list = v.arr(s, "items", a); items(v, list, a + "items"); all.push(...list);
    });
    v.uniq(all, "key", "sections");
    if (p.cards !== undefined) pairs(v, p, "cards");
  },
  rubric(v, p) { v.strs(p, "items"); v.str(p, "target"); },
  needcheck(v, p) { v.strs(p, "checks"); },
  qwall(v, p) { v.str(p, "from"); },

  slides(v, p) { v.arr(p, "slides").forEach((n, i) => { if (!Number.isInteger(n)) v.bad(`slides[${i}]`, "要是投影片頁碼，實際是 " + show(n)); }); },
  lesson(v, p) {
    v.arr(p, "cards").forEach((c, i) => {
      const a = `cards[${i}].`;
      v.oneOf(c, "kind", a, CARD_KINDS);
      v.optBi(c, "head", a); v.optStr(c, "note", a);
      v.optArr(c, "say", a).forEach((_, k) => v.bi(c.say, k, `${a}say.`));
      const list = () => v.arr(c, "items", a);
      switch (c?.kind) {
        case "cover": case "big": v.str(c, "en", a); break;
        case "points": case "flow": list().forEach((_, k) => v.str(c.items[k], "en", `${a}items[${k}].`)); break;
        case "vs": for (const side of ["left", "right"]) { const s = v.obj(c, side, a); if (s) { v.str(s, "en", `${a}${side}.`); v.optArr(s, "lines", `${a}${side}.`).forEach((_, k) => v.bi(s.lines, k, `${a}${side}.lines.`)); } } break;
        case "quiz":
          v.optStrs(c, "options", a, 2);
          list().forEach((it, k) => { const b = `${a}items[${k}].`; v.str(it, "en", b); v.str(it, "ans", b); v.optBi(it, "say", b); if (c.options && !c.options.includes(it?.ans)) v.bad(b + "ans", `答案 ${show(it?.ans)} 不在 options 裡`); });
          break;
        case "youtube":
          v.str(c, "yt", a); v.optNum(c, "start", a, { min: 0 }); v.optNum(c, "end", a, { min: 0 });
          if (typeof c.start === "number" && typeof c.end === "number" && c.end <= c.start) v.bad(a + "end", `結束秒數要比開始（${c.start}）大，實際是 ${c.end}`);
          v.optArr(c, "ask", a).forEach((_, k) => v.bi(c.ask, k, `${a}ask.`));
          break;
        case "photo":
          v.str(c, "src", a); v.optBi(c, "caption", a); v.optArr(c, "steps", a).forEach((_, k) => v.bi(c.steps, k, `${a}steps.`));
          if (c.table !== undefined) v.table(c.table, a + "table.");
          break;
        case "gallery":
          list().forEach((it, k) => v.str(it, "src", `${a}items[${k}].`));
          if (Array.isArray(c.items) && (c.items.length < 2 || c.items.length > 4)) v.bad(a + "items", `照片並排是 2–4 張，實際 ${c.items.length} 張`);
          break;
        case "table": v.table(c, a); break;
        case "html": {
          v.str(c, "html", a); v.optStr(c, "student", a);
          /* 逐步出現的元素：程式只認 class="ls-r" data-r="k" 這個寫法，第 k 步（1…reveal）才出現 */
          const html = String(c.html || ""), steps = [...html.matchAll(/class="ls-r" data-r="(\d+)"/g)].map(m => +m[1]);
          const all = (html.match(/data-r=/g) || []).length, n = c.reveal || 0;
          if (c.reveal !== undefined) v.num(c, "reveal", a, { min: 0, int: true });
          if (all !== steps.length) v.bad(a + "html", `有 ${all - steps.length} 個 data-r 沒有寫成 class="ls-r" data-r="…"，永遠不會出現`);
          steps.filter(k => k < 1 || k > n).forEach(k => v.bad(a + "html", `data-r="${k}" 超過 reveal（${n}），永遠不會出現`));
          for (let k = 1; k <= n; k++) if (!steps.includes(k)) v.bad(a + "reveal", `第 ${k} 步沒有任何元素出現，老師會空按一次`);
          break;
        }
      }
    });
  },
  energysort(v, p) {
    const cards = v.arr(p, "cards");
    cards.forEach((c, i) => { const a = `cards[${i}].`; for (const k of ["id", "en", "zh", "why"]) v.str(c, k, a); v.bool(c, "primary", a); if (c?.primary && typeof c.renewable !== "boolean") v.bad(a + "renewable", "初級能源要寫是不是再生能源（true／false）"); });
    v.uniq(cards, "id", "cards");
    if (cards.length && !cards.some(c => !c?.challenge)) v.bad("cards", "主關卡沒有卡（全部都是 challenge）");
    v.optNum(p, "minutes", "", { min: 1 }); v.optStr(p, "rulesHTML");
  },
  readaloud(v, p) {
    const list = v.arr(p, "sentences");
    list.forEach((s, i) => {
      const a = `sentences[${i}].`; v.str(s, "id", a); v.str(s, "en", a); v.strs(s, "tiles", a, 2);
      /* 學生把詞塊排成句子，再聽 en 的示範：排出來要和示範是同一句 */
      const norm = t => String(t).replace(/\s+/g, " ").trim();
      if (Array.isArray(s?.tiles) && norm(s.tiles.join(" ")) !== norm(s.en)) v.bad(a + "tiles", `詞塊排起來是「${norm(s.tiles.join(" "))}」，和句子「${norm(s.en)}」不一樣`);
    });
    v.uniq(list, "id", "sentences");
  },
  elecbill(v, p) {
    v.num(p, "rate", "", { min: 0.01 });
    v.arr(p, "pairs").forEach((pair, i) => { for (const side of ["a", "b"]) { const a = `pairs[${i}].${side}.`, o = v.obj(pair, side, `pairs[${i}].`); if (o) { v.str(o, "en", a); v.num(o, "w", a, { min: 0.01 }); v.num(o, "h", a, { min: 0.01 }); } } });
  },
  household(v, p) {
    const inputs = v.arr(p, "inputs"); inputs.forEach((_, i) => v.bi(inputs, i, "inputs."));
    const list = v.arr(p, "items");
    list.forEach((it, i) => {
      const a = `items[${i}].`; v.str(it, "id", a); v.str(it, "en", a); v.bi(it, "output", a);
      if (!inputs.some(x => x?.en === it?.input)) v.bad(a + "input", `輸入 ${show(it?.input)} 不在 inputs 的選項裡，學生選不到正確答案`);
      v.arr(it, "wrong", a).forEach((w, k) => { v.bi(it.wrong, k, `${a}wrong.`); if (w?.en === it?.output?.en) v.bad(`${a}wrong.${k}`, "錯的選項和正確輸出一樣"); });
    });
    v.uniq(list, "id", "items"); v.optStr(p, "rulesHTML");
  },
  arcade(v, p) {
    const list = v.arr(p, "items");
    list.forEach((it, i) => { for (const k of ["src", "conv", "out"]) v.bi(it, k, `items[${i}].`); });
    for (const k of ["seconds", "lives", "perRound"]) v.num(p, k, "", { min: 1, int: true });
    if (p.perRound > list.length) v.bad("perRound", `一局 ${p.perRound} 題，題庫只有 ${list.length} 題`);
  },
  gearlab(v, p) { v.arr(p, "sentences").forEach((_, i) => v.bi(p.sentences, i, "sentences.")); },
  assembly(v, p) {
    const steps = v.arr(p, "steps");
    steps.forEach((s, i) => { const a = `steps[${i}].`; for (const k of ["id", "en", "zh"]) v.str(s, k, a); if (!isStr(s?.photo) && !Number.isInteger(s?.slide)) v.bad(a + "photo", "每一步要有照片（photo），或退回用的簡報頁碼（slide）"); });
    v.uniq(steps, "id", "steps"); v.bi(p, "say"); if (p.say) v.str(p.say, "zh", "say.");
  },
  fandesign(v, p) {
    const list = v.optArr(p, "factors");
    list.forEach((f, i) => {
      const a = `factors[${i}].`; for (const k of ["key", "en", "rule", "ruleEn"]) v.str(f, k, a);
      v.arr(f, "options", a, 2).forEach((o, k) => { const b = `${a}options[${k}].`; v.str(o, "en", b); if (!isStr(o?.v) && typeof o?.v !== "number") v.bad(b + "v", "選項的值要是文字或數字，實際是 " + show(o?.v)); });
    });
    v.uniq(list, "key", "factors"); if (p.say !== undefined) v.bi(p, "say");
  },
  contest(v, p) {
    if (p.rubric === undefined) return;
    for (const k of ["wind", "speed", "body", "fan"]) {
      const r = v.obj(p.rubric, k, "rubric."), a = `rubric.${k}.`; if (!r) continue;
      v.str(r, "label", a);
      const levels = v.arr(r, "levels", a);
      levels.forEach((l, i) => {
        const ok = Array.isArray(l) && "ABCDE".includes(l[0]) && l[0].length === 1 && isStr(l[1]);
        if (!ok) v.bad(`${a}levels[${i}]`, "要是 [等第 A–E, 說明…]，實際是 " + show(l));
        /* 受風距離、行進速度是用第三格的門檻換算等第 */
        else if ((k === "wind" || k === "speed") && typeof l[2] !== "number") v.bad(`${a}levels[${i}]`, "第三格要是換算等第的門檻數字，實際是 " + show(l[2]));
      });
      v.uniq(levels.map(l => ({ 等第: l?.[0] })), "等第", a + "levels");
      if (k === "wind" || k === "speed") levels.forEach((l, i) => { if (i && typeof l?.[2] === "number" && l[2] >= levels[i - 1]?.[2]) v.bad(`${a}levels[${i}]`, "門檻要由高到低排，程式取第一個達到的等第"); });
    }
  },
  showtime(v, p) { v.str(p, "contestPage"); },
  rform(v, p) {
    const fields = v.arr(p, "fields");
    fields.forEach((f, i) => {
      const a = `fields[${i}].`; v.str(f, "key", a); v.str(f, "label", a); v.oneOf(f, "kind", a, RFORM_KINDS);
      for (const k of ["rows", "max", "n", "min"]) v.optNum(f, k, a, { min: 1, int: true });
      if (f?.kind === "table") v.strs(f, "cols", a);
      if (f?.kind === "choice" || f?.kind === "check") v.strs(f, "options", a, f.kind === "choice" ? 2 : 1);
      if (f?.kind === "list") { const n = f.n || 3; if ((f.min || 1) > n) v.bad(a + "min", `至少要填 ${f.min} 項，可是只有 ${n} 格`); if ((f.placeholders || []).length > n) v.bad(a + "placeholders", `提示有 ${f.placeholders.length} 個，可是只有 ${n} 格`); }
      v.optStrs(f, "placeholders", a); v.optStr(f, "placeholder", a); v.optStr(f, "hint", a);
    });
    v.uniq(fields, "key", "fields");
    for (const k of ["lead", "screenText", "got"]) v.optStr(p, k);
    v.optStrs(p, "read"); v.optStrs(p, "show");
    if (p.peer !== undefined) { v.str(p.peer, "from", "peer."); v.optNum(p.peer, "n", "peer.", { min: 1, int: true }); }
  },
  rslides(v, p) {
    v.arr(p, "cards").forEach((c, i) => {
      const a = `cards[${i}].`; v.str(c, "h", a);
      for (const k of ["big", "sub", "note", "code"]) v.optStr(c, k, a);
      v.optStrs(c, "lines", a); if (c?.table !== undefined) v.table(c.table, a + "table.");
      if (c?.art !== undefined && !env.ART[c.art]) v.bad(a + "art", `js/art.js 沒有第 ${show(c.art)} 張插圖`);
    });
  },
  rquiz(v, p) {
    v.arr(p, "items").forEach((it, i) => {
      const a = `items[${i}].`; v.str(it, "q", a); v.optStr(it, "code", a);
      const opts = v.arr(it, "options", a, 2); v.strs(it, "options", a, 2);
      /* ans 可省（沒有標準答案的投票題）；有寫就要指到存在的選項，並附說明 */
      if (it?.ans != null) { v.num(it, "ans", a, { min: 0, max: opts.length - 1, int: true }); v.str(it, "why", a); }
    });
    v.optStrs(p, "read"); v.optStr(p, "lead"); v.optStr(p, "extra");
  },
  rshow(v, p) { v.strs(p, "from"); v.optStr(p, "limit"); v.optStrs(p, "rubric"); v.optStrs(p, "report"); },
  rdata(v, p) { v.num(p, "per", "", { min: 1, int: true }); v.str(p, "unit"); v.optStr(p, "lead"); },
  rchart(v, p) { v.str(p, "from"); v.optStr(p, "lead"); },
  karel(v, p) {
    v.str(p, "question");
    v.num(p, "task", "", { min: 0, max: env.karelTasks.length - 1, int: true });
    const extra = (env.karelTasks[p.task] || {}).extra || [];
    if (p.challenges !== undefined) { v.num(p, "challenges", "", { min: 0, max: 2, int: true }); if (p.challenges > extra.length) v.bad("challenges", `這一關在 karel/course.js 只有 ${extra.length} 題挑戰題，寫了 ${p.challenges}`); }
  },
  sketch(v, p) { v.str(p, "prompt"); v.optNum(p, "max", "", { min: 1, int: true }); }
};
function checkFields({ L }, bad) {
  for (const p of L.pages || []) if (p && SPEC[p.type]) SPEC[p.type](rules((f, m) => bad(p.id, f, m)), p);
}

/* ---------- 4. 互相引用：送出代表、別頁的作答、上一節帶入 ---------- */
/* 研究課工具（r 開頭）用頁面代號跨節找題目（research.js 的 pageDef），找得到的才算 */
function rPage(id, lessons) {
  for (const L of Object.values(lessons)) for (const p of L.pages || []) if (p.id === id && env.TOOLS[p.type] && p.type[0] === "r") return p;
  return null;
}
function checkRefs({ n, L, course }, bad, lessons = env.LESSONS) {
  const pages = L.pages || [], slots = L.slots || [], here = id => pages.find(p => p.id === id);
  const used = new Set();
  for (const p of pages) {
    for (const k of ["slot", "slot2"]) if (p[k] !== undefined) { used.add(p[k]); if (!slots.includes(p[k])) bad(p.id, k, `${show(p[k])} 沒有列在這一節的 slots，分組時不會選出這一頁的送出代表`); }
    if (p.scope === "g" && !isStr(p.slot)) bad(p.id, "slot", "小組頁要寫 slot，才知道誰是送出代表");
    const same = (k, type) => { if (p[k] === undefined) return; const q = here(p[k]); if (!q) bad(p.id, k, `這一節沒有 ${show(p[k])} 這一頁`); else if (type && q.type !== type) bad(p.id, k, `${show(p[k])} 要是 ${type} 頁，實際是 ${q.type}`); };
    const far = (id, k, type) => { const q = rPage(id, lessons); if (!q) bad(p.id, k, `找不到研究課的頁面 ${show(id)}`); else if (type && q.type !== type) bad(p.id, k, `${show(id)} 要是 ${type} 頁，實際是 ${q.type}`); };
    if (p.type === "qwall") same("from");
    if (p.type === "rubric") same("target");
    if (p.type === "feedback") same("ref");
    if (p.type === "showtime") same("contestPage", "contest");
    if (p.type === "rform") { (p.show || []).forEach((id, i) => far(id, `show[${i}]`)); if (p.peer) far(p.peer.from, "peer.from"); }
    if (p.type === "rshow") (p.from || []).forEach((id, i) => far(id, `from[${i}]`));
    if (p.type === "rchart") far(p.from, "from", "rdata");
    if (p.type === "rdata") { if (p.seed !== undefined) far(p.seed, "seed", "rdata"); if (p.condsFrom !== undefined) far(p.condsFrom, "condsFrom", "rform"); }
    /* 研究課跨節用代號找頁面，所以 r 開頭的頁面代號全站不能重複 */
    if (env.TOOLS[p.type] && String(p.type)[0] === "r") for (const [m, other] of Object.entries(lessons)) if (+m !== n && (other.pages || []).some(q => q.id === p.id && env.TOOLS[q.type] && q.type[0] === "r")) bad(p.id, "id", `和第 ${m} 節的頁面代號重複，跨節帶入會拿錯頁`);
  }
  slots.forEach((s, i) => { if (!used.has(s)) bad(null, `slots[${i}]`, `${show(s)} 沒有任何一頁在用`); });
  const imp = L.importFrom;
  if (imp !== undefined) {
    const v = rules((f, m) => bad(null, "importFrom." + f, m));
    v.str(imp, "key"); v.str(imp, "label");
    const from = lessons[imp.lesson], order = course ? course.lessons : [];
    if (!from) bad(null, "importFrom.lesson", `沒有第 ${show(imp.lesson)} 節`);
    else {
      if (!order.includes(imp.lesson)) bad(null, "importFrom.lesson", `第 ${imp.lesson} 節不在同一門課`);
      else if (order.indexOf(imp.lesson) >= order.indexOf(n)) bad(null, "importFrom.lesson", `只能帶入前面的節次，第 ${imp.lesson} 節排在這一節之後`);
      if (imp.page !== undefined && !(from.pages || []).some(p => p.id === imp.page)) bad(null, "importFrom.page", `第 ${imp.lesson} 節沒有 ${show(imp.page)} 這一頁`);
    }
  }
}

/* ---------- 5. 本站檔案：圖片、音訊、簡報截圖 ---------- */
function walk(value, at, visit) {
  if (typeof value === "string") visit(value, at);
  else if (Array.isArray(value)) value.forEach((x, i) => walk(x, `${at}[${i}]`, visit));
  else if (isObj(value)) for (const k of Object.keys(value)) walk(value[k], at ? `${at}.${k}` : k, visit);
}
const MEDIA = "png|jpe?g|webp|svg|gif|avif|mp3|wav|ogg|m4a|mp4|webm|pdf|json|html";
const WHOLE = new RegExp(`^[\\w.-]+(?:/[\\w.@-]+)+\\.(?:${MEDIA})$`, "i");
const EMBED = /(?:\b(?:src|href|poster)\s*=\s*["']|url\(\s*["']?)([^"')\s>]+)/gi;
const local = url => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url);
/* 一段文字裡提到的本站檔案 */
function filesIn(text) {
  if (WHOLE.test(text)) return [text];
  return [...text.matchAll(EMBED)].map(m => m[1]).filter(local).map(u => u.replace(/[?#].*$/, "")).filter(Boolean);
}
function checkFiles({ L }, bad) {
  const slide = n => env.get(`TT.slide(${JSON.stringify(n)})`);
  for (const p of L.pages || []) {
    walk(p, "", (text, at) => filesIn(text).forEach(f => { if (!exists(f)) bad(p.id, at, `找不到檔案 ${f}`); }));
    /* 產品設計課的圖用代號，對到 content.js 的 IMAGES */
    if (env.builtin.includes(p.type)) for (const k of ["img", "revealImg", "imgFirst"]) if (p[k] !== undefined) {
      if (!env.IMAGES[p[k]]) bad(p.id, k, `IMAGES 裡沒有 ${show(p[k])}`);
      else if (!exists(env.IMAGES[p[k]])) bad(p.id, k, `找不到檔案 ${env.IMAGES[p[k]]}`);
    }
    if (p.type === "slides") (p.slides || []).forEach((n, i) => { if (!exists(slide(n))) bad(p.id, `slides[${i}]`, `找不到檔案 ${slide(n)}`); });
    /* 組裝步驟沒有實拍照片時退回簡報截圖 */
    if (p.type === "assembly") (p.steps || []).forEach((s, i) => { if (!s.photo && Number.isInteger(s.slide) && !exists(slide(s.slide))) bad(p.id, `steps[${i}].slide`, `找不到檔案 ${slide(s.slide)}`); });
  }
}

/* ---------- 6. 文字：不能是空的，不能留著還沒寫完的記號 ---------- */
const DRAFT = /\b(?:TODO|TBD|FIXME|XXX+|lorem ipsum)\b|待補|待填|待定|待確認|佔位|占位|暫定文字|之後再[補寫填]|\bundefined\b|\[object Object\]|\bNaN\b/i;
/* 兩種照位置對的空格是故意留的：表格左上角那一格（cols[0]）、回饋題「這一題沒有提示／範例」 */
const BLANK_OK = /(?:^|\.)table\.cols\[0\]$|^(?:hints|examples)\[\d+\]$/;
function checkText({ L }, bad) {
  const visit = page => (text, at) => {
    if (text.trim() === "") { if (!BLANK_OK.test(at)) bad(page, at, "文字是空的"); }
    else { const m = DRAFT.exec(text); if (m) bad(page, at, `留著還沒寫完的記號「${m[0]}」：${show(text)}`); }
  };
  const { pages, ...rest } = L;
  walk(rest, "", visit(null));
  for (const p of pages || []) walk(p, "", visit(p.id));
}

/* ====================== 測試 ====================== */

test("課程目錄：每門課的資料齊全，每一節剛好屬於一門課", () => {
  const out = [], bad = (c, f, m) => out.push(`${c}｜${f}：${m}`);
  assert.ok(env.COURSES.length > 0 && units.length > 0, "至少要有一門課、一節");
  dup(env.COURSES.map(c => c.id)).forEach(id => bad(id, "id", "課程代號重複"));
  for (const c of env.COURSES) {
    const v = rules((f, m) => bad(c.id, f, m));
    for (const k of ["id", "title", "unit", "publisher"]) v.str(c, k);
    v.bool(c, "bilingual");
    if (!env.GRADE_ZH[c.grade]) bad(c.id, "grade", "不是開課畫面篩得到的年級：" + show(c.grade));
    v.arr(c, "lessons").forEach((n, i) => {
      if (!env.LESSONS[n]) bad(c.id, `lessons[${i}]`, `找不到第 ${show(n)} 節的教材`);
      const owners = env.COURSES.filter(x => x.lessons.includes(n)).map(x => x.id);
      if (owners.length > 1 && owners[0] === c.id) bad(c.id, `lessons[${i}]`, `第 ${n} 節同時列在 ${owners.join("、")}`);
    });
    dup(c.lessons).forEach(n => bad(c.id, "lessons", `第 ${n} 節列了兩次`));
    /* 雙語課的課室英語抽屜（tools.js 的 classroomEnglishBox） */
    if (c.classroomEnglish !== undefined) {
      v.arr(c.classroomEnglish, "teacher", "classroomEnglish.").forEach((r, i) => { if (!Array.isArray(r) || r.length !== 3 || !r.every(isStr)) bad(c.id, `classroomEnglish.teacher[${i}]`, "要是 [分類, 英文, 中文]，實際是 " + show(r)); });
      v.arr(c.classroomEnglish, "student", "classroomEnglish.").forEach((r, i) => { if (!Array.isArray(r) || r.length !== 2 || !r.every(isStr)) bad(c.id, `classroomEnglish.student[${i}]`, "要是 [英文, 中文]，實際是 " + show(r)); });
    }
    walk(c, "", (text, at) => { if (text.trim() === "" || DRAFT.test(text)) bad(c.id, at, "文字是空的或留著還沒寫完的記號：" + show(text)); });
  }
  assert.deepEqual(out, [], "\n" + out.join("\n") + "\n");
});

test("每一節：標題、封面、今天要做的事、送出代表欄位齊全，第一頁是登入封面", () => clean(checkLesson));
test("每一頁：有代號且同一節不重複，類型是學生頁認得的或有工具登記，標題和時間有寫", () => clean(checkPages));
test("各種頁面類型：程式會讀的欄位都有，選項不空，答案指得到選項，表格欄數一致", () => clean(checkFields));
test("互相引用：送出代表、引用別頁的作答、帶入上一節，指到的頁面和節次都存在", () => clean(checkRefs));
test("本站檔案：教材提到的圖片、簡報截圖、音訊都真的在", () => {
  clean(checkFiles);
  for (const [k, file] of Object.entries(env.IMAGES)) assert.ok(exists(file), `IMAGES.${k}：找不到檔案 ${file}`);
  env.ROLE_CARDS.forEach((r, i) => { if (r && r.img) assert.ok(env.IMAGES[r.img] && exists(env.IMAGES[r.img]), `ROLE_CARDS[${i}].img：IMAGES 裡沒有 ${r.img}`); });
});
test("文字：沒有空字串，沒有 TODO、待補這類還沒寫完的記號", () => clean(checkText));

test("課程索引和教材檔一致：摘要、下載清單、兩個入口載入的目錄檔", () => {
  const { COURSE_INFO, COURSE_BUNDLES, LESSON_BUNDLE, LESSONS, lessonFile } = env;
  /* 摘要只給選課、登入、分組用，內容要和完整教材一樣（換了標題沒重新產生索引就會不一樣） */
  assert.deepEqual(Object.keys(COURSE_INFO).sort(), Object.keys(lessonFile).sort(), "COURSE_INFO 的節次要和 js/courses/ 一節一檔的教材一樣，請執行 node tools/build-course-index.cjs");
  for (const n of Object.keys(lessonFile)) {
    const L = LESSONS[n], info = COURSE_INFO[n];
    for (const k of ["title", "period", "ch", "v2", "chip", "book", "slots", "usesAI", "importFrom"]) assert.equal(JSON.stringify(info[k]), JSON.stringify(L[k]), `第 ${n} 節的摘要 ${k} 和 ${lessonFile[n]} 不一樣，請重新產生索引`);
    assert.equal(JSON.stringify(info.pages), JSON.stringify([{ id: L.pages[0].id, title: L.pages[0].title }]), `第 ${n} 節摘要的封面頁和教材不一樣`);
  }
  /* 每一節都查得到要下載哪一包，包裡的檔案都在 */
  assert.deepEqual(Object.keys(LESSON_BUNDLE).map(Number).sort((a, b) => a - b), [...env.COURSES].flatMap(c => [...c.lessons]).sort((a, b) => a - b), "LESSON_BUNDLE 要剛好列出課程目錄裡的每一節");
  for (const [n, key] of Object.entries(LESSON_BUNDLE)) {
    const bundle = COURSE_BUNDLES[key];
    assert.ok(bundle, `第 ${n} 節指到的 ${key} 不在 COURSE_BUNDLES`);
    for (const file of bundle.scripts) assert.ok(exists("js/" + file), `${key} 要下載的 js/${file} 不存在`);
    if (lessonFile[n]) assert.ok(bundle.scripts.includes(lessonFile[n]), `第 ${n} 節的教材 ${lessonFile[n]} 不在它的下載清單（${key}）裡`);
    else assert.ok(env.inCatalog.has(n), `第 ${n} 節沒有教材檔`);
  }
  /* 目錄檔兩個入口都要載入；一節一檔的教材每一個都要有人下載 */
  const downloaded = new Set(Object.values(COURSE_BUNDLES).flatMap(b => b.scripts.map(f => "js/" + f)));
  for (const file of catalogFiles()) for (const page of ["index.html", "teacher.html"]) assert.ok(scriptsOf(page).includes(file), `${page} 沒有載入課程目錄檔 ${file}`);
  for (const file of lessonFiles()) assert.ok(downloaded.has(file), `${file} 沒有列在任何一節的下載清單，請執行 node tools/build-course-index.cjs`);
  for (const page of ["index.html", "teacher.html"]) for (const file of scriptsOf(page).filter(f => f.startsWith("js/courses/"))) {
    assert.ok(exists(file), `${page} 載入的 ${file} 不存在`);
    assert.ok(!isLessonFile(file), `${page} 不該一開始就載入一節一檔的教材 ${file}`);
  }
});

test("每一節只下載索引列的那一包，就有完整的頁面，而且每一頁的工具都登記了", () => {
  for (const course of env.COURSES) for (const n of course.lessons) {
    const c = base();
    for (const file of c.get(`COURSE_BUNDLES[LESSON_BUNDLE[${n}]].scripts`)) c.run("js/" + file);
    const got = c.get(`(LESSONS[${n}] && LESSONS[${n}].pages || []).map(p => ({ id: p.id, type: p.type, tool: !!TOOLS[p.type] }))`);
    assert.deepEqual(Array.from(got, p => p.id), Array.from(env.LESSONS[n].pages, p => p.id), `${course.id}｜${n}：只下載這一包拿到的頁面和完整教材不一樣`);
    // 畫板工具不跟著課程走：老師頁一開始就載，學生頁由 CourseLoader.ensureSketch() 載（tests/loading.test.cjs 有測）
    for (const p of got) assert.ok(p.tool || p.type === "sketch" || env.builtin.includes(p.type), `${course.id}｜${n}｜${p.id}｜type：下載清單沒有帶到 ${p.type} 這個工具，學生會看到空白頁`);
    const types = c.get(`COURSE_BUNDLES[LESSON_BUNDLE[${n}]].types`);
    for (const t of types) assert.ok(c.get(`!!TOOLS[${JSON.stringify(t)}]`), `${course.id}｜${n}：索引說這一包有 ${t} 工具，下載後卻沒有登記`);
  }
});

test("下一節：指到同一門課、同一個版本、排在後面而且存在的節次，一路走得完整門課", () => {
  for (const course of env.COURSES) {
    const seen = new Set();
    for (const n of course.lessons) {
      const next = env.get(`nextLessonOf(${n})`), at = `${course.id}｜${n}｜下一節`;
      if (next === null) continue;
      assert.ok(env.LESSONS[next] && env.LESSONS[next].pages.length, `${at}：第 ${next} 節沒有教材`);
      assert.ok(course.lessons.includes(next), `${at}：第 ${next} 節不在同一門課`);
      assert.ok(course.lessons.indexOf(next) > course.lessons.indexOf(n), `${at}：第 ${next} 節排在前面，會繞圈`);
      assert.equal(!!env.LESSONS[next].v2, !!env.LESSONS[n].v2, `${at}：舊版要接舊版、新版接新版`);
      assert.ok(!seen.has(next), `${at}：第 ${next} 節被兩節同時當成下一節`);
      seen.add(next);
    }
    /* 每個版本只有最後一節沒有下一節 */
    for (const v2 of [false, true]) {
      const list = course.lessons.filter(n => !!env.LESSONS[n].v2 === v2);
      list.slice(0, -1).forEach(n => assert.notEqual(env.get(`nextLessonOf(${n})`), null, `${course.id}｜${n}｜下一節：後面還有節次，卻沒有下一節`));
    }
  }
});

test("已知待修清單：每一筆都還對得到違規，修好的要拿掉", () => {
  const all = [checkLesson, checkPages, checkFields, checkRefs, checkFiles, checkText].flatMap(c => collect(c)).map(v => v.at);
  for (const k of KNOWN) {
    assert.ok(isStr(k.at) && isStr(k.why), "待修項目要寫 at 和 why：" + show(k));
    assert.ok(all.includes(k.at), `「${k.at}」已經沒有違規，請從 KNOWN 拿掉`);
  }
});

/* 檢查本身也要驗：拿真的教材複製一份、故意改壞一個地方，確認抓得到，而且指出是哪一頁哪個欄位。
   每一筆：[名稱, 哪一項檢查, 要找哪種頁面（類型或條件；null＝任何一節）, 怎麼改壞, 應該指出的欄位, 這一節還要符合的條件]
   找不到那種頁面（課程被拿掉）就跳過那一筆。 */
const BREAK = [
  ["頁面代號重複", checkPages, null, L => { L.pages[1].id = L.pages[0].id; }, /｜id$/],
  ["沒登記的頁面類型", checkPages, null, L => { L.pages[1].type = "nosuchtool"; }, /｜type$/],
  ["頁面沒有標題", checkPages, null, L => { L.pages[1].title = " "; }, /｜title$/],
  ["這一節沒有今天要做的事", checkLesson, null, L => { L.agenda = []; }, /｜agenda$/],
  ["第一頁不是登入封面", checkLesson, null, L => { L.pages.shift(); }, /｜type$/],
  ["投票題只剩一個選項", checkFields, "vote", (L, p) => { p.options = p.options.slice(0, 1); }, /｜options$/],
  ["選擇題的答案超出選項", checkFields, "rquiz", (L, p) => { const it = p.items.find(x => x.ans != null); it.ans = it.options.length; }, /｜items\[\d+\]\.ans$/],
  ["選擇題沒有選項", checkFields, "rquiz", (L, p) => { p.items[0].options = []; }, /｜items\[0\]\.options$/],
  ["表單欄位代號重複", checkFields, "rform", (L, p) => { p.fields.push(JSON.parse(JSON.stringify(p.fields[0]))); }, /｜fields$/],
  ["表單欄位類型寫錯", checkFields, "rform", (L, p) => { p.fields[0].kind = "textarea"; }, /｜fields\[0\]\.kind$/],
  ["講解卡的表格少一格", checkFields, p => p.type === "rslides" && p.cards.some(c => c.table), (L, p) => { p.cards.find(c => c.table).table.rows[0].pop(); }, /｜cards\[\d+\]\.table\.rows\[0\]$/],
  ["講解卡的類型寫錯", checkFields, "lesson", (L, p) => { p.cards[0].kind = "poster"; }, /｜cards\[0\]\.kind$/],
  ["逐步揭曉的步數比內容多", checkFields, p => p.type === "lesson" && p.cards.some(c => c.kind === "html" && c.reveal), (L, p) => { p.cards.find(c => c.kind === "html" && c.reveal).reveal += 1; }, /｜cards\[\d+\]\.reveal$/],
  ["Karel 關卡編號不存在", checkFields, "karel", (L, p) => { p.task = env.karelTasks.length; }, /｜task$/],
  ["小組頁的送出代表沒有列在 slots", checkRefs, null, L => { L.slots = L.slots.slice(1); }, /｜slot2?$/, L => L.slots.length > 0],
  ["引用的別頁不存在", checkRefs, "rshow", (L, p) => { p.from[0] = "no-such-page"; }, /｜from\[0\]$/],
  ["帶入的節次不存在", checkRefs, null, L => { L.importFrom.lesson = -1; }, /｜importFrom\.lesson$/, L => !!L.importFrom],
  ["圖片檔不存在", checkFiles, "lesson", (L, p) => { p.cards.push({ kind: "photo", src: "img/energy/no-such-photo.webp" }); }, /｜cards\[\d+\]\.src$/],
  ["圖片代號不在 IMAGES", checkFiles, "vote", (L, p) => { p.img = "nosuchimage"; }, /｜img$/],
  ["文字是空的", checkText, null, L => { L.pages[1].sub = ""; }, /｜sub$/],
  ["留著 TODO", checkText, null, L => { L.agenda[0] = "TODO 之後再補"; }, /｜agenda\[0\]$/]
];
test("檢查本身有效：把教材改壞，就指得出是哪一節哪一頁哪個欄位", async t => {
  for (const [name, check, type, breakIt, field, pick] of BREAK) await t.test(name, st => {
    const want = typeof type === "function" ? type : p => p.type === type;
    const u = units.find(u => (type ? u.L.pages.some(want) : u.L.pages.length > 1) && (!pick || pick(u.L)));
    if (!u) return st.skip("目前沒有這種頁面");
    const L = JSON.parse(JSON.stringify(u.L));
    assert.deepEqual(collect(check, [{ ...u, L }]).filter(v => !known(v)), [], "改壞之前要是乾淨的");
    const p = type && L.pages.find(want);
    breakIt(L, p);
    const got = collect(check, [{ ...u, L }]).map(v => v.at);
    assert.ok(got.some(at => field.test(at) && at.startsWith(`${u.course.id}｜${u.n}｜`)), `應該抓到 ${field}，實際抓到：${JSON.stringify(got)}`);
  });
});
