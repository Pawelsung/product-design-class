/* 測試用的簡易 DOM（給 tests/helpers/env.cjs 用，測試檔不用直接 require 這支）。
   只做網站程式真的用到的部分：innerHTML 解析成樹、querySelector／closest／matches、dataset、classList、
   表單欄位的 value／checked／disabled、事件往上冒泡到 document 與 window。
   沒有版面：getBoundingClientRect 一律回 0，看不到樣式。遇到不支援的選擇器會直接丟錯，不會默默找不到。 */
"use strict";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
const SELF_CLOSE_SIBLING = new Set(["li", "option", "tr", "td", "th", "p", "dt", "dd"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const decode = s => s.indexOf("&") < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1));
  return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m;
});
const escText = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const escAttr = s => String(s).replace(/[&"]/g, c => ({ "&": "&amp;", '"': "&quot;" }[c]));
const camel = k => k.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
const kebab = k => k.replace(/[A-Z]/g, c => "-" + c.toLowerCase());

/* ---------- 選擇器 ---------- */
const selCache = new Map();
function parseSelector(text) {
  if (selCache.has(text)) return selCache.get(text);
  let i = 0;
  const s = text, fail = why => { throw new Error(`簡易 DOM 不支援這個選擇器：${text}（${why}）`); };
  const ws = () => { while (/\s/.test(s[i] || "")) i++; };
  const ident = () => { const m = /^(?:\\.|[\w\u00a0-\uffff-])+/.exec(s.slice(i)); if (!m) fail("位置 " + i); i += m[0].length; return m[0].replace(/\\(.)/g, "$1"); };
  function compound() {
    const c = { tag: null, tests: [] };
    let any = false;
    for (;;) {
      const ch = s[i];
      if (ch === "*") { i++; any = true; }
      else if (ch === "#") { i++; const v = ident(); c.tests.push(el => el.id === v); any = true; }
      else if (ch === ".") { i++; const v = ident(); c.tests.push(el => { const cls = el._attrs.get("class"); return !!cls && (cls === v || (" " + cls.replace(/\s+/g, " ") + " ").includes(" " + v + " ")); }); any = true; }
      else if (ch === "[") {
        i++; ws(); const name = ident(); ws();
        let op = null, val = null;
        const m = /^([~|^$*]?=)/.exec(s.slice(i));
        if (m) {
          op = m[1]; i += op.length; ws();
          if (s[i] === '"' || s[i] === "'") { const q = s[i++]; const end = s.indexOf(q, i); if (end < 0) fail("引號沒有結束"); val = s.slice(i, end); i = end + 1; }
          else val = ident();
          ws();
        }
        if (s[i] !== "]") fail("屬性選擇器沒有結束"); i++;
        c.tests.push(el => {
          const a = el.getAttribute(name);
          if (a === null) return false;
          switch (op) {
            case null: return true;
            case "=": return a === val;
            case "^=": return val !== "" && a.startsWith(val);
            case "$=": return val !== "" && a.endsWith(val);
            case "*=": return val !== "" && a.includes(val);
            case "~=": return a.split(/\s+/).includes(val);
            case "|=": return a === val || a.startsWith(val + "-");
          }
        });
        any = true;
      } else if (ch === ":") {
        i++; const name = ident();
        if (name === "not" || name === "is" || name === "has") {
          if (s[i] !== "(") fail(":" + name + " 要有括號"); i++;
          const inner = list(")"); i++;
          if (name === "not") c.tests.push(el => !inner.some(x => matchComplex(el, x, x.length - 1)));
          else if (name === "is") c.tests.push(el => inner.some(x => matchComplex(el, x, x.length - 1)));
          else c.tests.push(el => el.querySelectorAll("*").some(d => inner.some(x => matchComplex(d, x, x.length - 1))));
        } else if (name === "checked") c.tests.push(el => !!el.checked || (el.localName === "option" && el.selected));
        else if (name === "scope") c.tests.push(el => el === scopeNow);
        else if (name === "disabled") c.tests.push(el => !!el.disabled);
        else if (name === "enabled") c.tests.push(el => !el.disabled);
        else if (name === "first-child") c.tests.push(el => el.parentNode && el.parentNode.children[0] === el);
        else if (name === "last-child") c.tests.push(el => el.parentNode && el.parentNode.children.at(-1) === el);
        else if (name === "empty") c.tests.push(el => !el.childNodes.length);
        else if (name === "nth-child") {
          const m = /^\((\d+)\)/.exec(s.slice(i)); if (!m) fail(":nth-child 只支援數字"); i += m[0].length;
          c.tests.push(el => el.parentNode && el.parentNode.children[+m[1] - 1] === el);
        } else fail("不支援 :" + name);
        any = true;
      } else if (ch && /[\w\u00a0-\uffff-]/.test(ch) && !any && !c.tag) { c.tag = ident().toLowerCase(); any = true; }
      else break;
    }
    if (!any) fail("位置 " + i);
    return c;
  }
  function complex() {
    const parts = [{ comb: null, c: compound() }];
    for (;;) {
      const before = i; ws();
      const ch = s[i];
      if (ch === undefined || ch === "," || ch === ")") break;
      let comb = " ";
      if (ch === ">" || ch === "+" || ch === "~") { comb = ch; i++; ws(); }
      else if (i === before) fail("位置 " + i);
      parts.push({ comb, c: compound() });
    }
    return parts;
  }
  function list(end) {
    const out = [];
    for (;;) {
      ws(); out.push(complex()); ws();
      if (s[i] === ",") { i++; continue; }
      if (end ? s[i] === end : i >= s.length) break;
      fail("位置 " + i);
    }
    return out;
  }
  const parsed = list(null);
  selCache.set(text, parsed);
  return parsed;
}
const matchCompound = (el, c) => (!c.tag || el.localName === c.tag) && c.tests.every(t => t(el));
function matchComplex(el, parts, k) {
  if (!matchCompound(el, parts[k].c)) return false;
  if (k === 0) return true;
  const comb = parts[k].comb;
  if (comb === ">") return !!el.parentNode && el.parentNode.nodeType === 1 && matchComplex(el.parentNode, parts, k - 1);
  if (comb === " ") { for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (matchComplex(p, parts, k - 1)) return true; return false; }
  const sibs = el.parentNode ? el.parentNode.children : [], at = sibs.indexOf(el);
  if (comb === "+") return at > 0 && matchComplex(sibs[at - 1], parts, k - 1);
  for (let j = at - 1; j >= 0; j--) if (matchComplex(sibs[j], parts, k - 1)) return true;
  return false;
}
let scopeNow = null; // :scope 指的是誰：querySelector 是被呼叫的那個元素，matches／closest 是元素自己
function scoped(scope, fn) { const prev = scopeNow; scopeNow = scope; try { return fn(); } finally { scopeNow = prev; } }
const matches = (el, sel) => { const parsed = parseSelector(sel); return scoped(el, () => parsed.some(parts => matchComplex(el, parts, parts.length - 1))); };

/* ---------- 節點 ---------- */
class Text {
  constructor(data, src) { this.nodeType = 3; this.data = data; this.parentNode = null; this._src = src ?? null; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); this._src = null; if (this.parentNode) this.parentNode._touch(); }
  get nodeValue() { return this.data; }
  get isConnected() { return !!this.parentNode && this.parentNode.isConnected; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  cloneNode() { return new Text(this.data); }
}

const REFLECT_STRING = ["id", "name", "title", "href", "src", "alt", "placeholder", "lang", "rel", "target", "role", "htmlFor:for", "className:class", "download", "min", "max", "step", "accept", "pattern", "inputMode:inputmode", "autocomplete"];
const REFLECT_BOOL = ["disabled", "hidden", "open", "readOnly:readonly", "required", "multiple", "autofocus", "controls", "loop", "muted", "async", "defer"];

class Element {
  constructor(doc, tag) {
    this.nodeType = 1; this.ownerDocument = doc; this.localName = tag.toLowerCase(); this.tagName = tag.toUpperCase(); this.nodeName = this.tagName;
    this.parentNode = null; this._attrs = new Map(); this._kids = []; this._raw = null; this._listeners = [];
  }
  get style() { return this._style || (this._style = makeStyle()); }
  /* --- 子節點（innerHTML 設定後到真的要查詢時才解析） --- */
  get _c() { if (this._kids === null) { this._kids = []; parseInto(this, this._raw); } return this._kids; }
  _touch() { for (let n = this; n && n.nodeType === 1; n = n.parentNode) { if (n._kids !== null) n._raw = null; } }
  _touchParent() { if (this.parentNode && this.parentNode._touch) this.parentNode._touch(); }
  get childNodes() { return this._c.slice(); }
  get children() { return this._c.filter(n => n.nodeType === 1); }
  get firstChild() { return this._c[0] || null; }
  get lastChild() { return this._c.at(-1) || null; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get childElementCount() { return this.children.length; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get nextElementSibling() { const s = this.parentNode ? this.parentNode.children : []; return s[s.indexOf(this) + 1] || null; }
  get previousElementSibling() { const s = this.parentNode ? this.parentNode.children : []; return s[s.indexOf(this) - 1] || null; }
  get isConnected() { for (let n = this; n; n = n.parentNode) if (n === this.ownerDocument.documentElement) return true; return false; }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  /* --- HTML 與文字 --- */
  get innerHTML() {
    if (this._raw !== null) return this._raw;
    // 沒被程式動過的標籤和文字照原始碼原樣輸出，動過的才重新組字串（屬性一律寫成 k="v"，和瀏覽器一樣）
    return this._c.map(n => n.nodeType === 3 ? (n._src ?? (RAW.has(this.localName) ? n.data : escText(n.data))) : n.outerHTML).join("");
  }
  set innerHTML(html) {
    if (this._kids) this._kids.forEach(n => { n.parentNode = null; });
    this._raw = String(html); this._kids = null;
    this._touchParent();
    if (this.localName === "textarea") this._value = undefined;
  }
  get outerHTML() {
    const open = this._src ?? `<${this.localName}${[...this._attrs].map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("")}>`;
    return VOID.has(this.localName) || (this._selfClosed && !this._c.length) ? open : `${open}${this.innerHTML}</${this.localName}>`;
  }
  get textContent() { return this._c.map(n => n.textContent).join(""); }
  set textContent(v) {
    this._c.forEach(n => { n.parentNode = null; });
    const t = new Text(String(v ?? "")); t.parentNode = this;
    this._kids = t.data ? [t] : []; this._raw = null; this._touch();
  }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  insertAdjacentHTML(where, html) {
    const tmp = new Element(this.ownerDocument, "div"); tmp.innerHTML = html;
    const nodes = tmp.childNodes;
    if (where === "beforeend") nodes.forEach(n => this.appendChild(n));
    else if (where === "afterbegin") nodes.reverse().forEach(n => this.insertBefore(n, this.firstChild));
    else if (where === "beforebegin") nodes.forEach(n => this.parentNode.insertBefore(n, this));
    else if (where === "afterend") { const ref = this.parentNode._c[this.parentNode._c.indexOf(this) + 1] || null; nodes.forEach(n => this.parentNode.insertBefore(n, ref)); }
  }
  /* --- 增刪 --- */
  appendChild(n) { return this.insertBefore(n, null); }
  append(...nodes) { nodes.forEach(n => this.appendChild(typeof n === "string" ? new Text(n) : n)); }
  prepend(...nodes) { const first = this.firstChild; nodes.forEach(n => this.insertBefore(typeof n === "string" ? new Text(n) : n, first)); }
  insertBefore(n, ref) {
    if (n.parentNode) n.parentNode.removeChild(n);
    const kids = this._c, at = ref ? kids.indexOf(ref) : -1;
    if (at < 0) kids.push(n); else kids.splice(at, 0, n);
    n.parentNode = this; this._raw = null; this._touch();
    if (n.nodeType === 1 && this.isConnected) this.ownerDocument._inserted(n);
    return n;
  }
  removeChild(n) {
    const kids = this._c, at = kids.indexOf(n);
    if (at >= 0) { kids.splice(at, 1); n.parentNode = null; this._raw = null; this._touch(); }
    return n;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceChildren(...nodes) { this.innerHTML = ""; this.append(...nodes); }
  replaceWith(...nodes) { const p = this.parentNode; if (!p) return; nodes.forEach(n => p.insertBefore(typeof n === "string" ? new Text(n) : n, this)); this.remove(); }
  cloneNode(deep) {
    const c = new Element(this.ownerDocument, this.localName);
    this._attrs.forEach((v, k) => c._attrs.set(k, v));
    if (deep) c.innerHTML = this.innerHTML;
    return c;
  }
  /* --- 屬性 --- */
  getAttribute(k) { const v = this._attrs.get(k); return v === undefined ? null : v; }
  hasAttribute(k) { return this._attrs.has(k); }
  setAttribute(k, v) { this._attrs.set(k, String(v)); this._src = null; this._touchParent(); }
  removeAttribute(k) { if (this._attrs.delete(k)) { this._src = null; this._touchParent(); } }
  toggleAttribute(k, force) { const on = force === undefined ? !this._attrs.has(k) : !!force; if (on) this.setAttribute(k, ""); else this.removeAttribute(k); return on; }
  getAttributeNames() { return [...this._attrs.keys()]; }
  get attributes() { return [...this._attrs].map(([name, value]) => ({ name, value })); }
  get dataset() {
    const el = this;
    return this._dataset || (this._dataset = new Proxy({}, {
      get: (t, k) => typeof k === "string" ? (v => v === null ? undefined : v)(el.getAttribute("data-" + kebab(k))) : undefined,
      set: (t, k, v) => { el.setAttribute("data-" + kebab(k), v); return true; },
      has: (t, k) => typeof k === "string" && el.hasAttribute("data-" + kebab(k)),
      deleteProperty: (t, k) => { el.removeAttribute("data-" + kebab(k)); return true; },
      ownKeys: () => el.getAttributeNames().filter(k => k.startsWith("data-")).map(k => camel(k.slice(5))),
      getOwnPropertyDescriptor: (t, k) => typeof k === "string" && el.hasAttribute("data-" + kebab(k)) ? { value: el.getAttribute("data-" + kebab(k)), enumerable: true, configurable: true, writable: true } : undefined
    }));
  }
  get classList() {
    const el = this, list = () => (el.getAttribute("class") || "").split(/\s+/).filter(Boolean), put = a => el.setAttribute("class", a.join(" "));
    return {
      contains: c => list().includes(c),
      add: (...cs) => put([...new Set([...list(), ...cs])]),
      remove: (...cs) => put(list().filter(c => !cs.includes(c))),
      toggle(c, force) { const on = force === undefined ? !list().includes(c) : !!force; if (on) this.add(c); else this.remove(c); return on; },
      get length() { return list().length; },
      toString: () => list().join(" "),
      [Symbol.iterator]: () => list()[Symbol.iterator]()
    };
  }
  /* --- 表單欄位 --- */
  get type() { const t = this.getAttribute("type"); return t || (this.localName === "input" ? "text" : this.localName === "button" ? "submit" : this.localName === "textarea" ? "textarea" : this.localName === "select" ? "select-one" : ""); }
  set type(v) { this.setAttribute("type", v); }
  get value() {
    if (this._value !== undefined) return this._value;
    const tag = this.localName;
    if (tag === "textarea") return this.textContent.replace(/^\n/, "");
    if (tag === "select") { const o = this.querySelectorAll("option"); const hit = o.find(x => x.hasAttribute("selected")) || o[0]; return hit ? hit.value : ""; }
    if (tag === "option") return this.hasAttribute("value") ? this.getAttribute("value") : this.textContent.trim();
    if (tag === "input" && /^(checkbox|radio)$/.test(this.type)) return this.hasAttribute("value") ? this.getAttribute("value") : "on";
    return this.getAttribute("value") ?? "";
  }
  set value(v) { this._value = String(v ?? ""); }
  get valueAsNumber() { const v = this.value; return v === "" ? NaN : +v; }
  get checked() { return this._checked !== undefined ? this._checked : this.hasAttribute("checked"); }
  set checked(v) { this._checked = !!v; }
  get selected() {
    if (this._selected !== undefined) return this._selected;
    const sel = this.closest("select");
    return sel ? sel.value === this.value : this.hasAttribute("selected");
  }
  set selected(v) { this._selected = !!v; }
  get selectedIndex() { return this.querySelectorAll("option").findIndex(o => o.value === this.value); }
  get options() { return this.querySelectorAll("option"); }
  get form() { return this.closest("form"); }
  get labels() { return this.id ? this.ownerDocument.querySelectorAll(`label[for="${this.id}"]`) : []; }
  get selectionStart() { return this._isText() ? (this._sel ? this._sel[0] : this.value.length) : null; }
  get selectionEnd() { return this._isText() ? (this._sel ? this._sel[1] : this.value.length) : null; }
  setSelectionRange(a, b) { this._sel = [a, b]; }
  select() { this._sel = [0, this.value.length]; }
  _isText() { return this.localName === "textarea" || (this.localName === "input" && !/^(checkbox|radio|button|submit|range|file|color)$/.test(this.type)); }
  get tabIndex() { return +(this.getAttribute("tabindex") ?? (/^(a|button|input|select|textarea|summary)$/.test(this.localName) ? 0 : -1)); }
  set tabIndex(v) { this.setAttribute("tabindex", v); }
  /* --- 查詢 --- */
  matches(sel) { return matches(this, sel); }
  closest(sel) { const parsed = parseSelector(sel); return scoped(this, () => { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (parsed.some(p => matchComplex(n, p, p.length - 1))) return n; return null; }); }
  querySelectorAll(sel) {
    const out = [], parsed = parseSelector(sel);
    const walk = el => { for (const n of el._c) if (n.nodeType === 1) { if (parsed.some(p => matchComplex(n, p, p.length - 1))) out.push(n); walk(n); } };
    scoped(this, () => walk(this));
    return out;
  }
  querySelector(sel) {
    const parsed = parseSelector(sel);
    const walk = el => { for (const n of el._c) if (n.nodeType === 1) { if (parsed.some(p => matchComplex(n, p, p.length - 1))) return n; const hit = walk(n); if (hit) return hit; } return null; };
    return scoped(this, () => walk(this));
  }
  _byId(id) { for (const n of this._c) if (n.nodeType === 1) { if (n._attrs.get("id") === id) return n; const hit = n._byId(id); if (hit) return hit; } return null; }
  getElementsByTagName(tag) { return this.querySelectorAll(tag); }
  getElementsByClassName(c) { return this.querySelectorAll("." + c); }
  /* --- 事件 --- */
  addEventListener(type, fn, opts) { addListener(this._listeners, type, fn, opts); }
  removeEventListener(type, fn, opts) { removeListener(this._listeners, type, fn, opts); }
  dispatchEvent(ev) { return this.ownerDocument._dispatch(this, ev).ok; }
  click() { this.ownerDocument._click(this); }
  focus() { if (!this.disabled) this.ownerDocument._focus(this); }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument._focus(null); }
  /* --- 沒有版面，也不真的播放 --- */
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  getClientRects() { return []; }
  scrollIntoView() {} scrollTo() {} scrollBy() {}
  showModal() { this.setAttribute("open", ""); } show() { this.setAttribute("open", ""); }
  close() { this.removeAttribute("open"); this.ownerDocument._dispatch(this, { type: "close", bubbles: false }); }
  play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } load() {}
  requestFullscreen() { this.ownerDocument.fullscreenElement = this; return Promise.resolve(); }
  animate() { return { cancel() {}, finished: Promise.resolve(), onfinish: null }; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  getContext() { return canvasContext(); }
  toDataURL() { return "data:image/png;base64,"; }
  toBlob(cb) { cb(new Blob([])); }
}
for (const spec of REFLECT_STRING) {
  const [prop, attr = prop] = spec.split(":");
  Object.defineProperty(Element.prototype, prop, { configurable: true, get() { return this.getAttribute(attr) ?? ""; }, set(v) { this.setAttribute(attr, v); } });
}
for (const spec of REFLECT_BOOL) {
  const [prop, attr = prop] = spec.split(":");
  Object.defineProperty(Element.prototype, prop, { configurable: true, get() { return this.hasAttribute(attr); }, set(v) { this.toggleAttribute(attr, !!v); } });
}
for (const prop of ["offsetWidth", "offsetHeight", "offsetTop", "offsetLeft", "clientWidth", "clientHeight", "scrollWidth", "scrollHeight", "scrollTop", "scrollLeft"]) {
  Object.defineProperty(Element.prototype, prop, { configurable: true, get() { return this["_" + prop] || 0; }, set(v) { this["_" + prop] = v; } });
}

function makeStyle() {
  const s = {};
  Object.defineProperties(s, {
    setProperty: { value(k, v) { s[k] = String(v); } },
    removeProperty: { value(k) { delete s[k]; } },
    getPropertyValue: { value(k) { return s[k] ?? ""; } }
  });
  return s;
}
/* 畫布：什麼都能呼叫、什麼都不畫 */
function canvasContext() {
  const base = { measureText: t => ({ width: String(t).length * 10 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(0, w * h * 4)), width: w, height: h }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}) };
  return new Proxy(base, { get: (t, k) => k in t ? t[k] : (t[k] = () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}

/* ---------- HTML 解析 ---------- */
function parseInto(root, html) {
  const doc = root.ownerDocument;
  let cur = root, i = 0;
  const inSvg = el => { for (let n = el; n && n.nodeType === 1; n = n.parentNode) if (n.localName === "svg") return true; return false; };
  const text = s => { if (!s) return; const t = new Text(RAW.has(cur.localName) ? s : decode(s), s); t.parentNode = cur; cur._kids.push(t); };
  if (RAW.has(root.localName)) { if (html) { const t = new Text(root.localName === "textarea" ? decode(html) : html, html); t.parentNode = root; root._kids.push(t); } return; }
  const tagRe = /<(\/?)([a-zA-Z][^\s\/>]*)|<!--[\s\S]*?-->|<![^>]*>/g;
  const attrRe = /\s*([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y;
  for (;;) {
    tagRe.lastIndex = i;
    const m = tagRe.exec(html);
    if (!m) { text(html.slice(i)); break; }
    text(html.slice(i, m.index));
    i = tagRe.lastIndex;
    if (!m[2]) continue; // 註解、doctype
    const name = m[2].toLowerCase();
    if (m[1]) { // 結束標籤：往上找到同名的才關，找不到就當沒看到
      const gt = html.indexOf(">", i); i = gt < 0 ? html.length : gt + 1;
      for (let n = cur; n !== root.parentNode && n; n = n.parentNode) {
        if (n === root) break;
        if (n.localName === name) { cur = n.parentNode; break; }
      }
      continue;
    }
    const el = new Element(doc, name);
    el._kids = [];
    const svg = name === "svg" || inSvg(cur); // SVG 裡的屬性名稱分大小寫（viewBox），也可以用 /> 自己結束
    for (;;) {
      attrRe.lastIndex = i;
      const a = attrRe.exec(html);
      if (!a) break;
      i = attrRe.lastIndex;
      const key = svg ? a[1] : a[1].toLowerCase();
      if (!el._attrs.has(key)) el._attrs.set(key, decode(a[2] ?? a[3] ?? a[4] ?? ""));
    }
    const gt = html.indexOf(">", i);
    const selfClosed = gt > 0 && /\/\s*$/.test(html.slice(i, gt));
    i = gt < 0 ? html.length : gt + 1;
    el._src = html.slice(m.index, i);
    el._selfClosed = selfClosed;
    if (SELF_CLOSE_SIBLING.has(name) && cur !== root && cur.localName === name) cur = cur.parentNode;
    el.parentNode = cur; cur._kids.push(el);
    if (VOID.has(name) || (selfClosed && svg)) continue;
    if (RAW.has(name)) {
      const close = html.toLowerCase().indexOf("</" + name, i), end = close < 0 ? html.length : close;
      const body = html.slice(i, end);
      if (body) { const t = new Text(name === "textarea" ? decode(body) : body, body); t.parentNode = el; el._kids.push(t); }
      const gt2 = html.indexOf(">", end); i = close < 0 || gt2 < 0 ? html.length : gt2 + 1;
      continue;
    }
    cur = el;
  }
}

/* ---------- 事件 ---------- */
function addListener(list, type, fn, opts) {
  if (typeof fn !== "function" && !(fn && typeof fn.handleEvent === "function")) return;
  const capture = opts === true || !!(opts && opts.capture), once = !!(opts && opts.once);
  if (!list.some(l => l.type === type && l.fn === fn && l.capture === capture)) list.push({ type, fn, capture, once });
}
function removeListener(list, type, fn, opts) {
  const capture = opts === true || !!(opts && opts.capture);
  const at = list.findIndex(l => l.type === type && l.fn === fn && l.capture === capture);
  if (at >= 0) list.splice(at, 1);
}
const NO_BUBBLE = new Set(["focus", "blur", "toggle", "close", "load", "error", "scroll", "mouseenter", "mouseleave"]);
function makeEvent(type, init = {}) {
  const ev = Object.assign({
    type, bubbles: !NO_BUBBLE.has(type), cancelable: true, defaultPrevented: false, isTrusted: true, timeStamp: 0,
    key: undefined, repeat: false, isComposing: false, target: null, currentTarget: null, _stop: false, _stopNow: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this._stop = true; },
    stopImmediatePropagation() { this._stop = this._stopNow = true; }
  }, init);
  return ev;
}

/* ---------- 文件 ---------- */
class Document {
  constructor(win) {
    this.nodeType = 9; this.defaultView = win; this._listeners = []; this._active = null; this._hidden = false; this._focused = true;
    this.documentElement = new Element(this, "html");
    this.head = new Element(this, "head"); this.body = new Element(this, "body");
    this.documentElement.appendChild(this.head); this.documentElement.appendChild(this.body);
    this.currentScript = null; this.title = ""; this.cookie = ""; this.readyState = "complete"; this.fullscreenElement = null;
    this.written = []; this.onInsert = null; this.pending = [];
    const fontListeners = [];
    this.fonts = { ready: Promise.resolve(), status: "loaded", load: () => Promise.resolve([]), check: () => true, addEventListener: (t, f) => fontListeners.push([t, f]), removeEventListener() {}, _listeners: fontListeners };
  }
  get hidden() { return this._hidden; }
  get visibilityState() { return this._hidden ? "hidden" : "visible"; }
  hasFocus() { return this._focused && !this._hidden; }
  get activeElement() { return this._active && this._active.isConnected ? this._active : this.body; }
  createElement(tag) { return new Element(this, tag); }
  createElementNS(ns, tag) { return new Element(this, tag); }
  createTextNode(s) { return new Text(String(s)); }
  createDocumentFragment() { return new Element(this, "#fragment"); }
  createRange() { return { selectNodeContents(el) { this.el = el; }, setStart() {}, setEnd() {}, collapse() {} }; }
  getElementById(id) { return id === "" ? null : this.documentElement._byId(String(id)); }
  querySelector(sel) { return matches(this.documentElement, sel) ? this.documentElement : this.documentElement.querySelector(sel); }
  querySelectorAll(sel) { const all = this.documentElement.querySelectorAll(sel); if (matches(this.documentElement, sel)) all.unshift(this.documentElement); return all; }
  getElementsByTagName(tag) { return this.querySelectorAll(tag); }
  addEventListener(type, fn, opts) { addListener(this._listeners, type, fn, opts); }
  removeEventListener(type, fn, opts) { removeListener(this._listeners, type, fn, opts); }
  dispatchEvent(ev) { return this._dispatch(this, ev).ok; }
  write(html) { this.written.push(String(html)); }
  close() {} open() {}
  exitFullscreen() { this.fullscreenElement = null; return Promise.resolve(); }
  execCommand() { return false; }
  contains(n) { return n === this || this.documentElement.contains(n); }
  _inserted(el) { if (this.onInsert) { this.onInsert(el); el.querySelectorAll("script").forEach(s => this.onInsert(s)); } }
  /* 事件：先跑 capture（window → 目標），再由目標往上冒泡。回傳 { ok, event, results }；
     results 是各個處理函式的回傳值（async 的是 Promise），env.click() 用它等處理完。 */
  _dispatch(target, init) {
    const ev = makeEvent(init.type, init);
    ev.target = target; ev.srcElement = target;
    const win = this.defaultView, path = [];
    if (target === win) path.push(win);
    else if (target === this) path.push(this, win);
    else {
      for (let n = target; n && n.nodeType === 1; n = n.parentNode) path.push(n);
      if (path.at(-1) === this.documentElement) path.push(this, win); // 不在文件裡的元素，事件不會傳到 document
    }
    const results = [];
    const call = (node, capture) => {
      const list = node === win ? node.__listeners : node._listeners;
      for (const l of (list || []).slice()) {
        if (l.type !== ev.type || l.capture !== capture) continue;
        if (l.once) list.splice(list.indexOf(l), 1);
        ev.currentTarget = node;
        results.push(typeof l.fn === "function" ? l.fn.call(node, ev) : l.fn.handleEvent(ev));
        if (ev._stopNow) return;
      }
      const h = !capture && node !== win && node["on" + ev.type];
      if (typeof h === "function") { ev.currentTarget = node; results.push(h.call(node, ev)); }
    };
    for (let k = path.length - 1; k >= 0 && !ev._stop; k--) call(path[k], true);
    for (let k = 0; k < path.length && !ev._stop; k++) { call(path[k], false); if (!ev.bubbles) break; }
    ev.currentTarget = null;
    return { ok: !ev.defaultPrevented, event: ev, results };
  }
  /* 點一下：勾選框、單選鈕先切換，再送 click，接著 input、change；<summary> 會開關 <details> */
  _click(el, init) {
    if (el.disabled) return { ok: true, event: null, results: [] }; // 真的瀏覽器裡，disabled 的按鈕點了不會有事件
    const box = el.localName === "input" && /^(checkbox|radio)$/.test(el.type) ? el : null;
    const before = box && box.checked;
    if (box && box.type === "checkbox") box.checked = !before;
    if (box && box.type === "radio" && !before) {
      const scope = box.closest("form") || this;
      if (box.name) scope.querySelectorAll(`input[type="radio"][name="${box.name}"]`).forEach(r => { r.checked = false; });
      box.checked = true;
    }
    const out = this._dispatch(el, Object.assign({ type: "click", button: 0, detail: 1 }, init));
    if (box && !out.ok) box.checked = before;
    else if (box && box.checked !== before) for (const type of ["input", "change"]) out.results.push(...this._dispatch(box, { type }).results);
    const summary = el.closest("summary");
    if (out.ok && summary && summary.parentNode && summary.parentNode.localName === "details") {
      summary.parentNode.open = !summary.parentNode.open;
      out.results.push(...this._dispatch(summary.parentNode, { type: "toggle" }).results);
    }
    return out;
  }
  _focus(el) {
    const old = this._active && this._active.isConnected ? this._active : null;
    if (old === el) return;
    this._active = el;
    if (old) { this._dispatch(old, { type: "blur" }); this._dispatch(old, { type: "focusout" }); }
    if (el) { this._dispatch(el, { type: "focus" }); this._dispatch(el, { type: "focusin" }); }
  }
}

/* 畫面上看得到的文字：跳過 <style>、<script>、hidden 的元素和收起來的 <details>；輸入框算它的值、下拉選單算選到的那一項；空白收成一格 */
function visibleText(node) {
  const out = [];
  const walk = n => {
    if (n.nodeType === 3) { out.push(n.data); return; }
    if (n.localName === "style" || n.localName === "script" || n.localName === "template" || n.localName === "noscript" || n.hasAttribute("hidden")) return;
    const block = /^(div|p|h[1-6]|li|tr|section|header|footer|button|br|details|summary|label|table|ul|ol|td|th|option)$/.test(n.localName);
    if (block) out.push(" ");
    if (n.localName === "textarea") out.push(n.value);
    else if (n.localName === "input") { if (n._isText() && n.type !== "hidden") out.push(" " + n.value + " "); }
    else if (n.localName === "select") { const o = n.querySelectorAll("option").find(x => x.value === n.value); out.push(" " + (o ? o.textContent : "") + " "); } // 只看得到選到的那一項
    else if (n.localName === "details" && !n.hasAttribute("open")) n._c.filter(c => c.localName === "summary").forEach(walk); // 收起來的 <details> 只看得到標題
    else n._c.forEach(walk);
    if (block) out.push(" ");
  };
  walk(node);
  return out.join("").replace(/\s+/g, " ").trim();
}

module.exports = { Document, Element, Text, makeEvent, addListener, removeListener, visibleText, matches };
