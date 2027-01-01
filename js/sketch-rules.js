/* 課堂手寫畫板｜匿名、公布、未交名單的規則，以及三種圖的尺寸。
   控制台、投影（js/sketch-wall.js）和獨立預覽（js/sketch-demo.js）共用這一份。
   瀏覽器用全域 SKRULES；Node（測試）用 require。純邏輯不碰畫面。 */
(function (root) {
  "use strict";

  /* 三種尺寸的長邊：作品牆載縮圖、點開載預覽、放大或投影單張才載清晰版 */
  const SIZES = { thumb: 320, mid: 800, full: 2048 };
  const CLOSED_MSG = "老師已經結束收件，這一張沒有交出去。你畫的還留在這台平板上，請舉手告訴老師。";

  /* 尺寸計算以 js/sketch.js 的 SK.fit 為準；那個檔還沒載入（例如測試）才用這裡的備援 */
  function fitLocal(w, h, max) {
    w = +w || 0; h = +h || 0;
    const long = Math.max(w, h);
    if (!long) return { w: 0, h: 0 };
    const s = Math.min(1, max / long);
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
  }
  function fit(w, h, max) {
    if (typeof SK !== "undefined" && SK && typeof SK.fit === "function") return SK.fit(w, h, max);
    return fitLocal(w, h, max);
  }

  /* ───── 匿名、公布、未交名單的規則（純函式，測試直接測這裡） ───── */
  const rules = {
    /* 0→A、1→B…25→Z、26→AA */
    letter(i) {
      i = Math.max(0, Math.floor(+i || 0));
      let s = "";
      do { s = String.fromCharCode(65 + (i % 26)) + s; i = Math.floor(i / 26) - 1; } while (i >= 0);
      return s;
    },
    seatInfo(state, seat) { return ((state && state.seats) || []).find(s => s.seat === +seat) || null; },
    /* 畫面上怎麼稱呼一件作品。匿名時只回「作品 A」這類字，不含姓名、座號。
       index＝這件作品在這次展示裡排第幾（從 0 起算）；沒給就只回「作品」。 */
    label(work, seatInfo, anon, index) {
      if (anon) return index === undefined || index === null || index < 0 ? "作品" : "作品 " + rules.letter(index);
      const seat = work ? work.seat : seatInfo ? seatInfo.seat : "";
      if (work && work.kind === "g") return "第 " + seat + " 組";   // 小組交的作品（課堂上才有）
      const name = seatInfo && seatInfo.name ? " " + seatInfo.name : "";
      return seat + " 號" + name;
    },
    uniq(ids) { return Array.from(new Set((Array.isArray(ids) ? ids : ids == null ? [] : [ids]).map(String))); },
    /* 不能公布的原因（白話）；可以公布就回空字串。有給 state 時也檢查作品在不在。 */
    publishProblem(ids, state) {
      const list = rules.uniq(ids);
      if (list.length < 1) return "先選好要公布的作品（1～4 張）。";
      if (list.length > 4) return "一次最多公布 4 張，請少選幾張。";
      if (state) {
        const known = new Set((state.works || []).concat(state.publishedWorks || []).map(w => w.id));
        if (list.some(id => !known.has(id))) return "有一張作品找不到了（學生可能剛重交），請重新選一次。";
      }
      return "";
    },
    canPublish(ids, state) { return !rules.publishProblem(ids, state); },
    /* 作品牆上的代號：照第一次交件的先後編（先到先編），重交、別人補交都不會讓代號跳動 */
    wallLabel(work, seatInfo, anon) { return rules.label(work, seatInfo, anon, work ? work.rank : undefined); },
    /* 投影正在放大哪一張：只有作品牆公布中才有；放大的是那個座號的最新版 */
    screenZoom(state) {
      if (!state || !state.wall || !state.zoom) return null;
      return (state.works || []).find(w => w.id === state.zoom) || null;
    },
    canCompare(ids) { const n = rules.uniq(ids).length; return n >= 2 && n <= 4; },
    /* 還沒交的人：缺席的不算 */
    missing(state) {
      const done = new Set((state.works || []).map(w => w.seat));
      return (state.seats || []).filter(s => !s.absent && !done.has(s.seat));
    },
    absent(state) { return (state.seats || []).filter(s => s.absent); },
    /* 應交人數：沒缺席的人；被標缺席但其實交了的也算進來，分母才不會比分子小 */
    expected(state) {
      const done = new Set((state.works || []).map(w => w.seat));
      return (state.seats || []).filter(s => !s.absent || done.has(s.seat)).length;
    },
    /* 投影能看到的作品；沒公布就是空的。
       「挑幾張」：只有老師公布的那幾張，而且固定是老師看過的那一版。
       「全班作品牆」：每個座號的最新版，照第一次交件的先後排（重交不會換位置），之後才交的自動補在後面。 */
    screenWorks(state) {
      if (state && state.wall) return (state.works || []).slice().sort((a, b) => a.rank - b.rank);
      const ids = (state && state.published) || [];
      if (!ids.length) return [];
      const pool = (state.publishedWorks || []).concat(state.works || []);
      return ids.map(id => pool.find(w => w.id === id)).filter(Boolean);
    }
  };

  const SKRULES = { SIZES, CLOSED_MSG, rules, fit };
  root.SKRULES = SKRULES;
  if (typeof module !== "undefined" && module.exports) module.exports = SKRULES;
})(typeof window !== "undefined" ? window : globalThis);
