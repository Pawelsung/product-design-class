/* tools/check-rpc-contract.cjs 讀 SQL 與對照的部分。真的資料庫檔不公開，這裡的 SQL、函式名、欄位全是自己編的。
   讀網站、讀示範模式的部分在 tests/rpc-contract.test.cjs。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const C = require("../tools/check-rpc-contract.cjs");

const fn = (name, params, body) => `create or replace function public.${name}(${params}) returns jsonb language plpgsql as $body$\ndeclare n int := 0; x jsonb;\nbegin\n${body}\nend $body$;\n`;
const names = s => Object.keys(s.keys).sort();
const shape = body => C.sqlShape(C.parseSql(fn("lesson_zoo", "", body)).get("lesson_zoo"));

test("讀 SQL：參數名、必填與否；註解裡的不算；同名的以後面的為準", () => {
  const sql = `
    -- create function lesson_ghost(p_a text)
    /* create function lesson_ghost2(p_a text) */
    ${fn("lesson_zoo", "p_name text, p_size numeric(6, 2), p_tag text default 'a,b)', p_n int = 3, out o_id int", "return jsonb_build_object('ok', true); -- it's fine")}
    CREATE FUNCTION lesson_two() RETURNS text LANGUAGE sql AS $$ select '-- 不是註解' $$;`;
  const fns = C.parseSql(sql);
  assert.deepEqual([...fns.keys()], ["lesson_zoo", "lesson_two"]);
  assert.deepEqual(fns.get("lesson_zoo").params, [{ name: "p_name", need: true }, { name: "p_size", need: true }, { name: "p_tag", need: false }, { name: "p_n", need: false }]);
  assert.deepEqual(fns.get("lesson_two").params, []);
  assert.match(fns.get("lesson_two").body, /'-- 不是註解'/, "引號裡面的不動");
  assert.deepEqual(C.parseSql(sql + fn("lesson_zoo", "p_new int", "return null;")).get("lesson_zoo").params, [{ name: "p_new", need: true }]);
});

test("回傳欄位：直接組的、幾個 return 合起來的；失敗的回應不算", () => {
  const s = shape(`
    if n > 3 then return jsonb_build_object('ok', false, 'error', 'FULL', 'wait', 5); end if;
    if n = 1 then return jsonb_build_object('ok', true, 'dup', true); end if;
    return jsonb_build_object('ok', true, 'cage', jsonb_build_object('id', n, 'note', null), 'count', (select count(*) from animals));`);
  assert.deepEqual(names(s), ["cage", "count", "dup", "ok"]);
  assert.deepEqual(names(s.keys.cage), ["id", "note"]);
});

test("回傳欄位：清單（jsonb_agg）、coalesce、case、先存進變數再回，都讀得到裡面的欄位", () => {
  const s = shape(`
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'born', (extract(epoch from born_at) * 1000)::bigint) order by kind), '[]'), 7 into x, n from animals where cage = 1;
    return jsonb_build_object('ok', true, 'list', x,
      'more', case when n > 1 then coalesce((select jsonb_agg(jsonb_build_object('leg', legs)) from animals), '[]') else null end);`);
  assert.deepEqual([s.keys.list.t, names(s.keys.list.of)], ["array", ["born", "kind"]]);
  assert.deepEqual([s.keys.more.t, names(s.keys.more.of)], ["array", ["leg"]]);
});

test("讀不懂的要說看不出來，不能當成通過", () => {
  assert.equal(shape("return to_jsonb(x) || other;").t, "?");
  assert.equal(shape("perform 1;").t, "?", "沒有 return");
  assert.equal(shape("return jsonb_build_object('ok', true, 'cage', to_jsonb(x));").keys.cage.t, "?");
  assert.equal(shape("x := x || jsonb_build_array(1); return jsonb_build_object('ok', true, 'a', x);").keys.a.t, "?");
});

test("錯誤碼：自己的，加上叫用的函式裡的", () => {
  const fns = C.parseSql(fn("zoo_check", "", "raise exception 'NO_CAGE';") + fn("lesson_zoo", "", "perform zoo_check(); return jsonb_build_object('ok', false, 'error', 'FULL');") + fn("lesson_two", "", "return 'OTHER_ONE';"));
  assert.deepEqual([...C.sqlCodes(fns, "lesson_zoo")].sort(), ["FULL", "NO_CAGE"]);
});

/* 對照用的一組：資料庫、網站、示範模式都一致 */
function zoo(o = {}) {
  const sql = fn("lesson_zoo", "p_key text, p_n int default 0", "if n > 1 then return jsonb_build_object('ok', false, 'error', 'FULL'); end if; return jsonb_build_object('ok', true, 'cage', jsonb_build_object('id', 1));");
  return C.compare({
    fns: C.parseSql(o.sql ?? sql),
    calls: new Map([["lesson_zoo", [{ file: "js/a.js", line: 7, keys: ["p_key"], whole: true, ...o.call }]]]), params: o.params,
    demo: new Map([["lesson_zoo", { reads: new Set(o.reads || ["p_key"]), codes: new Set(o.codes || ["FULL"]) }], ...(o.more || [])]),
    shapes: new Map([["lesson_zoo", C.shapeOf(o.back || { ok: true, cage: { id: 1 } })]]), later: o.later || [], extra: o.extra || {}
  });
}
test("對照：都一致時沒有問題；每一種「示範能跑、正式會壞」都列成問題", () => {
  assert.deepEqual(zoo(), { problems: [], notes: [], unknown: [], others: 0 });
  const one = (o, re) => { const { problems } = zoo(o); assert.equal(problems.length, 1, JSON.stringify(problems)); assert.match(problems[0], re); };
  one({ call: { keys: ["p_key", "p_kye"] } }, /不認得的參數 p_kye（js\/a\.js:7）/);
  one({ call: { keys: ["p_n"] } }, /少送了必填的參數 p_key/);
  one({ params: new Map([["lesson_zoo", [["p_key", "p_x"]]]]) }, /不認得的參數 p_x（實際操作時）/);
  one({ reads: ["p_key", "p_old"] }, /讀了資料庫沒有的參數 p_old/);
  one({ codes: ["FULL", "EMPTY"] }, /資料庫不會回 EMPTY/);
  one({ back: { ok: true, cage: { id: 1, owner: "p1" } } }, /多回了欄位 cage\.owner/);
  one({ back: { ok: true, cage: [1] } }, /種類不同 cage/);
  one({ more: [["lesson_new", { reads: new Set(), codes: new Set() }]] }, /lesson_new：資料庫沒有這支函式/);
});

test("對照：看不完整的呼叫不說少送；示範比較簡單的、已知的、還沒裝的只提醒；看不出來的另外列", () => {
  assert.deepEqual(zoo({ call: { keys: [], whole: false } }).problems, []);
  const less = zoo({ codes: [], back: { ok: true } });
  assert.deepEqual(less.problems, []);
  assert.match(less.notes.join("\n"), /少回了欄位 cage[\s\S]*都沒有模擬的錯誤碼：FULL/);
  const known = zoo({ back: { ok: true, cage: { id: 1, owner: 1 } }, extra: { "lesson_zoo cage.owner": "原因" } });
  assert.deepEqual([known.problems, known.notes.length], [[], 1]);
  assert.match(zoo({ sql: "", later: ["lesson_zoo"] }).notes[0], /資料庫還沒有/);
  assert.match(zoo({ later: ["lesson_zoo"] }).notes[0], /已經有了/);
  assert.match(zoo({ sql: fn("lesson_zoo", "p_key text", "perform 'FULL'; return jsonb_build_object('ok', true, 'cage', to_jsonb(x));") }).unknown[0], /cage/);
});

test("指令：找不到資料庫檔就略過、結束碼 0；找得到才對照，不印 SQL 內容、不寫檔；參數打錯會說怎麼用", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-contract-")), out = [], print = s => out.push(s);
  try {
    assert.equal(await C.main(["--db", dir], {}, print), 0);
    assert.match(out.join("\n"), /沒有資料庫檔，略過/);
    out.length = 0;
    fs.writeFileSync(path.join(dir, "functions.sql"), fn("zoo_secret_helper", "", "perform 'secret_table';") + fn("lesson_find", "p_key text", "return jsonb_build_object('ok', true, 'code', 1);"));
    assert.equal(await C.main([], { PDC_DB_DIR: dir }, print), 1, "只有一支函式，其他都缺");
    const text = out.join("\n");
    assert.match(text, /lesson_save：資料庫沒有這支函式/);
    assert.match(text, /lesson_find：示範模式多回了欄位 lesson、label/);
    assert.doesNotMatch(text, /zoo_secret_helper|secret_table|jsonb_build_object/);
    assert.deepEqual(fs.readdirSync(dir), ["functions.sql"]);
    await assert.rejects(C.main(["--write"], {}, print), /用法/);
  } finally { fs.rmSync(dir, { recursive: true }); }
});
