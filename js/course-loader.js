/* 只從本站產生的清單取檔名。教材與工具平行下載，依清單順序執行。 */
const CourseLoader = (() => {
  const base = new URL(document.currentScript.src);
  const requests = new Map(), complete = new Set();
  function load(file) {
    if (requests.has(file)) return requests.get(file);
    const url = new URL(file, base);
    url.search = base.search;
    const request = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url.href;
      script.async = false;
      const uncontrolled = navigator.serviceWorker && !navigator.serviceWorker.controller;
      script.onload = () => {
        // 首次開站時請求可能早於 service worker 接管，補進原有離線快取。
        if (uncontrolled && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: "pdc-precache", urls: [url.href] });
        }
        resolve();
      };
      script.onerror = () => {
        requests.delete(file);
        script.remove();
        reject(new Error("教材下載失敗 " + file));
      };
      document.head.appendChild(script);
    });
    requests.set(file, request);
    return request;
  }
  function bundleKey(n) {
    return typeof LESSON_BUNDLE !== "undefined" && Object.prototype.hasOwnProperty.call(LESSON_BUNDLE, n) && LESSON_BUNDLE[n];
  }
  function ready(n) {
    const key = bundleKey(n);
    return !!(key && LESSONS[n] && (!COURSE_BUNDLES[key].scripts.length || complete.has(key)));
  }
  async function ensure(n) {
    const key = bundleKey(n);
    if (!key) return false;
    const bundle = COURSE_BUNDLES[key];
    let timer;
    try {
      // 逾時先讓輪詢繼續檢查登入狀態。尚在下載的檔案沿用同一請求，避免重複宣告。
      await Promise.race([
        Promise.all(bundle.scripts.map(load)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("教材載入逾時")), 12000); })
      ]);
      if (!Object.keys(LESSON_BUNDLE).every(id => LESSON_BUNDLE[id] !== key || LESSONS[id]?.pages?.length) ||
          !bundle.types.every(t => TOOLS[t])) throw new Error("教材或工具未完成登記");
      complete.add(key);
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    } finally { clearTimeout(timer); }
  }
  /* 手寫畫板（學生頁）：不放在一開頁就載的清單裡，登入上課後才在背景載入；
     還沒載好之前學生頁照常輪詢、留在原本那一頁，載好才換成畫板。老師頁一開始就載了工具，不走這裡。 */
  /* tool 那一支用到前兩支（SK、SKAPI）：前兩支都到了才載它。不然其中一支沒載到，工具照樣登記上去，
     之後學生被登出要清畫板時就會找不到 SK 而整個停住。 */
  const SKETCH = { styles: ["../css/sketch.css"], scripts: ["sketch.js", "sketch-api.js"], tool: "tools/sketch.js" };
  function loadStyle(file) {
    if (requests.has(file)) return requests.get(file);
    const url = new URL(file, base);
    url.search = base.search;
    const request = new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = url.href;
      const uncontrolled = navigator.serviceWorker && !navigator.serviceWorker.controller;
      link.onload = () => {
        if (uncontrolled && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: "pdc-precache", urls: [url.href] });
        }
        resolve();
      };
      link.onerror = () => {
        requests.delete(file);
        link.remove();
        reject(new Error("樣式下載失敗 " + file));
      };
      // 排在學生頁風格（student-notebook.css）之前，和原本寫在網頁裡的順序一樣，誰蓋過誰不變
      const after = [...document.querySelectorAll("link")].find(l => /student-notebook\.css/.test(l.href || ""));
      if (after) after.parentNode.insertBefore(link, after); else document.head.appendChild(link);
    });
    requests.set(file, request);
    return request;
  }
  // "none"：沒有載過（老師頁一開始就有工具，也算好了）；"loading"：載過但還沒全部到齊；"done"：程式和樣式都好了
  let sketchState = "none";
  function sketchReady() { return sketchState === "done" || (sketchState === "none" && typeof TOOLS !== "undefined" && !!TOOLS.sketch); }
  async function ensureSketch() {
    if (sketchReady()) return true;
    sketchState = "loading";
    let timer;
    try {
      await Promise.race([
        Promise.all([...SKETCH.styles.map(loadStyle), ...SKETCH.scripts.map(load)]).then(() => load(SKETCH.tool)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("畫板載入逾時")), 12000); })
      ]);
      if (typeof TOOLS === "undefined" || !TOOLS.sketch) throw new Error("畫板未完成登記");
      sketchState = "done";
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    } finally { clearTimeout(timer); }
  }
  return { ready, ensure, sketchReady, ensureSketch };
})();
