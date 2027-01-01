/* iframe 只負責編輯、執行與自測。登入、作答權限和儲存全部由課堂處理。
   一頁的作答是一包資料：{code, result, at, draft, extra: {c1: {code, result, at, draft}, c2: {…}}}
   最外層是基本題（舊資料 {code, result} 就是它），extra 是挑戰題；那一頁寫了 challenges（幾題，最多 4）才有。每一題：
     code、result、at ＝已繳交的程式、自測結果、繳交時間（at 是毫秒）
     draft            ＝繳交之後又改、還沒再交的程式；和已繳交的一樣就不存
     還沒交過的題目只有 {code: 草稿, result: ""}，沒有 at
   存草稿和繳交都是整包送出、整包覆蓋，所以每次都拿「平台上已繳交的那一包」重新組，只換掉這次動到的那一題（pack）。
   誰交了、過了沒、能不能開下一題，一律只看已繳交的那一包（sentOf）。 */
(() => {
  let active;
  const NAME={base:"基本題",c1:"挑戰一",c2:"挑戰二",c3:"挑戰三",c4:"挑戰四"};
  const ids=p=>["base","c1","c2","c3","c4"].slice(0,1+Math.max(0,Math.min(4,Math.floor(+p.challenges||0))));
  const slot=(v,id)=>(id==="base"?v:v?.extra?.[id])||null;
  // 已繳交的版本（傳進來的要是已繳交的那一包）。舊資料只有基本題，沒有 at。
  const sentOf=(v,id)=>{const s=slot(v,id);return s&&typeof s.code==="string"&&(id==="base"||s.at!=null)?s:null};
  // 編輯中的程式（傳進來的是草稿那一包）
  const draftOf=(v,id)=>{const s=slot(v,id);return typeof s?.draft==="string"?s.draft:typeof s?.code==="string"?s.code:undefined};
  // 結果是「通過數 / 地圖數 通過」；兩個數字一樣才算全部通過
  const counts=result=>/^(\d+) \/ (\d+) 通過/.exec(String(result||""));
  const passed=result=>{const m=counts(result);return !!m&&m[1]===m[2]&&+m[2]>0};
  // 前一題已繳交而且全部通過，這一題才開
  const unlocked=(p,sent,id)=>{const list=ids(p),i=list.indexOf(id);return i===0||(i>0&&passed(sentOf(sent,list[i-1])?.result))};
  // 重新組一包：row 是平台上的那一列（已繳交的看 row.sent），cur 是目前的草稿，change 是這次動到的那一題。
  function pack(p,row,cur,change){
    const out={};
    for(const id of ids(p)){
      const old=sentOf(row?.sent,id);
      let part=old?{code:old.code,result:String(old.result||"")}:null, draft=draftOf(cur,id);
      // 舊資料沒有 at：要繳交別題時補上原本的繳交時間，匿名投影認的版本才不會變
      const at=old?old.at??(change.send?row.sent_ms:null):null;
      if(at!=null)part.at=at;
      if(id===change.id){
        draft=change.code;
        if(change.send)part={code:change.code,result:change.result,at:change.at};
      }
      if(part&&typeof draft==="string"&&draft!==part.code)part.draft=draft;
      if(!part&&typeof draft==="string")part={code:draft,result:""};
      if(!part)continue;
      if(id==="base")Object.assign(out,part);else (out.extra||(out.extra={}))[id]=part;
    }
    return out;
  }
  // Lab 傳來草稿或繳交：回傳 {error} 或 {id, value, result}。資料庫一次最多收 65,536 位元組，留一點空間。
  function receive(p,row,cur,msg,now){
    const id=msg.id==null?"base":msg.id, send=msg.kind==="send";
    if(!ids(p).includes(id)||typeof msg.code!=="string")return null;
    if(msg.code.length>30000)return {id,error:"程式超過 30,000 字，尚未儲存"};
    if(send&&!unlocked(p,row?.sent,id))return {id,error:"要先繳交並通過前一題，這一題還不能繳交"};
    const result=send?String(msg.result||"").slice(0,60):"";
    const value=pack(p,row,cur,{id,code:msg.code,send,result,at:now});
    if(new TextEncoder().encode(JSON.stringify(value)).length>60000)return {id,error:(ids(p).length>1?"幾題的程式加起來太長":"程式太長")+"，尚未儲存"};
    return {id,value,result};
  }
  /* 老師示範寫的程式存在這台電腦（這個瀏覽器），每一題各存一份：關掉再開、換一堂課都還在。
     不放進課堂資料：學生的平板讀得到課堂資料，示範的答案會外流。存不進去（無痕視窗、空間滿）就照舊不存。 */
  const DEMO_KEY="kl-demo";
  const demoAll=()=>{try{const v=JSON.parse(localStorage.getItem(DEMO_KEY));return v&&typeof v==="object"?v:{}}catch{return {}}};
  const demoCode=(p,id)=>{const c=demoAll()[p.id+":"+id];return typeof c==="string"?c:undefined};
  function saveDemo(p,id,code){
    if(!ids(p).includes(id)||typeof code!=="string"||code.length>30000)return false;
    try{const v=demoAll();v[p.id+":"+id]=code;localStorage.setItem(DEMO_KEY,JSON.stringify(v));return true}catch{return false}
  }
  // 平板會先用存在本機的舊版 Lab，背景才換新；進到有 Karel 的課堂就先問一次，學生按「開啟」時多半已經是新版。
  const WEB=typeof fetch==="function"&&typeof location!=="undefined"&&/^https?:$/.test(location.protocol||"");
  if(WEB)fetch("karel/index.html").then(r=>r.text()).then(t=>{
    // Lab 的檔案都帶版本號（?v=），從它自己的網頁讀，新舊檔案不會混在一起
    const v=(t.match(/app\.js(\?v=[\d-]+)/)||[])[1]||"";
    for(const f of ["app.js","course.js","class.css","style.css","worker.js","engine.py","worlds.json"])fetch("karel/"+f+v).catch(()=>{});
  }).catch(()=>{});
  /* Lab 要用的大檔（Python 執行環境約 14 MB、程式編輯器）：學生還在登入、等開課、聽講解時先在背景抓進離線快取（sw.js），
     按「開啟 Karel Lab」時就不用全班同時現場下載。小的排前面，最大的排最後。
     - 等頁面閒下來才開始，一次只抓一個，不搶課堂自己的連線
     - 這台裝置的快取裡已經有的就跳過（sw.js 把 karel/pyodide、karel/codemirror 當成固定內容，存過不會再抓）
     - 沒有離線快取（本機預覽、sw.js 還沒接手）或開了省流量就不抓；抓不到就停，等學生真的開 Lab 時再照原本的方式載入
     - 只在課堂頁做。作業頁（hw.html）常是在家用手機開，可能只是看截止時間，不要先用掉他 14 MB 的行動網路 */
  const WARM=["codemirror/lib/codemirror.css","codemirror/mode/python/python.js","codemirror/lib/codemirror.js",
    "pyodide/pyodide.js","pyodide/pyodide-lock.json","pyodide/pyodide.asm.js","pyodide/python_stdlib.zip","pyodide/pyodide.asm.wasm"];
  async function warm(){
    for(const f of WARM){
      if(active&&!active.notes)return; // Lab 已經開了，它自己會抓，不要兩邊同時下載同一個檔
      try{
        const url=new URL("karel/"+f,location.href).href;
        if(await caches.match(url,{ignoreVary:true}))continue;
        const r=await fetch(url);
        if(!r.ok)return;
        await r.arrayBuffer(); // 等這一個抓完才抓下一個
      }catch{return}
    }
  }
  if(WEB&&!/\/hw(\.html)?$/.test(location.pathname||"")&&typeof caches!=="undefined"&&typeof navigator!=="undefined"&&navigator.serviceWorker&&!navigator.connection?.saveData){
    const sw=navigator.serviceWorker;
    const later=()=>typeof requestIdleCallback==="function"?requestIdleCallback(()=>{warm()},{timeout:10000}):setTimeout(warm,3000);
    if(sw.controller)later();else sw.addEventListener("controllerchange",later,{once:true});
  }
  // why==="auto"：不是學生自己關的（老師收件、換頁、重設），要說明原因。按「返回課堂」、按 Esc、換人登入都不提示。
  function closeLab(why) {
    if (!active) return;
    const a=active;
    a.observer.disconnect();
    a.box.remove();
    active = null;
    if(why==="auto")explain(a);
  }
  // Lab 寫的程式每改一次就交給課堂存草稿（停手約一秒後送出）。老師收件的那一刻還沒送出的最後幾個字不會再送，
  // 所以先比對平台上那一份和 Lab 最後交來的是不是一樣，一樣才說「已經存起來了」。
  function explain(a){
    const {p,api}=a;
    if(a.demo||typeof api.toast!=="function"||api.S?.phase!=="active"||api.S.seat!==a.seat)return;
    const here=!!document.querySelector('[data-kl-page="'+p.id+'"]');
    if(a.notes){if(!here)api.toast("老師換頁了，互動講義先關起來。");return}
    if(a.identity!==a.studentId())return api.toast("老師重設了作答，Karel Lab 先關起來。");
    const why=!here?"老師換頁了":!api.isOpen(p)?"老師已經收件":"";
    if(!why)return;
    const data=api.server(p)?.data;
    api.toast(why+(!a.last?"，Karel Lab 先關起來。":
      ids(p).every(id=>draftOf(a.last,id)===draftOf(data,id))?"。你寫的程式已經存起來了。":"。最後改的地方可能還沒存到，之前存好的還在。"));
  }
  toolLocal(closeLab);
  function launch(p,api,demo,notes=false) {
    closeLab();
    const box=document.createElement("dialog");
    box.className="kl-dialog";
    box.innerHTML='<div><strong>Karel Lab</strong><span role="status"></span><button class="btn sm ghost">返回課堂</button></div><iframe title="Karel 程式實驗室"></iframe>';
    const frame=box.querySelector("iframe"), status=box.querySelector("span");
    const valid=()=>document.querySelector('[data-kl-page="'+p.id+'"]') &&
      (demo ? api.T.session?.id===identity : api.S.phase==="active"&&(notes||api.isOpen(p))&&identity===studentId());
    const studentId=()=>JSON.stringify([api.S.seat,api.S.session?.state?.draftId,api.S.session?.state?.resetAt,api.ps(p).resetAt]);
    const identity=demo?api.T.session?.id:studentId();
    const observer=new MutationObserver(()=>{if(!valid())closeLab("auto")});
    active={p,api,frame,status,box,demo,notes,observer,valid,identity,studentId,seat:demo?null:api.S.seat};
    observer.observe(document.getElementById("app"),{childList:true,subtree:true});
    box.querySelector("button").onclick=()=>closeLab();
    box.oncancel=()=>closeLab();
    if(notes)frame.title="Karel 互動講義";
    frame.src=notes?"karel/notes.html?task="+p.task:"karel/index.html";
    document.body.appendChild(box);
    box.showModal();
    status.textContent=notes?"互動講義":demo?"教師示範，不送出。程式會存在這台電腦":"課堂作答";
  }
  window.addEventListener("message",async e=>{
    const a=active;
    if(!a || e.origin!==location.origin || e.source!==a.frame.contentWindow || !a.valid())return;
    const {p,api,demo}=a, {kind}=e.data||{};
    if(a.notes){
      if(kind==="notesReady"&&!demo){
        const sent=api.server(p)?.sent;
        if(sent)e.source.postMessage({kind:"review",code:sent.code,result:sent.result},location.origin);
      }
      return;
    }
    if(kind==="ready"){
      a.frame.contentDocument.body.style.fontFamily=getComputedStyle(document.body).fontFamily;
      const list=ids(p), cur=demo?null:api.val(p), row=demo?null:api.server(p);
      const codeOf=id=>demo?demoCode(p,id):draftOf(cur,id);
      const init={kind:"init",demo,task:p.task,code:codeOf("base")};
      // 有挑戰題的頁面才給 work：每一題的草稿和已繳交的結果，Lab 靠它決定哪幾題打開
      if(list.length>1)init.work=Object.fromEntries(list.map(id=>{const s=sentOf(row?.sent,id);return [id,{code:codeOf(id),sent:s?{code:s.code,result:String(s.result||"")}:null}]}));
      e.source.postMessage(init,location.origin);
      return;
    }
    if(a.sending)return;
    if(demo){
      if(kind!=="draft")return;
      const id=e.data.id==null?"base":e.data.id, ok=saveDemo(p,id,e.data.code);
      e.source.postMessage({kind:"ack",id,ok,sent:false,message:ok?"已存在這台電腦":"這台電腦存不進去"},location.origin);
      return;
    }
    if(!["draft","send"].includes(kind))return;
    const sent=kind==="send", got=receive(p,api.server(p),api.val(p),e.data,Date.now());
    if(!got)return;
    const {id,value}=got;
    const ack=(ok,message)=>{
      if(active!==a)return;
      a.status.textContent=message;
      a.frame.contentWindow.postMessage({kind:"ack",id,message,ok,sent},location.origin);
    };
    if(got.error)return ack(false,got.error);
    api.setVal(p,null,value);
    a.last=value;
    if(!sent){api.queueDraft(p,null);a.status.textContent="草稿編輯中";return}
    a.sending=true;
    a.frame.contentWindow.postMessage({kind:"busy"},location.origin);
    a.status.textContent="正在送出…";
    try {
      await api.save(p,null,true);
      const now=sentOf(api.server(p)?.sent,id);
      const ok=now?.code===e.data.code&&now?.result===got.result;
      ack(ok,ok?"已繳交 · "+(ids(p).length>1?NAME[id]+" ":"")+got.result:"未確認送達，請回課堂檢查");
    } catch {ack(false,"未送達，請再試一次")}
    finally {a.sending=false}
  });
  async function fingerprint(r) {
    // 之後再交挑戰題，基本題的 at 不會變，投影中的匿名作品才不會被當成「已更新」
    const data=new TextEncoder().encode(JSON.stringify([r.owner,r.sent.at??r.sent_ms,r.sent.code]));
    const hash=await crypto.subtle.digest("SHA-256",data);
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  }
  const submitted=(p,api)=>api.people(p.id).filter(r=>!r.hidden&&typeof r.sent?.code==="string");
  const seat=r=>+r.owner.slice(1);
  // 某一個挑戰題全部通過的座號
  const cleared=(rows,id)=>rows.filter(r=>passed(sentOf(r.sent,id)?.result)).map(seat).sort((m,n)=>m-n);
  // 今天的地圖：學生進 Lab 之前、實作時抬頭看投影，都看得到要做成什麼樣子
  const mapArt=p=>p.art&&typeof ART!=="undefined"&&ART[p.art]?'<div class="rsl-fig kl-map">'+ART[p.art]+'</div>':"";
  const act=(op,title,extra="")=>'<button class="btn sm" data-act="tool" data-op="'+op+'" '+extra+'>'+title+'</button>';
  /* 作業（一整份、一題一題開放）：上課時，平板替自己的座號拿回家用的連結和任務碼。老師一題都還沒開放就什麼都不顯示。
     登入頁和第 5–8 節的實作頁都看得到。 */
  const HW=toolLocal({at:0,r:null,show:false});
  const hwUrl=key=>new URL("hw.html",location.href).href.split(/[?#]/)[0]+"#k="+encodeURIComponent(key);
  const when=ms=>new Date(ms).toLocaleString("zh-TW",{month:"numeric",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",hour12:false});
  function hwAsk(api){
    // 拿不到（還沒開放、網路不穩）就隔一分鐘再問；拿到以後五分鐘更新一次進度
    if(typeof DEVICE==="undefined"||HW.busy||Date.now()-HW.at<(HW.r?.ok?300000:60000))return;
    HW.busy=true;HW.at=Date.now();
    const seat=api.S.seat;
    rpc("lesson_work_issue",{p_code:CODE,p_device:DEVICE,p_work:"karel-1"}).then(r=>{
      HW.busy=false;
      if(api.S.seat!==seat)return;   // 等回應時換人登入了，不能把前一位的連結給他
      const had=HW.r?.ok;
      if(r?.ok||["NOT_OPEN","NO_CLASS"].includes(r?.error))HW.r=r;
      if(had||HW.r?.ok)api.render(true);
    });
  }
  // QR Code 的程式只有老師頁預先載入，學生按了「回家接著寫」才下載
  function qrLib(){
    return typeof qrcode==="function"?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement("script");s.src="js/vendor/qrcode-1.4.4.min.js";s.onload=ok;s.onerror=()=>{s.remove();no()};document.head.appendChild(s)});
  }
  const hwQr=url=>{try{const q=qrcode(0,"M");q.addData(url);q.make();return q.createSvgTag({cellSize:6,margin:16,scalable:true})}catch(e){return ""}};
  function homework(api){
    hwAsk(api);
    const h=HW.r;
    if(!h?.ok)return "";
    const open=h.items.filter(x=>x.gate==="open"), left=open.filter(x=>x.state!=="pass"), due=left.map(x=>x.until).filter(Boolean).sort((a,b)=>a-b)[0];
    const say=!open.length?"現在沒有開放的題目。":!left.length?"開放的 "+open.length+" 題都通過了。":"開放 "+open.length+" 題，還有 "+left.length+" 題沒通過"+(due?"，最近的截止時間是 "+when(due):"")+"。";
    if(!HW.show)return '<div class="card kl-hw"><h2>Karel 作業一</h2><p>'+esc(say)+'</p><p>'+act("hw-show","回家接著寫")+'</p></div>';
    const qr=typeof qrcode==="function"?hwQr(hwUrl(h.key)):"";
    return '<div class="card kl-hw">'+(qr?'<div class="kl-hw-qr" role="img" aria-label="你的作業 QR Code">'+qr+'</div>':"")+
      '<div><h2>Karel 作業一・'+esc(h.seat)+' 號</h2><p>'+esc(say)+'</p><p>用手機掃 QR Code。用電腦的話，打開 <b>'+esc(new URL("hw.html",location.href).href.replace(/^https?:\/\//,"").split(/[?#]/)[0])+'</b>，輸入任務碼：</p>'+
      '<p class="kl-hw-code">'+esc(String(h.code).replace(/^(.{4})/,"$1 "))+'</p><p class="muted">把任務碼抄在聯絡簿上。這是你自己的，不要給別人。</p><p>'+act("hw-copy","複製連結")+"　"+act("hw-hide","收起來")+'</p></div></div>';
  }
  async function hwClick(op,api){
    if(op==="hw-copy"){try{await navigator.clipboard.writeText(hwUrl(HW.r.key));api.toast("已複製你的作業連結")}catch{api.toast("沒有複製成功，請掃 QR Code 或抄任務碼")}return}
    if(op==="hw-show"){await qrLib().catch(()=>{});HW.show=true;api.render(true)}
    if(op==="hw-hide"){HW.show=false;api.render(true)}
  }
  registerTool("karel",{
    answerable:true, homework, hwClick,
    student(p,api){
      const sent=api.server(p)?.sent, list=ids(p);
      let state=sent?'<p>已繳交 · '+esc(sent.result||"")+'</p>':"";
      if(list.length>1){
        // 每一題各自的結果；基本題過了，就提醒還有下一題可以做
        const done=list.filter(id=>sentOf(sent,id)), next=list.find(id=>!passed(sentOf(sent,id)?.result));
        state=(done.length?'<p>已繳交 · '+esc(done.map(id=>NAME[id]+" "+(sentOf(sent,id).result||"")).join("・"))+'</p>':"")+
          (!next?'<p>'+list.length+' 題都通過了！</p>':next!=="base"&&api.isOpen(p)?'<p>下一題是「'+NAME[next]+'」，進 Karel Lab 繼續挑戰。</p>':"");
      }
      return '<section class="kl-page" data-kl-page="'+p.id+'">'+mapArt(p)+'<p>'+esc(p.question)+'</p>'+
        act("notes",sent?"講義與我的程式":"先讀互動講義")+"　"+
        (api.isOpen(p)?act("start","開啟 Karel Lab"):'<p>目前未開放作答</p>')+
        state+api.statusBox(p)+(p.task>=4?homework(api):"")+'</section>';
    },
    studentClick(p,el,api){if(/^hw-/.test(el.dataset.op))return hwClick(el.dataset.op,api);if(el.dataset.op==="notes")return launch(p,api,false,true);if(el.dataset.op==="start"&&api.isOpen(p))launch(p,api,false)},
    dock(p,x){
      return act("notes","互動講義")+act("demo","示範程式")+(x.klHash?act("hide","收回投影"):"");
    },
    controls(p,x,api){
      const rows=submitted(p,api), extra=ids(p).slice(1);
      // 一眼看到誰全部通過、誰還沒過、誰還沒交；細節再點開看程式
      const list=a=>a.length?a.sort((m,n)=>m-n).join("、")+" 號":"";
      // 點開一個座號：基本題在最上面（匿名投影的是它），下面是他交過的挑戰題
      const more=r=>extra.map(id=>[id,sentOf(r.sent,id)]).filter(([,s])=>s);
      const pass=rows.filter(r=>passed(r.sent.result)).map(seat), fail=rows.filter(r=>!passed(r.sent.result)).map(seat);
      const done=new Set(rows.map(seat)), none=api.seats().map(Number).filter(n=>!done.has(n));
      const key=api.T?.session?.state?.classKey;
      return (p.task>=4&&key?'<div class="t-sec"><p>這一題也是 Karel 作業一的第 '+(p.task-3)+' 題，學生在家可以接著寫同一份程式。</p><div class="row"><a class="btn sm" target="_blank" rel="noopener" href="teacher.html?w='+encodeURIComponent(key)+'">開放與截止時間</a></div></div>':"")+
        '<div class="t-sec kl-page" data-kl-page="'+p.id+'"><strong>程式檢閱 · '+rows.length+' 份</strong>'+
        '<p class="kl-sum"><span class="chip ok">全部通過 '+pass.length+' 人</span> '+esc(list(pass))+'<br><span class="chip warn">還沒通過 '+fail.length+' 人</span> '+esc(list(fail))+'<br><span class="chip">還沒交 '+none.length+' 人</span> '+esc(list(none))+
        extra.map(id=>{const a=cleared(rows,id);return '<br><span class="chip ok">'+NAME[id]+'通過 '+a.length+' 人</span> '+esc(list(a))}).join("")+'</p>'+
        '<p>投影前請確認程式與註解沒有個人資訊。成績來自學生自測。</p>'+
        rows.map((r,i)=>'<details><summary>'+(passed(r.sent.result)?"✓ ":"")+esc(r.owner.slice(1))+' 號 · '+esc(r.sent.result||"")+
          more(r).map(([id,s])=>' · '+NAME[id]+(passed(s.result)?" ✓":" 未過")).join("")+'</summary>'+
          (extra.length?'<p class="kl-part"><strong>基本題</strong> · '+esc(r.sent.result||"")+'</p>':"")+'<pre>'+esc(r.sent.code)+'</pre>'+
          act("share","匿名投影此版本",'data-index="'+i+'"')+
          more(r).map(([id,s])=>'<p class="kl-part"><strong>'+NAME[id]+'</strong> · '+esc(s.result||"")+'</p><pre>'+esc(s.code)+'</pre>').join("")+'</details>').join("")+'</div>';
    },
    async teacherClick(p,el,api){
      const op=el.dataset.op;
      if(op==="notes")return launch(p,api,true,true);
      if(op==="demo"){launch(p,api,true);return}
      let hash;
      if(op==="share"){
        const row=submitted(p,api)[Number(el.dataset.index)];
        if(!row||row.sent.code!==el.closest("details").querySelector("pre").textContent)return api.toast("程式已更新，請重新檢閱");
        if(!confirm("已確認程式與註解不含個資，要匿名投影此版本嗎？"))return;
        hash=await fingerprint(row);
      }
      if(op==="share"||op==="hide")await api.patchState(s=>{
        const x=api.pg(s,p.id);
        if(op==="hide")delete x.klHash;else x.klHash=hash;
      });
    },
    screen(p,x,api){
      const rows=submitted(p,api);
      const versions=rows.map(r=>Number(r.sent_ms)).join("-");
      return '<section class="kl-page" data-kl-page="'+p.id+'">'+
        (x.klHash?'<div id="kl-preview" data-hash="'+esc(x.klHash)+'" data-versions="'+versions+'">核對作品版本中…</div>':mapArt(p)+'<p>'+esc(p.question)+'</p>')+
        '<p>已繳交 '+rows.length+' / '+api.seats().length+ids(p).slice(1).map(id=>'　'+NAME[id]+'通過 '+cleared(rows,id).length+' 人').join("")+'　'+act("notes","互動講義")+act("demo","開啟示範")+'</p></section>';
    },
    async screenMount(p,x,api){
      const panel=document.getElementById("kl-preview");
      if(!panel||!x.klHash)return;
      const rows=submitted(p,api);
      const hashes=await Promise.all(rows.map(fingerprint));
      if(!panel.isConnected||panel.dataset.hash!==x.klHash)return;
      const row=rows[hashes.indexOf(x.klHash)];
      panel.textContent=row?"匿名作品":"作品已更新或撤下，請重新檢閱。";
      if(row){
        const pre=document.createElement("pre");
        pre.textContent=row.sent.code;
        panel.appendChild(pre);
      }
    },
    summary(p,data){
      const base=String(data?.result||"未測試"), list=ids(p);
      return list.length<2?base:list.map(id=>NAME[id]+" "+(id==="base"?base:sentOf(data,id)?.result||"未繳交")).join("｜");
    },
    // 計分：基本題通過的地圖數（學生自測）。挑戰題只寫進備註；認不得的結果不計分。
    score(p,{data}){
      const m=counts(sentOf(data,"base")?.result), more=ids(p).slice(1);
      return m&&{got:+m[1],max:+m[2],note:more.length?"挑戰通過 "+more.filter(id=>passed(sentOf(data,id)?.result)).length+"/"+more.length:""};
    },
    // 模擬全班作答。有挑戰題的頁面讓每個座號做到不同的地方，控制台的通過名單才看得出樣子。
    demo(p,o){
      const code="def main():\n    move()", n=ids(p).length-1, seat=+o?.seat||0;
      if(!n||!seat)return {code,result:"示範作答"};
      const at=1, step=seat%(n+2), d={code,result:step?"1 / 1 通過":"0 / 1 通過",at};
      for(let i=1;i<step&&i<=n;i++)(d.extra||(d.extra={}))["c"+i]={code,result:"1 / 1 通過",at};
      return d;
    },
    ids, sentOf, draftOf, unlocked, pack, receive, demoCode, saveDemo,
    css:'.kl-hw{display:flex;gap:8px 20px;flex-wrap:wrap;align-items:center;margin-top:18px;text-align:left}.kl-hw>div:last-child{flex:1;min-width:240px}.kl-hw h2{margin:0;flex:1 0 100%}.kl-hw>p{margin:0}.kl-hw>p:nth-child(2){flex:1}.kl-hw-qr{width:190px;height:190px;flex:none;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--white)}.kl-hw-qr svg{width:100%;height:100%;display:block}.kl-hw-code{font-family:var(--mono);font-size:1.7rem;font-weight:700;letter-spacing:.12em;margin:6px 0}.kl-map{max-width:640px}.rs-mycode .rsl-code{max-height:40vh;overflow:auto}.kl-sum{line-height:2}.kl-part{margin:12px 0 4px}.kl-page pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:45vh;overflow:auto;text-align:left}.kl-dialog{width:98vw;max-width:98vw;height:96vh;max-height:96vh;border:0;padding:0;border-radius:14px;background:#faf9f4;color:inherit}.kl-dialog::backdrop{background:#10251daa}.kl-dialog>div{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 12px;height:52px}.kl-dialog iframe{display:block;border:0;width:100%;height:calc(100% - 52px)}.kl-dialog span{font-size:.85rem}'
  });
})();
