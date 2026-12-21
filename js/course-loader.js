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
  return { ready, ensure };
})();
