const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const script = fs.readFileSync(path.join(__dirname, "../js/page-hints.js"), "utf8");
const flush = () => new Promise(done => setImmediate(done));

function harness() {
  const streams = [], timers = new Map(), delivered = [];
  let rev = 1, polls = 0;
  const create = vm.runInNewContext(script+";createPageHints", {
    TextDecoderStream, AbortController,
    setTimeout(cb,ms) { timers.set(cb,ms); return cb; },
    clearTimeout(cb) { timers.delete(cb); },
    fetch: async () => ({ok:true,body:new ReadableStream({start(ctrl) { streams.push(ctrl); }})})
  });
  const hints = create("test",()=>polls++,()=>rev,frame=>{
    if (frame.rev!==rev+1) return false;
    delivered.push(frame.page);
    rev++;
    return true;
  });
  return {
    hints, delivered, polls:()=>polls,
    async send(text,i=0) { streams[i].enqueue(new TextEncoder().encode(text)); await flush(); },
    runTimers() { for (const [cb,ms] of timers) if (ms<=20) { timers.delete(cb); cb(); } },
    finish() { hints.stop(); for (const stream of streams) stream.close(); }
  };
}

test("串流拆包和連續換頁只套用一次，跳版合併補查",async()=>{
  const h=harness();
  const end=h.hints.open("1234","fake",{seat:1});
  await h.send('{"rev":2,"pa');
  await h.send('ge":"a"}\n{"rev":2,"page":"a"}\n{"rev":3,"page":"b"}\n');
  h.runTimers();
  assert.deepEqual(h.delivered,["a","b"]);
  assert.equal(h.polls(),0);
  await h.send('{"rev":5,"page":"d"}\n{"rev":4,"page":"c"}\n{"rev":6}\n');
  h.runTimers();
  assert.deepEqual(h.delivered,["a","b"]);
  assert.equal(h.polls(),1);
  h.finish(); await end;
});

test("取消訂閱後舊連線與排隊提示不能切頁，未啟用直送只補查",async()=>{
  const h=harness();
  const old=h.hints.open("1234","fake",{seat:1});
  await h.send('{"rev":2}\n');
  h.hints.stop();
  const next=h.hints.open("1234","fake");
  await h.send('{"rev":2,"page":"a"}\n');
  h.runTimers();
  assert.equal(h.polls(),0);
  await h.send('{"rev":2,"page":"a"}\n',1);
  h.runTimers();
  assert.equal(h.polls(),1);
  assert.deepEqual(h.delivered,[]);
  h.finish(); await Promise.all([old,next]);
});
