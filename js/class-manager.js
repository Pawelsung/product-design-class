/* Saved class setup, actual rosters, attendance and visual grouping. */
const CM = {
  classes: [], error: '', saving: false, launching:false, sessionEdit: null,
  async load() {
    const r = await rpc('lesson_classes', { p_token:T.token });
    if (Array.isArray(r)) { this.classes=r; this.error=''; }
    else this.error='班級名單暫時無法讀取，請重新整理後再試。';
  },
  form(profile) {
    const roster=profile ? [...profile.roster] : Array.from({length:30},(_,i)=>i+1);
    const map=profile ? {...profile.groups} : CM.allocate(roster,6,false);
    return { id:profile?.id || null, rev:profile?.rev || null, classKey:profile?.class_key || '',
      grade:profile?.grade || ({'七':7,'八':8,'九':9}[(profile?.label||'')[0]] || 9), classNo:profile?.class_no || Number((profile?.label||'').match(/年\s*(\d+)\s*班/)?.[1]) || 1, label:profile?.label || '九年 1 班',
      roster, maxSeat:profile?.max_seat || Math.max(...roster,1), absent:[], map, groupCount:Math.max(...Object.values(map),1),
      groupMode:'count', groupValue:6, selected:null, lesson:1, from:'', importText:'', error:'' };
  },
  present(f) { return f.roster.filter(n=>!f.absent.includes(n)).sort((a,b)=>a-b); },
  activeMap(f) { return Object.fromEntries(CM.present(f).map(n=>[n,+f.map[n]])); },
  allocate(seats,count,shuffle) {
    const list=[...seats].sort((a,b)=>a-b), map={};
    if(shuffle) for(let i=list.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [list[i],list[j]]=[list[j],list[i]]; }
    count=Math.max(1,Math.min(list.length,count));
    list.forEach((n,i)=>map[n]=i%count+1); return map;
  },
  auto(f,shuffle=false) {
    const seats=CM.present(f), value=Math.max(1,Math.min(120,Number(f.groupValue)||1));
    const count=f.groupMode==='size' ? Math.ceil(seats.length/value) : value;
    f.map=CM.allocate(seats,count,shuffle); f.groupCount=Math.max(...Object.values(f.map),1);
    f.absent.forEach((n,i)=>{if(f.roster.includes(n)) f.map[n]=i%f.groupCount+1;}); f.selected=null;
  },
  validate(f) {
    if(!f.label.trim()) return '請設定班級名稱。';
    if(!Number.isInteger(+f.maxSeat) || +f.maxSeat<1 || +f.maxSeat>120 || f.roster.some(n=>n>+f.maxSeat)) return '請確認最大座號，並按「調整座號範圍」。';
    if(!f.roster.length) return '名單至少需要一個座號。';
    if(!CM.present(f).length) return '今天至少要有一位學生出席。';
    if(f.roster.some(n=>!Number.isInteger(n)||n<1||n>120)||new Set(f.roster).size!==f.roster.length) return '座號必須是 1～120 的整數，而且不能重複。';
    if(f.roster.some(n=>!Number.isInteger(+f.map[n])||+f.map[n]<1||+f.map[n]>120)) return '有座號還沒分組，請先按自動分組。';
    return '';
  },
  parseSeats(text) {
    const tokens=String(text).trim().split(/[\s,，、;；]+/).filter(Boolean);
    if(!tokens.length || tokens.some(t=>!/^\d{1,3}$/.test(t))) throw Error('請只貼上座號欄，可用換行、逗號或空格分隔。');
    const nums=tokens.map(Number);
    if(nums.some(n=>n<1||n>120)||new Set(nums).size!==nums.length) throw Error('座號須為 1～120，且不能重複。');
    return nums.sort((a,b)=>a-b);
  },
  // 還沒儲存的新班級沒有 id 和代號，不能拿空值去比對
  sameClass(s,f) { return !!((f.id && s.profileId===f.id) || (f.classKey && s.classKey===f.classKey)); },
  // 第 2 節預設帶入的第 1 節：同一班最近的一堂，優先選同版本（舊版配舊版、新版配新版）
  defaultFrom(f) {
    const imp=lessonInfo(f.lesson)?.importFrom;
    if(imp) return (CM.importable(f)[0]||{}).id||'';
    const mine=T.sessions.filter(s=>lessonCh(s.lesson)===1 && CM.sameClass(s,f));
    return (mine.find(s=>lessonV2(s.lesson)===lessonV2(f.lesson)) || mine[0])?.id || '';
  },
  /* 課程設定了 importFrom（例如第 6 節帶入第 5 節的扇葉設計）：同一班上過的那一節 */
  importable(f) { const imp=lessonInfo(f.lesson)?.importFrom; return imp?T.sessions.filter(s=>s.lesson===imp.lesson && CM.sameClass(s,f)):[]; },
  /* 這個班上次上到哪一節：先看課堂清單（伺服器，最近 30 堂），清單裡沒有這個班才用這台電腦開課時記下的。
     回傳 { lesson, at }；沒有紀錄回傳 null */
  LAST_KEY:'lesson-class-last',
  lastOf(c) {
    if(!c) return null;
    const mine=T.sessions.filter(s=>lessonInfo(s.lesson) && CM.sameClass(s,{id:c.id,classKey:c.class_key})).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    if(mine[0]) return {lesson:mine[0].lesson,at:mine[0].created_at};
    const x=(LS.get(CM.LAST_KEY,null)||{})[c.id];
    return x && lessonInfo(x.lesson) ? {lesson:x.lesson,at:x.at} : null;
  },
  /* 開課成功時記在這台電腦（id：那一堂課，之後從清單移除要跟著忘掉） */
  remember(profileId,lesson,id) {
    if(!profileId) return;
    const m=LS.get(CM.LAST_KEY,null)||{}; m[profileId]={lesson,id,at:new Date().toISOString()}; LS.set(CM.LAST_KEY,m);
  },
  forget(id) {
    const m=LS.get(CM.LAST_KEY,null)||{}, k=Object.keys(m).find(k=>m[k] && m[k].id===id);
    if(k) { delete m[k]; LS.set(CM.LAST_KEY,m); }
  },
  lastLine(c) { const last=CM.lastOf(c), co=last && courseOfLesson(last.lesson); return last ? `<br>上次：${esc(lessonName(last.lesson))}${co?'・'+esc(courseTitle(co)):''}` : ''; },
  open(id) {
    const c=CM.classes.find(c=>c.id===id); T.form=CM.form(c);
    if(c) {
      // 預設選這個班上次那門課的下一節（老師仍可改選）；沒有紀錄、或已經是最後一節，維持原本的預設
      const last=CM.lastOf(c), n=last?nextLessonOf(last.lesson):null;
      if(n!==null && lessonInfo(n)) {
        T.form.lesson=n; T.form.suggested={after:last.lesson,lesson:n};
        const co=courseOfLesson(n); if(co && co.grade!==+T.form.grade) T.form.cgrade=''; // 別的年級的課：課程清單改列全部年級，才看得到選了哪一節
      }
      T.form.from=CM.defaultFrom(T.form);
    }
    render(true);
  },
  async save(f) {
    const err=CM.validate(f); if(err) { f.error=err;render(true);return null; }
    if(CM.saving) return null; CM.saving=true; render(true);
    try {
      const r=await rpc('lesson_class_save',{p_token:T.token,p_profile:{id:f.id,label:f.label,grade:+f.grade,class_no:+f.classNo,max_seat:+f.maxSeat,roster:f.roster,groups:f.map},p_rev:f.rev});
      if(!r?.ok) { f.error=r?.error==='CONFLICT'?'這個班級已在其他裝置修改。請取消後重新開啟班級，避免覆蓋別人的修改。':'儲存班級失敗，請稍後再試。';return null; }
      Object.assign(f,{id:r.profile.id,rev:r.profile.rev,classKey:r.profile.class_key,error:''});
      CM.classes=CM.classes.filter(c=>c.id!==r.profile.id);CM.classes.unshift(r.profile); return r.profile;
    } finally { CM.saving=false;render(true); }
  },
  qrLink(c) { return 'qr.html?k='+encodeURIComponent(c.class_key || c.classKey)+'&l='+encodeURIComponent(c.label)+'&g='+encodeURIComponent(Object.keys(groupSeats(c.groups || c.map)).join(',')); },
  /* 移除的班級（archived_at）不刪資料，收到下方「已移除的班級」，可以還原 */
  tiles() {
    const live=CM.classes.filter(c=>!c.archived_at), gone=CM.classes.filter(c=>c.archived_at);
    return `<section class="t-sec"><h2>我的班級</h2><p class="muted small">名單與固定分組會儲存在雲端。選班級就能開課，不必每次重打。</p>${CM.error?`<div class="banner bad">${esc(CM.error)}</div>`:''}<div class="class-tiles">${live.map(c=>`<article class="class-tile"><h3>${esc(c.label)}</h3><p>${c.roster.length} 人 · 最大座號 ${c.max_seat || Math.max(...c.roster)} · ${groupIds(c.groups).length} 組${CM.lastLine(c)}</p><div class="row"><button class="btn primary" data-cm="open" data-id="${c.id}">設定／開課</button><button class="btn" data-cm="qr" data-id="${c.id}">班級 QR Code／桌卡 PDF</button><button class="btn ghost" data-cm="archive" data-id="${c.id}">移除</button></div></article>`).join('')}</div><button class="btn primary block" data-cm="new">＋ 建立新班級</button>${gone.length?`<details class="box" id="d-archived-classes"><summary>已移除的班級（${gone.length}）</summary><p class="small muted">名單、分組和上過的課都還在，按「還原」就會回到上面。</p><div class="t-list">${gone.map(c=>`<div class="it"><span>${esc(c.label)}　<span class="small muted">${c.roster.length} 人</span></span><button class="btn sm" data-cm="restore" data-id="${c.id}">還原</button></div>`).join('')}</div></details>`:''}</section>`;
  },
  board(f,ctx='form') {
    const seats=CM.present(f), groups=groupSeats(CM.activeMap(f));
    return `<div class="group-board">${Array.from({length:f.groupCount},(_,i)=>i+1).map(g=>`<section class="group-bin" data-drop-group="${g}" data-ctx="${ctx}"><button class="btn ghost block" data-cm="move" data-g="${g}" data-ctx="${ctx}">第 ${g} 組 · ${(groups[g]||[]).length} 人${f.selected?' · 移入 '+f.selected+' 號':''}</button><div class="seat-pills" role="group" aria-label="第 ${g} 組的座號">${(groups[g]||[]).map(n=>`<button draggable="true" class="seat-pill ${f.selected===n?'selected':''}" data-cm="select" data-seat="${n}" data-ctx="${ctx}" aria-pressed="${f.selected===n}">${n} 號</button>`).join('')||'<span class="small muted">可拖曳或點選移入</span>'}</div></section>`).join('')}</div><p class="small muted">${seats.length} 位出席學生已分組。電腦可拖曳；手機先點座號，再點目標組標題。</p>`;
  },
  grouping(f,ctx='form') {
    return `<div class="row"><label>分組方式 <select data-cm-bind="groupMode" data-ctx="${ctx}"><option value="count" ${f.groupMode==='count'?'selected':''}>分成幾組</option><option value="size" ${f.groupMode==='size'?'selected':''}>每組最多幾人</option></select></label><input aria-label="分組數值" type="number" min="1" max="120" data-cm-bind="groupValue" data-ctx="${ctx}" value="${f.groupValue}" style="width:85px"><button class="btn" data-cm="auto" data-ctx="${ctx}">依座號平均分組</button><button class="btn" data-cm="random" data-ctx="${ctx}">隨機分組</button></div>${CM.board(f,ctx)}`;
  },
  /* 第 5 步：先依年級／雙語篩選課程，再選第幾節。課程卡上可以改名稱（存在資料庫，所有裝置共用）。 */
  courseStep(f) {
    if(f.cgrade===undefined) f.cgrade=String(f.grade||'');
    const list=coursesFor({grade:f.cgrade,bilingual:f.cbi}), cur=courseOfLesson(f.lesson);
    const gradeBtn=(v,label)=>`<button data-cm="cgrade" data-v="${v}" aria-pressed="${String(f.cgrade)===String(v)}">${label}</button>`;
    let h=`<div class="row course-filter"><div class="pillset" role="group" aria-label="年級">${gradeBtn('', '全部年級')}${[7,8,9].map(n=>gradeBtn(n,GRADE_ZH[n])).join('')}</div><button class="btn ghost sm" data-cm="cbi" aria-pressed="${!!f.cbi}">${f.cbi?'✓ ':''}只看雙語課</button></div>`;
    h+=list.length?`<div class="course-list">${list.map(c=>{
      const on=cur&&cur.id===c.id, editing=CM.renaming===c.id;
      return `<article class="course-card${on?' on':''}"><button class="course-pick" data-cm="course" data-id="${c.id}" aria-pressed="${on}"><b>${esc(courseTitle(c))}</b><span class="small">${esc(c.publisher)}・${esc(GRADE_ZH[c.grade]||'')}${c.unit?'・'+esc(c.unit):''}・${c.lessons.length} 節</span>${c.bilingual?'<span class="tag bi">雙語</span>':''}${COURSE_NAMES[c.id]?`<span class="small muted">原名：${esc(c.title)}</span>`:''}</button>${editing?`<div class="row course-rename"><input maxlength="40" data-cm-bind="renameText" data-ctx="rename" value="${esc(CM.renameText||'')}" aria-label="新的課程名稱"><button class="btn sm primary" data-cm="renamesave" data-id="${c.id}" ${dis(!CM.renamingBusy)}>儲存名稱</button>${COURSE_NAMES[c.id]?`<button class="btn sm" data-cm="renamereset" data-id="${c.id}" ${dis(!CM.renamingBusy)}>還原原名</button>`:''}<button class="btn sm ghost" data-cm="renamecancel">取消</button></div>`:`<button class="btn sm ghost" data-cm="rename" data-id="${c.id}">改名稱</button>`}</article>`;}).join('')}</div>`
      :`<p class="muted small">${f.cgrade?(f.cbi?'這個年級還沒有雙語課。':'這個年級還沒有課程。')+'按「全部年級」可以看所有課程。':'還沒有雙語課。'}</p>`;
    if(cur && list.some(c=>c.id===cur.id)) h+=`<p class="small muted" style="margin:10px 0 4px">選節次</p><div class="pillset" role="group" aria-label="選節次">${cur.lessons.map(n=>`<button data-act="flesson" data-v="${n}" aria-pressed="${f.lesson===n}">${esc(lessonInfo(n).title)}</button>`).join('')}</div>${f.suggested && f.suggested.lesson===f.lesson?`<p class="small muted">上次上到${esc(lessonName(f.suggested.after))}，先幫你選好下一節。要換直接點別節。</p>`:''}`;
    return h;
  },
  async rename(id,name) {
    if(CM.renamingBusy) return; CM.renamingBusy=true; render(true);
    try {
      const r=await rpc('lesson_course_names',{p_token:T.token,p_id:id,p_name:name});
      if(r?.ok){ setCourseNames(r.names); CM.renaming=null; toast(name?'課程名稱已更新。':'已還原成原本的名稱。'); }
      else toast(r?.error==='TOO_LONG'?'名稱最多 40 個字。':'沒有成功，請稍後再試。');
    } finally { CM.renamingBusy=false; render(true); }
  },
  view(f) {
    if (CM.launching) return '<p role="status">正在儲存班級並準備開課…</p>';
    const names=['七','八','九'];
    return `<h2>${f.id?'班級設定與開課':'建立班級'}</h2><section class="t-sec"><h3>1. 選班級</h3><div class="row"><label>年級<select data-cm-bind="grade">${[7,8,9].map(n=>`<option value="${n}" ${+f.grade===n?'selected':''}>${names[n-7]}年級</option>`).join('')}</select></label><label>班級<select data-cm-bind="classNo">${Array.from({length:40},(_,i)=>i+1).map(n=>`<option value="${n}" ${+f.classNo===n?'selected':''}>${n} 班</option>`).join('')}</select></label></div><label class="lab" for="cm-label">顯示名稱（可自訂）</label><input id="cm-label" maxlength="80" data-cm-bind="label" value="${esc(f.label)}"><p class="small muted">班級 QR Code 自動建立，不需要輸入網址或代號。</p></section>
    <section class="t-sec"><h3>2. 實際座號名單｜${f.roster.length} 人</h3><div class="row"><label>最大座號 <input type="number" min="1" max="120" data-cm-bind="maxSeat" value="${f.maxSeat}" style="width:85px"></label><button class="btn" data-cm="range">調整座號範圍</button><button class="btn ghost" data-cm="allseats">全選 1～${f.maxSeat}</button></div><p class="small muted">點掉沒有人的座號，例如 4、6 號。灰色表示班上沒有這個座號。今天誰缺席，開課後在「登入」頁點座號就能改。</p><div class="roster-grid" role="group" aria-label="班上有的座號">${Array.from({length:Math.min(120,Math.max(...f.roster,Number(f.maxSeat)||1))},(_,i)=>i+1).map(n=>`<button data-cm="roster" data-seat="${n}" aria-pressed="${f.roster.includes(n)}">${n}</button>`).join('')}</div><details class="box"><summary>從 Excel 貼上座號欄</summary><textarea data-cm-bind="importText" aria-label="從 Excel 貼上座號欄" placeholder="只貼座號，例如：1、2、3、5、7……">${esc(f.importText)}</textarea><button class="btn" data-cm="import">套用這份名單</button></details></section>
    <section class="t-sec"><h3>3. 分組與微調</h3>${f.id?`<button class="btn ghost" data-cm="reuse">沿用已儲存分組</button>`:''}${CM.grouping(f)}</section>
    <section class="t-sec"><h3>4. 選課程與節次，儲存或直接開課</h3>${CM.courseStep(f)}${lessonInfo(f.lesson)?.importFrom?`<label class="lab">${esc(lessonInfo(f.lesson).importFrom.label)}<select data-cm-bind="from"><option value="">不帶入</option>${CM.importable(f).map(s=>`<option value="${s.id}" ${f.from===s.id?'selected':''}>${esc(s.label)} · ${new Date(s.created_at).toLocaleDateString('zh-TW')}</option>`).join('')}</select></label>`:''}${lessonCh(f.lesson)===2?`<label class="lab">帶入第 1 節的產品<select data-cm-bind="from"><option value="">不帶入</option>${T.sessions.filter(s=>lessonCh(s.lesson)===1 && CM.sameClass(s,f)).map(s=>`<option value="${s.id}" ${f.from===s.id?'selected':''}>${esc(s.label)}${lessonV2(s.lesson)?'（新版）':''} · ${new Date(s.created_at).toLocaleDateString('zh-TW')}</option>`).join('')}</select></label><p class="small muted">只帶入組員相同、已送出的產品；組號不同會自動對應，有人請假也算同一組。</p>`:''}${f.error?`<div class="banner bad">${esc(f.error)}</div>`:''}<p class="small muted">儲存會保留完整班級名單與分組。PDF 一張 A4 六張，附裁切線，可重複使用。</p><div class="row"><button class="btn" data-cm="save" ${dis(!CM.saving && !CM.launching)}>儲存班級名單與分組</button><button class="btn" data-cm="saveqr" ${dis(!CM.saving && !CM.launching)}>儲存並產生 QR 桌卡 PDF</button><button class="btn primary" data-cm="create" ${dis(!CM.saving && !CM.launching)}>儲存並開始上課</button><button class="btn ghost" data-act="cancelform">取消</button></div></section>`;
  },
  /* 開課時從來源那一堂帶進來的內容（第 1 節的產品、課程設定的 importFrom）。
     source、responses：來源那一堂和它的作答；map：新一堂實際出席的分組；fullMap：含缺席的完整分組；cls：新一堂的班級（profileId、classKey）。
     回傳 { state：要併進新課堂狀態的欄位, skipped：帶不到產品的組別 }；來源對不上時回傳 { error } */
  carry(lesson,source,responses,map,fullMap,cls) {
    const out={state:{},skipped:[]}, imp=lessonInfo(lesson)?.importFrom;
    if(lessonCh(lesson)===2) {
      if(!source?.groups || lessonCh(source.lesson)!==1 || !(source.state?.profileId===cls.profileId || source.state?.classKey===cls.classKey))
        return {error:'無法確認第 1 節的班級與分組，請重新選擇來源或改選「不帶入」。'};
      // 先比完整名單（有人請假也對得上），對不上再比兩堂實際出席的人
      const from={}, seats=groupSeats(map);
      [[source.groups,map],[fullGroups(source),fullMap]].forEach(([a,b])=>lessonTeams(a,b).forEach(({groups:g})=>{if(g[1]&&g[2])from[g[2]]=g[1];}));
      out.state.products={};
      Object.keys(seats).map(Number).forEach(g=>{
        const row=from[g] && responses.find(x=>x.page==='1-8' && x.owner==='g'+from[g]);
        const product=productText(row?.sent?.product);
        if(product) out.state.products[g]=product; else out.skipped.push(g);
      });
    }
    if(imp) {
      /* imp.all（獨立研究）：把上一堂帶著的舊資料和上一堂每一頁的小組作答都帶過來，存成 state[key][組別][頁面代號] */
      if(imp.all){ const old=source?.state?.[imp.key]; const all=out.state[imp.key]=old&&typeof old==='object'?JSON.parse(JSON.stringify(old)):{};
        responses.filter(x=>x.owner[0]==='g').forEach(x=>{const d=x.sent||x.data;if(d&&JSON.stringify(d)!=='{}')(all[x.owner.slice(1)]=all[x.owner.slice(1)]||{})[x.page]=d;}); }
      else { const one=out.state[imp.key]={};responses.filter(x=>x.page===imp.page && x.owner[0]==='g').forEach(x=>{const d=x.sent||x.data;if(d&&JSON.stringify(d)!=='{}')one[x.owner.slice(1)]=d;}); }
    }
    return out;
  },
  /* 建立一堂課並把班級 QR Code 接過去。班級清單的開課和「接著上下一節」共用這一份。
     o：lesson、label、map（出席的分組）、fullMap（完整分組）、roster、absent、classKey、profileId、from（要帶入的來源課堂）、
        more（另外要放進狀態的欄位）、quiet（帶不到產品時不再跳視窗問，呼叫的人已經先告知）。
     回傳 { id, code }；失敗回傳 { error }；老師在視窗按取消回傳 { cancelled:true } */
  async start(o) {
    // draftId：這堂課的唯一代號，學生平板的草稿靠它分辨是不是同一堂（四碼代碼會重複使用）
    const roles=buildRoles(o.map,o.lesson), state=Object.assign({draftId:uid(),page:lessonInfo(o.lesson).pages[0].id,pages:{},classKey:o.classKey,profileId:o.profileId,roster:[...o.roster],absent:[...o.absent],baseGroups:{...o.fullMap}},o.more||{});
    const ch2=lessonCh(o.lesson)===2;
    if(o.from && (ch2 || lessonInfo(o.lesson)?.importFrom)) {
      const r=await rpc('lesson_teacher_poll',{p_token:T.token,p_id:o.from,p_with_private:false});
      if(!r?.ok) return {error:ch2?'無法讀取第 1 節產品，請稍後再試或改選「不帶入」。':'無法讀取上一節的資料，請稍後再試或改選「不帶入」。'};
      const c=CM.carry(o.lesson,r.session,r.responses||[],o.map,o.fullMap,o);
      if(c.error) return {error:c.error};
      if(c.skipped.length && !o.quiet && !confirm('第 '+c.skipped.join('、')+' 組的組員有變動或沒有已送出的產品。這些組別將不帶入產品，仍要開課嗎？')) return {cancelled:true};
      Object.assign(state,c.state);
    }
    const r=await rpc('lesson_create',{p_token:T.token,p_lesson:o.lesson,p_label:o.label,p_seats:Object.keys(o.map).length,p_groups:o.map,p_reps:roles.reps,p_ai:roles.ai,p_state:state});
    if(!r?.ok) return {error:'建立課堂失敗，班級名單已保存，請再試一次。'};
    // 開新課：這班的固定學生網址（桌卡 QR code）直接改接到新課
    await rpc('lesson_teacher_live',{p_token:T.token,p_id:r.id,p_mode:'force'});
    CM.remember(o.profileId,o.lesson,r.id);
    return {id:r.id,code:r.code};
  },
  /* 接著上下一節（規劃見 docs/next-period-plan.md）：用 id 那一堂現在的分組、出缺席開同一門課的下一節，
     在上一節留下 state.nextSession（投影和其他裝置靠它跳過去），再把上一節結束。
     回傳 { id, lesson }；上一節已經接過了回傳 { id, lesson, existed:true }；失敗回傳 { error }。
     成功後停在「準備開課」（CM.launching）直到換頁，避免再按一次多開一堂。 */
  /* 上一節留的「下一節」記號還算不算數：那一堂還在回傳記號；已從清單移除（或不存在）回傳 null；一時讀不到回傳 { error } */
  /* 這一堂是不是今天開的（看這台裝置的日期） */
  sameDay(s) { return !s?.created_at || new Date(s.created_at).toDateString()===new Date().toDateString(); },
  async nextAlive(st) {
    const m=st&&st.nextSession; if(!m?.id) return null;
    const r=await rpc('lesson_teacher_poll',{p_token:T.token,p_id:m.id,p_with_private:false});
    if(r?.ok && r.session) return r.session.archived || r.session.state?.archived ? null : m;
    return r?.error==='NO_SESSION' ? null : {error:'讀不到下一節的資料，請再試一次。'};
  },
  async nextPeriod(id, opt) {
    if(CM.launching || CM.saving) return {busy:true};
    CM.launching=true; let done=false;
    try {
      const r=await rpc('lesson_teacher_poll',{p_token:T.token,p_id:id,p_with_private:false});
      if(!r?.ok || !r.session) return {error:'讀不到這一節的資料，請再試一次。'};
      const s=r.session, st=s.state||{}, n=nextLessonOf(s.lesson);
      // 已經接過：直接去那一堂。那一堂被移除了（按錯重來）就當作沒接過，重新開
      const had=await CM.nextAlive(st);
      if(had?.error) return had;
      if(had) { done=true; return {id:had.id,lesson:had.lesson,existed:true}; }
      if(n===null || !st.classKey || !s.groups || !Object.keys(s.groups).length) return {error:'這一節沒有可以接著上的下一節。'};
      // 完整分組：出席的人用這一節現在的組別（含上課中調整過的），缺席的人留在原本那一組
      const fullMap=Object.assign({},st.baseGroups||{},s.groups), ids=groupIds(s.groups);
      // 上課中重新分過組、缺席的人原本的組已經不在：改放到人最少的組（和 attendanceChange 同一套規則），晚到才不會自己一組
      if(fullGroups(s)!==st.baseGroups) Object.keys(fullMap).filter(x=>!ids.includes(+fullMap[x])).forEach(x=>{
        const G=groupSeats(fullMap); fullMap[x]=[...ids].sort((a,b)=>G[a].length-G[b].length||a-b)[0];
      });
      const roster=(Array.isArray(st.roster)&&st.roster.length?st.roster:Object.keys(fullMap)).map(Number).sort((a,b)=>a-b);
      // 上一節是今天上的才沿用缺席；隔天、隔週接著上，先當全員出席（和從班級清單開課一樣），不然上週請假的人這週進不來
      const map=CM.sameDay(s) ? {...s.groups} : Object.fromEntries(roster.filter(x=>fullMap[x]).map(x=>[x,+fullMap[x]]));
      const out=await CM.start({lesson:n,label:s.class_label,map,fullMap,roster,absent:roster.filter(x=>!map[x]),classKey:st.classKey,profileId:st.profileId,from:opt&&opt.plain?'':id,quiet:true,more:{prevSession:id}});
      // canPlain：上一節的內容帶不過來，可以改成不帶入直接開（opt.plain）
      if(!out.id) return out.error?{error:out.error.replace('班級名單已保存，','').replace(/，請(稍後再試|重新選擇來源)或改選「不帶入」/,''),canPlain:!/建立課堂失敗/.test(out.error)}:out;
      // 先留記號、再結束上一節：順序反過來，投影會先看到「已結束」而不知道要跳去哪
      const wait=ms=>new Promise(r=>setTimeout(r,ms));
      let cur=s, marked=false, closed=false;
      for(let i=0;i<3 && !marked;i++) {
        const u=await rpc('lesson_teacher_update',{p_token:T.token,p_id:id,p_rev:cur.rev,p_state:Object.assign({},cur.state||{},{nextSession:{id:out.id,lesson:n}})});
        if(u?.ok) { marked=true; break; }
        const again=await rpc('lesson_teacher_poll',{p_token:T.token,p_id:id,p_with_private:false});
        if(!again?.ok || !again.session) { await wait(600); continue; } // 剛好斷線：等一下再試，不要直接放棄
        cur=again.session;
        // 另一台裝置剛好也按了、而且先留了記號：收掉自己剛開的這一堂，改去對方那一堂，不要一班開兩堂
        const other=cur.state?.nextSession?.id!==out.id ? await CM.nextAlive(cur.state) : null;
        if(other && !other.error) {
          await rpc('lesson_teacher_archive',{p_token:T.token,p_id:out.id});
          await rpc('lesson_teacher_live',{p_token:T.token,p_id:other.id,p_mode:'force'});
          done=true; return {id:other.id,lesson:other.lesson,existed:true};
        }
      }
      for(let i=0;i<3 && !closed;i++) { closed=!!(await rpc('lesson_teacher_close',{p_token:T.token,p_id:id,p_active:false}))?.ok; if(!closed) await wait(600); }
      // 新的一節已經開好；上一節沒收乾淨就告訴老師要自己補哪一步
      const warn=!closed ? '新的一節開好了，但上一節沒有結束成功（網路不穩）。請回上一節的「登入」分頁按「結束這堂課」，投影也請重新開。'
        : !marked ? '新的一節開好了，但投影不會自己跳過去（網路不穩），請重新開投影。' : '';
      done=true; return warn ? {id:out.id,code:out.code,lesson:n,warn} : {id:out.id,code:out.code,lesson:n};
    } finally { if(!done) CM.launching=false; }
  },
  async create(form) {
    if (CM.launching || CM.saving) return;
    CM.launching = true; let leaving = false;
    // 讀取上節課可能耗時，整次開課沿用按下按鈕當下的設定。
    const f = {...form, roster:[...form.roster], absent:[...form.absent], map:{...form.map}};
    try {
      const c=await CM.save(f); if(!c) return;
      const r=await CM.start({lesson:f.lesson,label:f.label,map:CM.activeMap(f),fullMap:f.map,roster:f.roster,absent:f.absent,classKey:c.class_key,profileId:c.id,from:f.from});
      if(!r.id) { if(r.error) f.error=r.error; return; }
      leaving=true; location.href='?s='+encodeURIComponent(r.id);
    } finally {
      Object.assign(form, {id:f.id, rev:f.rev, classKey:f.classKey, error:f.error});
      // 開課成功就停在「準備開課」直到換頁，避免換頁前又按一次，多開一堂
      if(!leaving) { CM.launching=false; render(true); }
    }
  },
  beginSessionEdit() {
    const f=CM.form({id:null,roster:Object.keys(groupsMap()).map(Number),groups:groupsMap(),label:T.session.class_label});
    CM.sessionEdit=f;render(true);
  },
  async saveSession() {
    const f=CM.sessionEdit, err=CM.validate(f);if(err){toast(err);return;}
    // 調整分組時，別的裝置改了出缺席：不能用舊名單蓋回去
    if([...f.roster].sort((a,b)=>a-b).join()!==sessionSeatNumbers(T.session).join()){CM.sessionEdit=null;render(true);toast('出席名單剛剛有變動，請重新調整分組。');return;}
    const roles=buildRoles(f.map,T.session.lesson);
    const r=await rpc('lesson_teacher_update',{p_token:T.token,p_id:T.sid,p_rev:T.session.rev,p_state:null,p_groups:f.map,p_reps:roles.reps,p_ai:roles.ai});
    if(r?.ok){CM.sessionEdit=null;await refresh();toast('已更新這堂課的分組與代表。');}else toast('更新失敗或課堂已變更，請重新整理後再試。');
  }
};

document.addEventListener('click', async e=>{
  const t=e.target.closest('[data-cm]');if(!t || t.disabled)return;
  const act=t.dataset.cm,ctx=t.dataset.ctx||'form',f=ctx==='session'?CM.sessionEdit:T.form,n=+t.dataset.seat;
  if(act==='new'){CM.open();return;}if(act==='open'){CM.open(t.dataset.id);return;}
  if(act==='qr'){const c=CM.classes.find(c=>c.id===t.dataset.id);if(c)QRDesk.open(c);return;}
  if(act==='archive'||act==='restore'){
    if(act==='archive'&&t.dataset.confirm!=='1'){t.dataset.confirm='1';t.textContent='確定移除？';setTimeout(()=>{t.dataset.confirm='';t.textContent='移除';},3000);return;}
    t.disabled=true;
    const r=await rpc('lesson_class_archive',{p_token:T.token,p_id:t.dataset.id,p_archived:act==='archive'});
    if(r?.ok){CM.classes=CM.classes.map(c=>c.id===r.profile.id?r.profile:c);render(true);toast(act==='archive'?'已移除班級；資料都還在，可以從「已移除的班級」還原。':'已還原班級。');}
    else{t.disabled=false;toast('沒有成功，請再按一次。');}
    return;}
  if(act==='sessionedit'){CM.beginSessionEdit();return;}if(act==='sessionsave'){await CM.saveSession();return;}
  if(act==='sessioncancel'){CM.sessionEdit=null;render(true);return;}
  if(act==='rename'){const c=courseById(t.dataset.id);CM.renaming=t.dataset.id;CM.renameText=courseTitle(c);render(true);return;}
  if(act==='renamecancel'){CM.renaming=null;render(true);return;}
  if(act==='renamesave'){const v=(CM.renameText||'').trim();if(!v){toast('請輸入課程名稱。');return;}const c=courseById(t.dataset.id);await CM.rename(t.dataset.id,v===c.title?null:v);return;}
  if(act==='renamereset'){await CM.rename(t.dataset.id,null);return;}
  if(!f)return;
  switch(act){
    case 'cgrade': f.cgrade=t.dataset.v; break;
    case 'cbi': f.cbi=!f.cbi; break;
    case 'course': {const c=courseById(t.dataset.id);if(c&&!c.lessons.includes(f.lesson)){f.lesson=c.lessons[0];if(f.id)f.from=CM.defaultFrom(f);}break;}
    case 'range':case 'allseats':{const max=Number(f.maxSeat);if(!Number.isInteger(max)||max<1||max>120){f.error='最大座號須為 1～120。';break;}const old=Math.max(...f.roster,0);f.roster=act==='allseats'?Array.from({length:max},(_,i)=>i+1):[...f.roster.filter(n=>n<=max),...Array.from({length:Math.max(0,max-old)},(_,i)=>old+i+1)];f.absent=f.absent.filter(n=>f.roster.includes(n));f.map=Object.fromEntries(f.roster.map(n=>[n,f.map[n]||1]));break;}
    case 'roster': if(f.roster.includes(n)){f.roster=f.roster.filter(x=>x!==n);delete f.map[n];f.absent=f.absent.filter(x=>x!==n);}else{f.roster.push(n);f.roster.sort((a,b)=>a-b);f.map[n]=1;}break;
    case 'import':try{f.roster=CM.parseSeats(f.importText);f.maxSeat=Math.max(...f.roster);f.absent=[];CM.auto(f);}catch(err){f.error=err.message;}break;
    case 'auto':case 'random': CM.auto(f,act==='random');break;
    case 'select':f.selected=f.selected===n?null:n;break;
    case 'move':if(f.selected && CM.present(f).includes(f.selected)){f.map[f.selected]=+t.dataset.g;f.selected=null;}break;
    case 'reuse':{const c=CM.classes.find(c=>c.id===f.id);if(c){f.map=Object.fromEntries(f.roster.map(n=>[n,c.groups[n]||1]));f.groupCount=Math.max(...Object.values(f.map),1);}break;}
    case 'save':if(await CM.save(f))toast('班級名單與分組已儲存。');return;
    case 'saveqr':{const c=await CM.save(f);if(c){QRDesk.open(c);await QRDesk.download(c);}return;}
    case 'create':await CM.create(f);return;
  }render(true);
});
document.addEventListener('input',e=>{
 const t=e.target,k=t.dataset.cmBind;if(!k)return;if(t.dataset.ctx==='rename'){CM.renameText=t.value;return;}const f=t.dataset.ctx==='session'?CM.sessionEdit:T.form;if(!f)return;f[k]=t.value;f.error='';
});
document.addEventListener('change',e=>{
 const t=e.target,k=t.dataset.cmBind;if(!k||t.dataset.ctx==='rename')return;const f=t.dataset.ctx==='session'?CM.sessionEdit:T.form;if(!f)return;f[k]=t.value;
 if(k==='grade'||k==='classNo')f.label=({7:'七',8:'八',9:'九'}[f.grade]||f.grade)+'年 '+f.classNo+' 班';
 render(true);
});
document.addEventListener('dragstart',e=>{const t=e.target.closest('[data-cm="select"]');if(!t)return;const f=t.dataset.ctx==='session'?CM.sessionEdit:T.form;if(!f)return;CM.dragging=true;f.selected=+t.dataset.seat;e.dataTransfer.setData('text/plain',t.dataset.seat);e.dataTransfer.effectAllowed='move';});
document.addEventListener('dragover',e=>{if(e.target.closest('[data-drop-group]'))e.preventDefault();});
document.addEventListener('dragend',()=>{CM.dragging=false;render(true);});
document.addEventListener('drop',e=>{CM.dragging=false;const target=e.target.closest('[data-drop-group]');if(!target)return;e.preventDefault();const f=target.dataset.ctx==='session'?CM.sessionEdit:T.form,n=+e.dataTransfer.getData('text/plain');if(f && CM.present(f).includes(n)){f.map[n]=+target.dataset.dropGroup;f.selected=null;render(true);}});
