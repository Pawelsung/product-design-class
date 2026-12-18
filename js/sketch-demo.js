/* 課堂手寫畫板｜預覽用的假資料與模擬儲存。
   M1 只做獨立預覽：不連後端，所有作品只存在這個分頁的記憶體裡，重新整理就清空。
   瀏覽器用全域 SKDEMO；Node（測試）用 require。純邏輯不碰畫面。 */
(function (root) {
  "use strict";

  /* 三種尺寸的長邊：作品牆載縮圖、點開載預覽、放大或投影單張才載清晰版 */
  const SIZES = { thumb: 320, mid: 800, full: 2048 };
  const ORDER = ["thumb", "mid", "full"];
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

  /* ───── 30 個虛構座號（名字是「小＋一個字」的綽號，不是真的學生） ───── */
  const NAME_CHARS = "安宇晴翔恩妤樂禾辰芸睿彤凱蓁哲甯澄語軒寧朗葳齊昕岳棠謙霏碩玥";
  const ABSENT = [13, 22];   // 預覽頁的學生畫面用 7、8 號示範，所以缺席的不挑這兩個
  function demoSeats() {
    return Array.from({ length: 30 }, (_, i) => ({ seat: i + 1, name: "小" + NAME_CHARS[i], absent: ABSENT.includes(i + 1) }));
  }
  /* 依座號輪流畫風扇、檯燈、水壺（見 drawArt），旁邊那句話也跟著換；空字串＝只交圖沒寫字 */
  const TEXTS = [
    ["扇葉加大，風比較集中", "網罩的洞改小，手指伸不進去", "", "底座加重才不會倒", "想讓它可以折起來放書包"],
    ["燈頭可以轉，寫字不會有影子", "", "底座加一個放筆的凹槽", "開關移到前面，比較好按", "燈罩加長，光不會刺眼"],
    ["加把手，拿的時候不會燙到", "瓶身畫刻度，知道喝了多少", "蓋子用繩子連著才不會掉", "", "瓶口加大，比較好洗"]
  ];

  /* ───── 假作品：用程式畫，每個座號長得不一樣 ───── */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const INKS = ["#123d30", "#c24f3a", "#3c6a90", "#2e7d57", "#8a5f0b", "#1e2b25"];
  const PHOTO = [["#dfe9f2", "#3c6a90"], ["#fbf1d6", "#e3b544"], ["#dcefe4", "#2e7d57"], ["#f7e1db", "#c24f3a"]];

  function drawArt(ctx, W, H, seat, ver, name, fontFamily) {
    const r = rng(seat * 7919 + ver * 104729), u = Math.min(W, H) / 100;
    const between = (a, b) => a + (b - a) * r(), pick = list => list[Math.floor(r() * list.length)];
    const ink = pick(INKS), ink2 = pick(INKS.filter(c => c !== ink));
    ctx.fillStyle = "#fffdf6"; ctx.fillRect(0, 0, W, H);
    ctx.lineCap = "round"; ctx.lineJoin = "round";

    /* 手寫感：經過一串有點抖的點 */
    function stroke(points, color, width, alpha) {
      ctx.save(); ctx.globalAlpha = alpha || 1; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
      points.forEach(([x, y], i) => {
        const jx = x + between(-0.5, 0.5) * u, jy = y + between(-0.5, 0.5) * u;
        if (!i) ctx.moveTo(jx, jy);
        else { const [px, py] = points[i - 1]; ctx.quadraticCurveTo((px + x) / 2 + between(-1, 1) * u, (py + y) / 2 + between(-1, 1) * u, jx, jy); }
      });
      ctx.stroke(); ctx.restore();
    }
    const ring = (cx, cy, rad, n) => Array.from({ length: n + 2 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * rad * between(.95, 1.05), cy + Math.sin(a) * rad * between(.95, 1.05)]; });

    /* 偶爾有一張「照片」：有白邊、稍微歪的色塊 */
    if (r() < 0.45) {
      const [soft, deep] = pick(PHOTO), pw = between(30, 44) * u, ph = pw * between(.68, .8);
      ctx.save(); ctx.translate(between(.24, .76) * W, between(.3, .7) * H); ctx.rotate(between(-.14, .14));
      ctx.fillStyle = "#ffffff"; ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = 2 * u; ctx.fillRect(-pw / 2 - u, -ph / 2 - u, pw + 2 * u, ph + 2 * u);
      ctx.shadowColor = "transparent";
      const g = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2); g.addColorStop(0, soft); g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g; ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      ctx.fillStyle = deep; ctx.globalAlpha = .55; ctx.beginPath(); ctx.arc(between(-.2, .2) * pw, between(-.1, .15) * ph, ph * between(.2, .3), 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-pw * .3, ph * .28, pw * .6, ph * .08);
      ctx.restore();
    }

    /* 主角跟著座號換：風扇、檯燈、水壺三種，位置、大小、顏色、細節也都不一樣 */
    const cx = between(.3, .7) * W, cy = between(.38, .56) * H, R = between(17, 25) * u, kind = seat % 3;
    if (kind === 0) {
      const blades = 3 + Math.floor(r() * 4), turn = r() * Math.PI;
      stroke(ring(cx, cy, R * 1.25, 18), ink, .9 * u);
      for (let b = 0; b < blades; b++) {
        const a = turn + (b / blades) * Math.PI * 2, tipX = cx + Math.cos(a) * R, tipY = cy + Math.sin(a) * R, side = a + Math.PI / 2, wide = R * between(.22, .36);
        stroke([[cx, cy], [cx + Math.cos(a) * R * .5 + Math.cos(side) * wide, cy + Math.sin(a) * R * .5 + Math.sin(side) * wide], [tipX, tipY],
          [cx + Math.cos(a) * R * .5 - Math.cos(side) * wide, cy + Math.sin(a) * R * .5 - Math.sin(side) * wide], [cx, cy]], ink2, .8 * u);
      }
      stroke(ring(cx, cy, R * .12, 8), ink, 1.1 * u);
      stroke([[cx, cy + R * 1.25], [cx + between(-2, 2) * u, cy + R * 1.9]], ink, 1.1 * u);
      stroke([[cx - R * .7, cy + R * 1.95], [cx + R * .7, cy + R * 1.95]], ink, 1.3 * u);
    } else if (kind === 1) {
      const lean = between(.5, 1.1) * (r() < .5 ? -1 : 1), hx0 = cx + lean * R, hy0 = cy - R * 1.1;
      stroke([[cx - R * .8, cy + R * 1.4], [cx + R * .8, cy + R * 1.4]], ink, 1.4 * u);
      stroke([[cx, cy + R * 1.4], [cx - lean * R * .4, cy + R * .2], [hx0, hy0]], ink, 1.1 * u);
      stroke([[hx0 - R * .25, hy0 - R * .1], [hx0 - R * .75, hy0 + R * .7], [hx0 + R * .75, hy0 + R * .7], [hx0 + R * .25, hy0 - R * .1], [hx0 - R * .25, hy0 - R * .1]], ink2, 1 * u);
      for (let k = -1; k <= 1; k++) stroke([[hx0 + k * R * .4, hy0 + R * .9], [hx0 + k * R * .75, hy0 + R * (1.35 + between(0, .3))]], "#e3b544", .8 * u);
    } else {
      const bw = R * between(.6, .85), top = cy - R * 1.1, bot = cy + R * 1.4;
      stroke([[cx - bw, top], [cx - bw, bot], [cx + bw, bot], [cx + bw, top], [cx - bw, top]], ink, 1 * u);
      stroke([[cx - bw * .5, top], [cx - bw * .5, top - R * .3], [cx + bw * .5, top - R * .3], [cx + bw * .5, top]], ink2, 1 * u);
      stroke([[cx + bw, top + R * .4], [cx + bw + R * between(.5, .8), cy], [cx + bw, bot - R * .5]], ink2, 1 * u);
      const level = between(top + R * .4, cy + R * .3), wave = [];
      for (let k = 0; k <= 6; k++) wave.push([cx - bw + (2 * bw * k) / 6, level + (k % 2 ? -1 : 1) * .8 * u]);
      stroke(wave, "#3c6a90", .8 * u);
    }

    /* 螢光筆重點、箭頭、幾行像筆記的波浪線 */
    const hx = between(.12, .6) * W, hy = between(.1, .22) * H;
    stroke([[hx, hy], [hx + between(18, 30) * u, hy + between(-1, 1) * u]], "#e3b544", 3.4 * u, .45);
    const nx = cx + (cx < W / 2 ? 1 : -1) * R * 1.9, ny = cy - R * between(.2, .9);
    stroke([[nx, ny], [cx + (cx < W / 2 ? 1 : -1) * R * 1.3, cy - R * .2]], ink, .7 * u);
    for (let row = 0; row < 2 + Math.floor(r() * 2); row++) {
      const lx = Math.min(Math.max(nx - 6 * u, 4 * u), W - 30 * u), ly = ny - 6 * u + row * 4.2 * u, len = between(14, 24) * u, pts = [];
      for (let k = 0; k <= 8; k++) pts.push([lx + (len * k) / 8, ly + (k % 2 ? -1 : 1) * between(.3, 1.1) * u]);
      stroke(pts, ink, .55 * u);
    }
    /* 重交的版本多一個紅圈，一眼看得出改過 */
    if (ver > 1) stroke(ring(cx + between(-1, 1) * R, cy + between(-1, 1) * R, R * .45, 12), "#c24f3a", 1.1 * u);
    /* 三張裡大約一張會把名字寫在角落——用來示範「匿名展示時，圖裡手寫的姓名還是看得到」 */
    if (name && seat % 3 === 1) {
      ctx.save(); ctx.fillStyle = ink; ctx.font = "700 " + Math.round(5.2 * u) + "px " + (fontFamily || "sans-serif");
      ctx.textBaseline = "bottom"; ctx.translate(W - 30 * u, H - 5 * u); ctx.rotate(-.05); ctx.fillText(seat + " 號 " + name, 0, 0); ctx.restore();
    }
  }

  function encode(canvas, q) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(b => {
        if (b && b.type === "image/webp") return resolve(b);
        /* 這個瀏覽器不能輸出 WebP，改用 JPEG */
        canvas.toBlob(j => (j ? resolve(j) : reject(new Error("這台裝置沒辦法產生圖片。"))), "image/jpeg", q);
      }, "image/webp", q);
    });
  }
  function scaled(src, size) {
    const f = fit(src.width, src.height, size);
    if (f.w === src.width && f.h === src.height) return src;
    const c = document.createElement("canvas"); c.width = f.w; c.height = f.h;
    const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, f.w, f.h);
    return c;
  }
  /* 回傳 submit 需要的那包資料。Node 下沒有 canvas，只給有大小的假圖，讓邏輯測得到。 */
  function demoArt(seat, ver, info) {
    const list = TEXTS[seat % 3], text = list[(Math.floor(seat / 3) + ver) % list.length];
    const tall = seat % 5 === 0, size = fit(tall ? 1536 : 2048, tall ? 2048 : 1536, SIZES.full);
    if (typeof document === "undefined" || !document.createElement) {
      return Promise.resolve({ text, w: size.w, h: size.h, images: { thumb: { size: 9000 + seat * 10 }, mid: { size: 42000 + seat * 100 }, full: { size: 210000 + seat * 1000 } } });
    }
    const full = document.createElement("canvas"); full.width = size.w; full.height = size.h;
    let family = "sans-serif";
    try { family = getComputedStyle(document.body).fontFamily || family; } catch (e) {}
    drawArt(full.getContext("2d"), size.w, size.h, seat, ver, info && info.name, family);
    const mid = scaled(full, SIZES.mid), thumb = scaled(mid, SIZES.thumb);
    return Promise.all([encode(thumb, .72), encode(mid, .8), encode(full, .84)])
      .then(([t, m, f]) => ({ text, w: size.w, h: size.h, images: { thumb: t, mid: m, full: f } }));
  }

  /* ───── 模擬儲存 ───── */
  function createStore(opt) {
    opt = opt || {};
    const makeUrl = opt.makeUrl || (blob => URL.createObjectURL(blob));
    const dropUrl = opt.revokeUrl || (u => { try { URL.revokeObjectURL(u); } catch (e) {} });
    const now = opt.now || (() => Date.now());
    const random = opt.random || Math.random;
    const makeArt = opt.makeArt || demoArt;
    const activity = Object.assign({ id: "demo-sketch-1", title: "畫出你的改良設計", prompt: "把想改良的地方畫出來，旁邊寫一句為什麼。可以加照片再標註。" }, opt.activity);
    const seats = (opt.seats || demoSeats()).map(s => ({ seat: +s.seat, name: String(s.name || ""), absent: !!s.absent }));

    const subs = new Set();
    let open = true, anon = false, published = [], late = [];
    let mode = "pick";          // 投放方式："pick"＝挑幾張、"wall"＝全班作品牆
    let wall = false;           // 全班作品牆是不是正在投影上
    let zoomSeat = 0;           // 作品牆上正在放大哪個座號（0＝沒有）；記座號，所以重交後放大的是新版
    let ranks = new Map();      // 座號 → 第幾個交的（從 0 起算），匿名代號用
    let versions = new Map();   // 座號 → 這個人歷次交的版本
    let blobs = new Map();      // 作品編號 → 三種尺寸的圖
    let urls = new Map();       // 作品編號|尺寸 → 已經給過的網址（第二次直接用，不重抓）
    let net = zeroNet(), seq = 0, sim = null, queued = false;

    function zeroNet() { return { thumb: { n: 0, bytes: 0 }, mid: { n: 0, bytes: 0 }, full: { n: 0, bytes: 0 } }; }
    const copy = w => Object.assign({}, w, { bytes: Object.assign({}, w.bytes) });
    function find(id) { for (const list of versions.values()) for (const w of list) if (w.id === id) return w; return null; }
    function latest() { return Array.from(versions.values()).map(l => l[l.length - 1]).sort((a, b) => a.order - b.order); }

    function notify() {
      queued = false;
      for (const fn of Array.from(subs)) { try { fn(); } catch (e) { if (typeof console !== "undefined") console.error(e); } }
    }
    /* 載圖計數會在畫面重畫途中發生，所以晚一拍、合併成一次通知 */
    function notifyLater() { if (queued) return; queued = true; Promise.resolve().then(() => { if (queued) notify(); }); }

    function state() {
      return {
        activity: Object.assign({}, activity), open, anon,
        published: published.slice(),
        publishedWorks: published.map(find).filter(Boolean).map(copy),
        seats: seats.map(s => Object.assign({}, s)),
        works: latest().map(copy),
        mode, wall,
        zoom: wall && zoomSeat && versions.has(zoomSeat) ? versions.get(zoomSeat).slice(-1)[0].id : null,
        net: { thumb: Object.assign({}, net.thumb), mid: Object.assign({}, net.mid), full: Object.assign({}, net.full) },
        late: late.slice(),          // 截止後還想交的座號
        simulating: !!sim
      };
    }
    function subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; }
    function history(seat) { return (versions.get(+seat) || []).map(copy); }

    /* 圖可能是別的 iframe 產生的；在這裡重包一次，那個 iframe 重新整理後圖還在 */
    function keep(b) {
      if (b && typeof Blob !== "undefined" && typeof b.slice === "function" && typeof b.type === "string") {
        try { return new Blob([b], { type: b.type }); } catch (e) {}
      }
      return b;
    }
    function submit(seat, data) {
      seat = +seat;
      if (!seats.some(s => s.seat === seat)) throw new Error("找不到這個座號，這一張沒有交出去。");
      if (!open) {
        if (!late.includes(seat)) { late.push(seat); notify(); }
        throw new Error(CLOSED_MSG);
      }
      data = data || {};
      const list = versions.get(seat) || [], ver = list.length + 1, id = "s" + String(seat).padStart(2, "0") + "v" + ver;
      const images = {}, bytes = {};
      for (const size of ORDER) { const b = data.images && data.images[size]; images[size] = keep(b) || null; bytes[size] = (b && +b.size) || 0; }
      const type = (images.full && images.full.type) || "";
      if (!ranks.has(seat)) ranks.set(seat, ranks.size);
      const work = { id, seat, ver, rank: ranks.get(seat), at: now(), text: String(data.text || ""), w: +data.w || 0, h: +data.h || 0, bytes,
        ext: /jpe?g/.test(type) ? "jpg" : /png/.test(type) ? "png" : "webp", order: ++seq };
      list.push(work); versions.set(seat, list); blobs.set(id, images);
      notify();
      return copy(work);
    }

    function url(workId, size) {
      const key = workId + "|" + size;
      if (urls.has(key)) return urls.get(key);
      const set = blobs.get(workId), b = set && set[size];
      if (!b || !net[size]) return "";
      const u = makeUrl(b);
      urls.set(key, u);
      net[size].n += 1; net[size].bytes += +b.size || 0;
      notifyLater();
      return u;
    }

    function setOpen(b) { b = !!b; if (b === open) return; open = b; if (b) late = []; else { stopSimulate(true); zoomSeat = 0; } notify(); }
    function setAnon(b) { b = !!b; if (b === anon) return; anon = b; notify(); }
    function publish(ids) {
      const list = rules.uniq(ids), why = rules.publishProblem(list, state());
      if (why) throw new Error(why);
      published = list; mode = "pick"; wall = false; zoomSeat = 0; notify();
    }
    function unpublish() { if (!published.length && !wall) return; published = []; wall = false; zoomSeat = 0; notify(); }
    /* 換投放方式。投影上有東西的話一律先撤下，投影不會卡在兩種方式中間 */
    function setMode(m) {
      m = m === "wall" ? "wall" : "pick";
      if (m === mode) return;
      mode = m; published = []; wall = false; zoomSeat = 0; notify();
    }
    /* 公布全班作品牆：已交的全部上投影，之後才交、重交的自動補上 */
    function publishWall() {
      if (!versions.size) throw new Error("還沒有人交，沒有作品可以公布。");
      mode = "wall"; wall = true; published = []; zoomSeat = 0; notify();
    }
    /* 在投影的作品牆上放大一張（給作品編號；給 null 或不給＝回到整面牆）。老師手機和投影那台都呼叫這個。 */
    function zoom(workId) {
      if (workId === null || workId === undefined || workId === "") { if (zoomSeat) { zoomSeat = 0; notify(); } return; }
      if (!wall) throw new Error("要先公布全班作品牆，才能在投影上放大。");
      const w = find(String(workId));
      if (!w) throw new Error("這張作品找不到了，請回作品牆重新點一次。");
      if (w.seat !== zoomSeat) { zoomSeat = w.seat; notify(); }
    }
    function resetNet() { net = zeroNet(); notify(); }

    function stopSimulate(quiet) {
      if (!sim) return;
      const job = sim; sim = null; job.stop = true; clearTimeout(job.timer); job.end(job.done);
      if (!quiet) notify();
    }
    /* 每隔 gapMs 讓一位還沒交的虛構學生交一張；回傳的 Promise 在停下來時給出實際交了幾張 */
    function simulate(n, gapMs) {
      stopSimulate(true);
      if (!open) return Promise.reject(new Error("已經結束收件，要先重新開放收件才能模擬交件。"));
      const pool = rules.missing(state()).map(s => s.seat);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const count = Math.min(n === undefined || n === null ? pool.length : Math.max(0, n | 0), pool.length);
      const gap = gapMs === undefined || gapMs === null ? 700 : Math.max(0, +gapMs || 0);
      const job = { stop: false, timer: null, done: 0, end: null };
      const promise = new Promise(resolve => { job.end = resolve; });
      const finish = () => { if (sim === job) { sim = null; notify(); } job.end(job.done); };
      const step = () => {
        if (job.stop) return;
        if (!open || job.done >= count) return finish();
        const seat = pool[job.done], info = seats.find(s => s.seat === seat);
        Promise.resolve().then(() => makeArt(seat, 1, info)).then(data => {
          if (job.stop) return;
          job.done += 1;   // 先算進去：交件的通知裡如果有人結束收件，回報的張數才會對
          try { submit(seat, data); } catch (e) { job.done -= 1; return finish(); }
          if (job.stop) return;
          if (job.done >= count) return finish();
          job.timer = setTimeout(step, gap);
        }, () => { if (!job.stop) finish(); });
      };
      sim = job; notify();
      job.timer = setTimeout(step, 0);
      return promise;
    }

    /* 清空示範資料，回到剛打開的樣子 */
    function reset() {
      stopSimulate(true);
      urls.forEach(dropUrl);
      versions = new Map(); blobs = new Map(); urls = new Map();
      open = true; anon = false; published = []; late = []; net = zeroNet();
      mode = "pick"; wall = false; zoomSeat = 0; ranks = new Map();
      notify();
    }

    return { state, subscribe, history, submit, url, setOpen, setAnon, publish, unpublish, setMode, publishWall, zoom, resetNet, simulate, stopSimulate, reset };
  }

  let single = null;
  /* 預覽頁把學生、老師、投影放在三個 iframe 裡；它們共用外層那一份，才會互相看得到 */
  function store() {
    try {
      const up = root.parent;
      if (up && up !== root && up.SKDEMO && up.SKDEMO !== SKDEMO && typeof up.SKDEMO.store === "function") return up.SKDEMO.store();
    } catch (e) { /* 外層不是同一個網站就各用各的 */ }
    return single || (single = createStore());
  }

  const SKDEMO = { SIZES, CLOSED_MSG, rules, fit, createStore, store, demoSeats, demoArt };
  root.SKDEMO = SKDEMO;
  if (typeof module !== "undefined" && module.exports) module.exports = SKDEMO;
})(typeof window !== "undefined" ? window : globalThis);
