/* 瀏覽器檢查工具（tools/*-browser.cjs、tools/ui-check-run.cjs）共用：找到 Playwright，開本機的 Chrome。
   先在專案根目錄 npm ci 就有 playwright-core；沒裝的話也可以用 NODE_PATH 指到別的專案的 node_modules。
   playwright-core 不會自己下載瀏覽器，用的是電腦上（或 GitHub 機器上）裝好的 Chrome。
   套件要用到才載：GitHub 上「檢查版本號」那個工作沒有裝套件，光是讀到這支檔案不能失敗。 */
function load() {
  for (const name of ["playwright-core", "playwright"]) {
    try { return require(name); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
  }
  throw new Error("找不到 playwright-core：先在專案根目錄跑 npm ci（或用 NODE_PATH 指到有裝 Playwright 的 node_modules）");
}
module.exports = {
  get chromium() { return load().chromium; },
  launch: options => load().chromium.launch({ channel: "chrome", ...options })
};
