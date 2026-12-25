/* ↓ 圖片寬高：node tools/build-img-sizes.cjs 依資料夾裡的檔案產生，請勿手改 */
registerImgSizes({"img/energy/l4/part1-frame.webp":[800,450],"img/energy/l4/part1-holes-in.webp":[800,450],"img/energy/l4/part1-parts.webp":[1280,720],"img/energy/l4/part2-parallel.webp":[800,450],"img/energy/l4/part2-parts.webp":[1280,720],"img/energy/l4/part3-axis.webp":[800,450],"img/energy/l4/part3-check.webp":[800,450],"img/energy/l4/part3-extend.webp":[800,479],"img/energy/l4/part3-glue.webp":[800,450],"img/energy/l4/part3-mark.webp":[800,479],"img/energy/l4/part3-parts.webp":[1280,720],"img/energy/l4/part3-stick.webp":[800,450],"img/energy/l4/strip-a.webp":[1400,64],"img/energy/l4/strip-b.webp":[1400,67],"img/energy/l4/strips-stack.webp":[1280,720],"img/energy/l4/trans-crown.webp":[800,450],"img/energy/l4/trans-lower-stopper.webp":[800,450],"img/energy/l4/trans-mark.webp":[800,450],"img/energy/l4/trans-parts.webp":[1280,692],"img/energy/l4/trans-spur-back.webp":[800,450],"img/energy/l4/trans-spur.webp":[800,450],"img/energy/l4/trans-test.webp":[800,450],"img/energy/l4/trans-upper-stopper.webp":[800,450],"img/energy/l4/trans-wheels-1.webp":[800,450],"img/energy/l4/trans-wheels-2.webp":[800,450]});
/* ↑ 圖片寬高 */
/* Spin to Win 第 4 節（課程 804）Assemble 組裝。共用資料（ASSEMBLY_STEPS…）在 g8-energy.js，這個檔要在它後面載入。
   講解頁是 type: "lesson"（js/tools/lesson.js），內容依簡報 p.83–103 與教案第 4 節重寫：
   - 課室用語（p.84）做成會念的詞卡；學生用語取自教案 students' classroom English
   - 木條裁切（p.85）在老師的木條照片上標尺寸；材料表（p.89–91）用表格
   - 組裝步驟（p.88–102）全部用老師實拍照片，照片旁列 A、B、C… 中英步驟，每一步都能按 🔊
   - 照片放在 img/energy/l4/（同一批照片也給「組裝闖關」平板用：ASSEMBLY_STEPS 的 photo） */
const E4_IMG = "img/energy/l4/";

/* ---------- 第 4 節的自訂卡片（載入時產生字串） ---------- */
const E4K = (function () {
  const q = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const bi = (en, zh) => `<span class="bi"><span class="en">${q(en)}</span>${zh ? `<span class="zh">${q(zh)}</span>` : ""}</span>`;
  const spk = en => `<button class="ls-spk" data-act="toolsay" data-text="${q(en)}" aria-label="播放：${q(en)}" title="播放英文">🔊</button>`;

  /* p.85 木條裁切：在老師的木條照片上標每一段的長度（位置是照片寬度的比例；打 ✕ 的段落不標） */
  const STRIPS = [
    { src: "strip-a.webp", segs: [[0, .091, "2.5"], [.094, .285, "5.5"], [.290, .472, "5.5"], [.477, .800, "10"], [.923, .996, "2.2"]] },
    { src: "strip-b.webp", segs: [[0, .343, "10"], [.346, .579, "7"], [.582, .811, "7"], [.925, .999, "2.2"]] }
  ];
  const pc = v => (v * 100).toFixed(1) + "%";
  /* 學生平板的照片：帶上寬高（圖還沒載進來就先留好位置）、捲到附近才載。投影的版面是固定的，照原樣 */
  const lazy = (file, student) => student ? imgSize(E4_IMG + file) + ' loading="lazy" decoding="async"' : "";
  function cut(student) {
    return `<div class="e4-cut">${STRIPS.map((s, i) => `<div class="e4-strip">
      <div class="e4-dims">${s.segs.map(([a, b, t]) => `<span class="e4-dim" style="left:${pc(a)};width:${pc(b - a)}"><b>${t}<small> cm</small></b></span>`).join("")}</div>
      <img src="${E4_IMG}${s.src}"${lazy(s.src, student)} alt="第 ${i + 1} 根木條：${s.segs.map(x => x[2]).join("、")} 公分"></div>`).join("")}
      <p class="e4-sum">${bi("Cut 9 pieces.", "一共裁成 9 段")}</p></div>`;
  }

  /* 課室用語詞卡：reveal = true 時中文第 1 步才出現（先念英文讓學生猜） */
  function talk(list, reveal) {
    return `<div class="e4-talk n${list.length}">${list.map(([en, zh]) => `<div class="e4-ph"><b>${q(en)}</b>${spk(en)}${reveal ? `<span class="ls-r" data-r="1">${q(zh)}</span>` : `<span>${q(zh)}</span>`}</div>`).join("")}</div>`;
  }

  /* 組裝步驟卡：老師實拍照片＋字母步驟。photos: [{ src, steps: [[字母, en, zh], ...] }]，tip: [en, zh]
     一張照片：照片在左、步驟在右；兩三張照片：並排，每張照片下面是它的步驟 */
  function steps(photos, tip, student, wide) {
    const li = ([k, en, zh]) => `<li><b class="e4-k">${k}</b><span class="e4-st">${bi(en, zh)}</span>${spk(en)}</li>`;
    const ol = p => `<ol class="e4-ol">${p.steps.map(li).join("")}</ol>`;
    const img = p => `<img src="${E4_IMG}${p.src}"${lazy(p.src, student)} alt="${q(p.steps.map(s => s[2]).join(" "))}">`;
    const tipH = tip ? `<p class="e4-tip"><span class="e4-tip-ic">!</span><span class="e4-st">${bi(tip[0], tip[1])}</span>${spk(tip[0])}</p>` : "";
    if (student) return `<div class="e4-s">${photos.map(p => img(p) + ol(p)).join("")}${tipH}</div>`;
    if (photos.length === 1) return `<div class="e4-one${wide ? " wide" : ""}">${img(photos[0])}<div class="e4-side">${ol(photos[0])}${tipH}</div></div>`;
    return `<div class="e4-multi n${photos.length}">${photos.map(p => `<figure>${img(p)}${ol(p)}</figure>`).join("")}${tipH}</div>`;
  }
  /* 一張大照片（沒有旁邊的步驟） */
  const pic = (src, alt, student) => `<div class="e4-pic"><img src="${E4_IMG}${src}"${lazy(src, student)} alt="${q(alt)}"></div>`;
  return { cut, talk, steps, pic };
})();

/* 組裝步驟卡（投影＋學生平板各一份）。head：{ en, zh } */
function e4Step(head, photos, o) {
  o = o || {};
  const c = { kind: "html", head, html: E4K.steps(photos, o.tip, false, o.wide), student: E4K.steps(photos, o.tip, true) };
  if (o.say) c.say = o.say;
  if (o.note) c.note = o.note;
  return c;
}
/* 材料表 */
const e4Mat = rows => ({ cols: [{ en: "Material", zh: "材料" }, { en: "Amount", zh: "數量" }], rows });

const E4_TALK = [
  ["Attention, please.", "請注意。"], ["Raise your hand.", "請舉手。"], ["Any volunteers?", "有人自願嗎？"], ["Time's up!", "時間到！"],
  ["Work in groups.", "分組進行。"], ["Do you understand?", "你們懂了嗎？"], ["Do you have any questions?", "有問題嗎？"], ["That's almost it.", "差不多完成了。"],
  ["Settle down.", "請安靜坐好。"], ["Tidy it up.", "收拾乾淨。"], ["You still have … min.", "還剩…分鐘。"], ["Eyes to the front.", "眼睛看前面。"]
];
const E4_ASK = [
  ["What should we do?", "我們要做什麼？"], ["Could you repeat it again?", "可以再說一次嗎？"],
  ["Could you explain more about that?", "可以再多解釋一點嗎？"], ["Could you show us how to assemble the materials?", "可以示範怎麼組裝材料嗎？"]
];
const E4_CARBODY = [
  { src: "img/energy/l3/car-body-3d.webp", en: "3D view", zh: "立體圖" },
  { src: "img/energy/l3/car-body-front.webp", en: "Front view", zh: "正面" },
  { src: "img/energy/l3/car-body-side.webp", en: "Side view", zh: "側面" }
];

Object.assign(LESSONS, {
  804: {
    period: 4, title: "第 4 節｜Assemble 車體與齒輪組裝", chip: "Spin to Win・第 4 節｜Assemble", book: EN_BOOK,
    agenda: ["Classroom English 課室用語", "Car body 車體組裝", "Transmission 齒輪組裝", "Tell your steps 說出組裝步驟"],
    usesAI: false, slots: ["e4-build"],
    pages: [
      { id: "e4-0", type: "login", time: "上課前", title: "Spin to Win: Assemble", sub: "八年級生活科技・雙語｜第 4 節 車體與齒輪組裝" },

      /* 0–3 分：今天的任務、課室用語（p.83–84） */
      { id: "e4-talk", type: "lesson", time: "0–3 分", title: "Classroom English 課室用語", cards: [
        { kind: "cover", num: "04", en: "Assemble", zh: "組裝：車體與齒輪" },
        { kind: "flow", reveal: true, head: { en: "Today's mission", zh: "今天的任務" }, items: [
          { icon: "✂️", en: "Cut wood strips", zh: "裁切木條" },
          { icon: "🪵", en: "Car body", zh: "組裝車體" },
          { icon: "⚙️", en: "Transmission", zh: "傳動系統（齒輪）" },
          { icon: "✅", en: "Test", zh: "測試" }
        ], say: [{ en: "Today, we will build the car body and install the gears.", zh: "今天要組裝車體、安裝齒輪。" }],
          note: "教案 Warm-up：說明本堂課程任務。" },
        { kind: "html", head: { en: "Teacher's classroom English", zh: "老師上課常說的話" }, html: E4K.talk(E4_TALK, true), reveal: 1,
          student: E4K.talk(E4_TALK, false),
          note: "簡報 p.84。先念英文（或按 🔊）讓學生猜意思，再按下一步出現中文。" },
        { kind: "html", head: { en: "Need help? You can say…", zh: "需要幫忙時，你可以說" }, html: E4K.talk(E4_ASK, false),
          student: E4K.talk(E4_ASK, false),
          say: [{ en: "Could you repeat it again?", zh: "可以再說一次嗎？" }, { en: "Could you show us how to assemble the materials?", zh: "可以示範怎麼組裝材料嗎？" }],
          note: "教案的 students' classroom English。組裝時請學生用這幾句發問。" }
      ] },

      /* 3–8 分：材料與組裝步驟（p.85–102）。教案 Presentation 1 講車體；Presentation 2 講齒輪（傳動系統）時再回到這頁後半 */
      { id: "e4-parts", type: "lesson", time: "3–8 分", title: "Materials & Steps 材料與組裝步驟", cards: [
        { kind: "html", head: { en: "Cut the wood strips", zh: "裁切木條（單位：公分）" }, html: E4K.cut(), student: E4K.cut(true),
          say: [{ en: "Cut the wood strips into nine pieces.", zh: "把木條裁成 9 段。" }],
          note: "簡報 p.85。照片上打 ✕ 的段落沒有標尺寸（簡報原圖也沒標），請口頭提醒學生那段不用。教案 Presentation 1：講完車體（到 Part 3）就切到「組裝闖關」讓各組動手。" },
        { kind: "photo", head: { en: "9 pieces of wood strips", zh: "裁好的 9 段木條" }, src: E4_IMG + "strips-stack.webp",
          table: { cols: [{ en: "Wood strip", zh: "木條" }, { en: "Amount", zh: "數量" }], rows: [["10 cm", "2"], ["7 cm", "2"], ["5.5 cm", "2"], ["2.5 cm", "1"], ["2.2 cm", "2"]] },
          say: [{ en: "Check the length of each wood strip.", zh: "檢查每一段木條的長度。" }], note: "簡報 p.86。請各組對照表格點數量。" },
        { kind: "gallery", head: { en: "Car Body", zh: "車體：先看完成的樣子" }, items: E4_CARBODY, note: "簡報 p.87。" },

        /* 車體 Part 1（p.89、p.88） */
        { kind: "photo", head: { en: "Car body・Part 1", zh: "車體組裝 Part 1：材料" }, src: E4_IMG + "part1-parts.webp",
          table: e4Mat([[{ en: "7 cm wood strip", zh: "7 公分木條" }, "2"], [{ en: "2.5 cm wood strip", zh: "2.5 公分木條" }, "1"], [{ en: "Axis", zh: "轉軸" }, "1"]]), note: "簡報 p.89。" },
        e4Step({ en: "Car body・Part 1", zh: "車體組裝 Part 1：步驟" }, [
          { src: "part1-holes-in.webp", steps: [["A", "Holes face in.", "孔位朝內。"], ["B", "Apply hot melt glue.", "上熱熔膠。"]] },
          { src: "part1-frame.webp", steps: [["C", "Check the axis turns smoothly.", "確認轉軸順暢。"], ["D", "Take out the axis.", "收起轉軸。"]] }
        ], { note: "簡報 p.88。簡報 A、C、D 只有中文，英文是補寫的（D「收起轉軸」寫成 Take out the axis.）。" }),

        /* 車體 Part 2（p.90） */
        { kind: "photo", head: { en: "Car body・Part 2", zh: "車體組裝 Part 2：材料" }, src: E4_IMG + "part2-parts.webp",
          table: e4Mat([[{ en: "5.5 cm wood strip", zh: "5.5 公分木條" }, "2"], [{ en: "ㄇ structure", zh: "ㄇ型結構（Part 1 做好的）" }, "1"]]), note: "簡報 p.90。" },
        e4Step({ en: "Car body・Part 2", zh: "車體組裝 Part 2：步驟" }, [
          { src: "part2-parallel.webp", steps: [["A", "Glue it to the center (central line).", "黏在中心線上。"], ["B", "Press tightly.", "壓緊。"]] }
        ], { tip: ["Use a ruler to make them parallel!", "用尺確認兩條木條平行！"], note: "簡報 p.90。" }),

        /* 車體 Part 3（p.91–94） */
        { kind: "photo", head: { en: "Car body・Part 3", zh: "車體組裝 Part 3：材料" }, src: E4_IMG + "part3-parts.webp",
          table: e4Mat([[{ en: "10 cm wood strip", zh: "10 公分木條" }, "2"], [{ en: "2.2 cm wood strip (for measuring)", zh: "2.2 公分木條（量測用）" }, "1"]]), note: "簡報 p.91。" },
        e4Step({ en: "Car body・Part 3", zh: "車體組裝 Part 3：畫線" }, [
          { src: "part3-mark.webp", steps: [["A", "Mark a line.", "劃記定位線。"]] },
          { src: "part3-extend.webp", steps: [["B", "Use a square to extend the line.", "使用直角尺延伸劃記。"]] }
        ], { note: "簡報 p.92。B 簡報只有中文，英文是補寫的。" }),
        e4Step({ en: "Car body・Part 3", zh: "車體組裝 Part 3：黏貼" }, [
          { src: "part3-axis.webp", steps: [["A", "Put the axis in place.", "放入軸定位。"]] },
          { src: "part3-glue.webp", steps: [["B", "Apply glue.", "上膠。"]] },
          { src: "part3-stick.webp", steps: [["C", "Stick it along the line.", "對線黏貼。"]] }
        ], { note: "簡報 p.93。A、C 簡報只有中文，英文是補寫的。" }),
        e4Step({ en: "Car body・Part 3", zh: "車體組裝 Part 3：檢查" }, [
          { src: "part3-check.webp", steps: [["A", "Check the axis turns smoothly.", "確認轉軸順暢。"], ["B", "Take out the axis.", "收起轉軸。"]] }
        ], { say: [{ en: "Check the axis turns smoothly.", zh: "確認轉軸順暢。" }], note: "簡報 p.94。車體到這裡完成，可以切到「組裝闖關」讓各組動手。" }),

        /* 傳動系統（p.95–102）：教案 Presentation 2 */
        { kind: "big", icon: "⚙️", head: { en: "Next: Transmission system", zh: "接下來：傳動系統" }, en: "Let's install the gears.", zh: "安裝齒輪",
          say: [{ en: "Let's install the gears.", zh: "我們來安裝齒輪。" }],
          note: "教案 Presentation 2（約 5 分鐘）：各組車體做好後，回到這頁從這張卡講齒輪組裝，講完再切回「組裝闖關」。" },
        { kind: "html", head: { en: "Transmission system", zh: "傳動系統：四組軸（A 最長、D 最短）" },
          html: E4K.pic("trans-parts.webp", "傳動系統零件：A、B、C、D 四組軸，A 最長、D 最短"), student: E4K.pic("trans-parts.webp", "傳動系統零件：A、B、C、D 四組軸，A 最長、D 最短", true),
          say: [{ en: "A is the longest. D is the shortest.", zh: "A 最長，D 最短。" }],
          note: "簡報 p.95。左圖是每組軸在車上的位置，右邊照片是每組軸的零件。" },
        e4Step({ en: "Transmission system", zh: "傳動系統：平齒輪" }, [
          { src: "trans-spur.webp", steps: [["A", "Install the spur gear.", "安裝平齒輪。"]] },
          { src: "trans-spur-back.webp", steps: [["B", "The spur gear faces the back side.", "平齒面朝後。"]] }
        ], { note: "簡報 p.96。" }),
        e4Step({ en: "Transmission system", zh: "傳動系統：輪子 ①" }, [
          { src: "trans-wheels-1.webp", steps: [
            ["A", "Install the bead onto the axis.", "將珠子安裝到軸心上。"], ["B", "Install the tire.", "安裝輪胎。"],
            ["C", "Insert the axis through the holes.", "將軸心穿過孔位。"], ["D", "Install the bead and tire from the other side.", "從另一側安裝珠子和輪胎。"]] }
        ], { wide: true, note: "簡報 p.97。" }),
        e4Step({ en: "Transmission system", zh: "傳動系統：輪子 ②" }, [
          { src: "trans-wheels-2.webp", steps: [
            ["A", "Install the bead onto the axis.", "將珠子安裝到軸心上。"], ["B", "Install the tire.", "安裝輪胎。"],
            ["C", "Insert the axis through the holes.", "將軸心穿過孔位。"]] }
        ], { note: "簡報 p.98。另一側的輪子要等下一步裝好冠齒輪才裝。" }),
        e4Step({ en: "Transmission system", zh: "傳動系統：冠齒輪" }, [
          { src: "trans-crown.webp", steps: [["A", "Install the crown gear.", "安裝冠齒。"], ["B", "Install the bead and tire from the other side.", "從另一側安裝珠子和輪胎。"]] }
        ], { tip: ["Make sure the orientation of the teeth is correct.", "確保齒的方向正確。"], note: "簡報 p.99。" }),
        e4Step({ en: "Transmission system", zh: "傳動系統：定位擋塊" }, [
          { src: "trans-mark.webp", steps: [
            ["A", "Place the crown gear against the spur gear above it. Not too tight: they must turn each other.", "將冠齒靠在上方的平齒（不能太緊，要能夠互相轉動）。"],
            ["B", "Mark the position of the wooden stopper with a pencil.", "用鉛筆畫記木頭擋塊的位置。"]] }
        ], { wide: true, note: "簡報 p.100。" }),
        e4Step({ en: "Transmission system", zh: "傳動系統：黏擋塊" }, [
          { src: "trans-upper-stopper.webp", steps: [["A", "Glue the upper stopper.", "黏合上擋塊。"]] },
          { src: "trans-lower-stopper.webp", steps: [["B", "Glue the lower stopper.", "黏合下擋塊。"]] }
        ], { note: "簡報 p.101（簡報兩步都標 A，這裡改成 A、B）。" }),
        e4Step({ en: "Test", zh: "測試：調整咬合" }, [
          { src: "trans-test.webp", steps: [
            ["A", "Adjust the position of the crown gear so it is close to the spur gear.", "調整冠齒的位置使其接近平齒。"],
            ["B", "Adjust the position of the bead so that the crown gear meshes properly with the spur gear.", "調整珠子的位置，讓冠齒可以剛好咬合平齒。"],
            ["C", "Test if turning the upper axis rotates the wheel axle.", "測試轉動上軸可以使輪軸轉動。"]] }
        ], { wide: true, note: "簡報 p.102。最後請學生用英文問：Does the wheel axle turn?" })
      ] },

      { id: "e4-build", type: "assembly", time: "8–43 分", title: "Assembly Quest 組裝闖關", sub: "每完成一步，由這一題的送出代表按「完成」。投影會顯示各組進度。",
        scope: "g", slot: "e4-build", steps: ASSEMBLY_STEPS,
        say: { en: "To make this headwind car, my first step is to ___, the second step is ___, and then ___.", zh: "做這台逆風車，我的第一步是＿，第二步是＿，接著＿。" } },

      /* 43–45 分：收尾（p.103） */
      { id: "e4-end", type: "lesson", time: "43–45 分", title: "Wrap-up", cards: [
        { kind: "points", reveal: true, head: { en: "What did we do today?", zh: "今天完成了什麼？" }, items: [
          { icon: "🪵", en: "Car body: Part 1, 2, 3", zh: "車體：Part 1、2、3" },
          { icon: "⚙️", en: "Transmission system: gears and wheels", zh: "傳動系統：齒輪和輪子" },
          { icon: "🔄", en: "Test: does the wheel axle turn?", zh: "測試：輪軸會跟著轉嗎？" }
        ], say: [{ en: "Tidy it up.", zh: "收拾乾淨。" }], note: "教案 Wrap up：總結課程內容並交代須完成的進度（沒做完的組下節課繼續）。" },
        { kind: "big", icon: "🗣️", head: { en: "Tell your steps", zh: "用英文說出組裝步驟" },
          en: "To make this headwind car, my first step is to ___, the second step is ___, and then ___.", zh: "做這台逆風車，我的第一步是＿，第二步是＿，接著＿。",
          say: [{ en: "To make this headwind car, my first step is to build the car body, the second step is to install the gears, and then test the car.", zh: "做這台逆風車，我的第一步是組裝車體，第二步是安裝齒輪，接著測試車子。" }],
          note: "和「組裝闖關」完成畫面的句型、範例相同。" },
        { kind: "end", en: "That's All for Today.", zh: "今天就到這裡，下課！" }
      ] }
    ]
  }
});

if (typeof document !== "undefined" && document.head && document.createElement) {
  const st = document.createElement("style");
  st.textContent = `
/* 投影：木條裁切 */
.e4-cut { width: 100%; display: grid; gap: calc(3 * var(--u)); }
.e4-strip { position: relative; padding-top: calc(5.4 * var(--u)); }
.e4-strip img { display: block; width: 100%; border-radius: calc(.4 * var(--u)); box-shadow: 0 calc(.2 * var(--u)) calc(.8 * var(--u)) rgba(0,0,0,.2); }
.e4-dims { position: absolute; left: 0; right: 0; top: 0; height: calc(5 * var(--u)); }
.e4-dim { position: absolute; top: 0; bottom: 0; border-left: 2px solid var(--red); border-right: 2px solid var(--red); box-sizing: border-box; }
.e4-dim::after { content: ""; position: absolute; left: 0; right: 0; bottom: calc(1 * var(--u)); border-top: 2px solid var(--red); }
.e4-dim b { position: absolute; left: 0; right: 0; bottom: calc(1.4 * var(--u)); text-align: center; color: var(--red); font-size: calc(2.6 * var(--u)); line-height: 1; white-space: nowrap; }
.e4-dim b small { font-size: .6em; }
.e4-sum { margin: 0; text-align: center; font-size: calc(2.6 * var(--u)); font-weight: 700; }
/* 投影：課室用語詞卡 */
.e4-talk { width: 100%; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: calc(1.4 * var(--u)); }
.e4-talk.n4 { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(2 * var(--u)); }
.e4-ph { background: var(--white); border: 1px solid var(--line); border-radius: calc(1.4 * var(--u)); padding: calc(1 * var(--u)) calc(1.3 * var(--u)); display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: calc(.6 * var(--u)) calc(.6 * var(--u)); }
.e4-ph b { font-size: max(calc(2.3 * var(--u)), var(--f18, 0px)); line-height: 1.2; color: var(--green); }
.e4-ph span { grid-column: 1 / -1; font-size: max(calc(1.8 * var(--u)), var(--f18, 0px)); color: var(--muted); }
.e4-talk.n4 .e4-ph { padding: calc(2.4 * var(--u)) calc(2.4 * var(--u)); }
.e4-talk.n4 .e4-ph b { font-size: calc(3.2 * var(--u)); }
.e4-talk.n4 .e4-ph span { font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); }
/* 投影：組裝步驟 */
.e4-one, .e4-multi { width: 100%; height: 100%; align-self: stretch; }
.e4-one { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: calc(2.4 * var(--u)); align-items: center; }
.e4-one > img { width: 100%; max-height: 100%; object-fit: contain; border-radius: calc(1.2 * var(--u)); box-shadow: 0 calc(.3 * var(--u)) calc(1.2 * var(--u)) rgba(0,0,0,.18); }
.e4-one.wide { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); }
.e4-one.wide .e4-ol li { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); }
.e4-pic { width: 100%; height: 100%; align-self: stretch; display: grid; place-items: center; min-height: 0; }
.e4-pic img { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.e4-side { display: grid; gap: calc(1.4 * var(--u)); align-content: center; }
.e4-multi { display: grid; gap: calc(1.2 * var(--u)) calc(2 * var(--u)); grid-template-rows: minmax(0, 1fr) auto; }
.e4-multi.n2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .e4-multi.n3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.e4-multi:not(:has(.e4-tip)) { grid-template-rows: minmax(0, 1fr); }
.e4-multi figure { margin: 0; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: calc(1 * var(--u)); }
.e4-multi figure img { width: 100%; height: 100%; min-height: 0; object-fit: contain; border-radius: calc(1 * var(--u)); }
.e4-multi > .e4-tip { grid-column: 1 / -1; }
.e4-ol { list-style: none; margin: 0; padding: 0; display: grid; gap: calc(1 * var(--u)); }
.e4-ol li, .e4-tip { margin: 0; display: flex; align-items: center; gap: calc(1.2 * var(--u)); background: var(--white); border: 1px solid var(--line); border-radius: calc(1.2 * var(--u)); padding: calc(1 * var(--u)) calc(1.4 * var(--u)); font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); line-height: 1.3; }
.e4-k, .e4-tip-ic { flex: none; width: calc(3.6 * var(--u)); height: calc(3.6 * var(--u)); border-radius: 50%; background: var(--red); color: #fff; display: grid; place-items: center; font-size: max(calc(2 * var(--u)), var(--f18, 0px)); font-weight: 800; }
.e4-st { flex: 1; min-width: 0; }
.e4-tip { background: var(--gold-soft); border-color: var(--gold); font-weight: 700; }
.e4-tip-ic { background: var(--gold); }
@media (max-aspect-ratio: 3/2) {
  .e4-one .e4-side, .e4-one .e4-ol { gap: calc(.7 * var(--u)); }
  .e4-one .e4-side li, .e4-one .e4-side .e4-tip { padding-block: calc(.6 * var(--u)); line-height: 1.25; }
}
/* 學生平板 */
.ls-s .e4-cut, .ls-s .e4-talk { --u: 6px; }
.ls-s .e4-strip img { height: auto; }
.ls-s .e4-talk { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ls-s .e4-ph span, .ls-s .e4-dim b small { font-size: 13px; }
.ls-s .e4-ph .ls-spk { font-size: 1rem; width: 2.2rem; height: 2.2rem; }
.e4-s { display: grid; gap: 8px; }
.e4-s > img { width: 100%; height: auto; max-height: 300px; object-fit: contain; border-radius: 10px; }
.e4-s .e4-ol li, .e4-s .e4-tip { font-size: 1rem; padding: 8px 10px; gap: 8px; }
.e4-s .e4-k, .e4-s .e4-tip-ic { width: 28px; height: 28px; font-size: .9rem; }`;
  document.head.appendChild(st);
}
