/* 只有經伺服器驗證、前端也接受的單純換頁可以直接套用。其餘仍走完整查詢。 */
function createPageHints(endpoint, refresh, currentRev, applyPage) {
  let connection = null, retryAt = 0, failures = 0, pending = null;
  function stop() {
    connection?.abort();
    connection = null;
    clearTimeout(pending);
    pending = null;
  }
  async function open(code, device, binding) {
    if (!endpoint || connection || Date.now() < retryAt) return;
    const ctrl = new AbortController();
    connection = ctrl;
    let timeout, highest = -1;
    function watchdog() {
      clearTimeout(timeout);
      timeout = setTimeout(() => ctrl.abort(), 35000);
    }
    try {
      watchdog();
      const res = await fetch(endpoint, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code,device,binding}), signal:ctrl.signal,
        credentials:"omit", redirect:"error", cache:"no-store", referrerPolicy:"no-referrer"
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (connection === ctrl) {
        const {done,value} = await reader.read();
        if (done || connection !== ctrl) break;
        failures = 0;
        watchdog();
        buffer += value;
        if (buffer.length > 4096) break;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          if (connection !== ctrl) break;
          const frame = JSON.parse(line);
          const {rev} = frame;
          if (!Number.isSafeInteger(rev) || rev <= highest || rev <= currentRev()) continue;
          highest = rev;
          if (binding && frame.page && applyPage?.(frame, binding)) continue;
          if (pending === null) pending = setTimeout(() => {
            pending = null;
            if (connection === ctrl && highest > currentRev()) refresh();
          }, Math.floor(Math.random() * 21));
        }
      }
    } catch { /* 例行輪詢獨立運行，下次成功時可重新建立連線。 */ }
    finally {
      clearTimeout(timeout);
      if (connection === ctrl) {
        stop();
        retryAt = Date.now() + Math.min(120000, 15000 * 2 ** failures++) + Math.random() * 5000;
      }
    }
  }
  return {open, stop};
}
