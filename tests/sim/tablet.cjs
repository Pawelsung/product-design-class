const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["content", "catalog", "common", "tools", "makeup", "focus", ...require("../helpers/env.cjs").partNames("student")].map(name => {
  const filename = path.join(__dirname, "../../js", name + ".js");
  return new vm.Script(fs.readFileSync(filename, "utf8"), { filename });
});


// 每台平板有自己的全域變數、裝置識別碼、草稿與畫面。共用模擬時鐘和 RPC。
function tablet(seat, clock, rpc) {
  const app = {}, events = {}, store = new Map();
  const context = vm.createContext({
    ...clock, setInterval() {}, URLSearchParams, location: { search: "" },
    window: { scrollTo() {}, addEventListener() {} }, Image: class {}, navigator: {}, ART: {},
    document: {
      hasFocus: () => true,
      getElementById: id => id === "app" ? app : null,
      addEventListener: (name, cb) => { (events[name] ||= []).push(cb); }, // focus.js 也監聽 click
      querySelector: () => null, querySelectorAll: () => [],
      createElement: () => ({ querySelectorAll: () => [] })
    },
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key)
    }
  });
  const run = source => vm.runInContext(source, context);
  for (const script of scripts) script.runInContext(context);
  context.rpc = rpc;
  run('CODE = "1234"');
  const answer = "虛構回答[" + seat + "]";
  return {
    seat, answer, app, run, device: run("DEVICE"),
    send() {
      events.input.forEach(cb => cb({ target: { dataset: { bind: "wall" }, value: answer } }));
      return Promise.all(events.click.map(cb => cb({ target: { closest: q => q === "[data-act]" ? { dataset: { act: "send" } } : null } })));
    }
  };
}

module.exports = { tablet };
