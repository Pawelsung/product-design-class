/* iframe 只負責編輯、執行與自測。登入、作答權限和儲存全部由課堂處理。 */
(() => {
  let active;
  function closeLab() {
    if (!active) return;
    active.observer.disconnect();
    active.box.remove();
    active = null;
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
    const observer=new MutationObserver(()=>{if(!valid())closeLab()});
    active={p,api,frame,status,box,demo,notes,observer,valid};
    observer.observe(document.getElementById("app"),{childList:true,subtree:true});
    box.querySelector("button").onclick=closeLab;
    box.oncancel=closeLab;
    if(notes)frame.title="Karel 互動講義";
    frame.src=notes?"karel/notes.html?task="+p.task:"karel/index.html";
    document.body.appendChild(box);
    box.showModal();
    status.textContent=notes?"互動講義":demo?"教師示範，不送出":"課堂作答";
  }
  window.addEventListener("message",async e=>{
    const a=active;
    if(!a || e.origin!==location.origin || e.source!==a.frame.contentWindow || !a.valid())return;
    const {p,api,demo}=a, {kind,code,result}=e.data||{};
    if(a.notes){
      if(kind==="notesReady"&&!demo){
        const sent=api.server(p)?.sent;
        if(sent)e.source.postMessage({kind:"review",code:sent.code,result:sent.result},location.origin);
      }
      return;
    }
    if(kind==="ready"){
      a.frame.contentDocument.body.style.fontFamily=getComputedStyle(document.body).fontFamily;
      e.source.postMessage({kind:"init",demo,task:p.task,code:demo?undefined:api.val(p)?.code},location.origin);
      return;
    }
    if(a.sending)return;
    if(demo||!["draft","send"].includes(kind)||typeof code!=="string")return;
    const sent=kind==="send";
    const ack=(ok,message)=>{
      if(active!==a)return;
      a.status.textContent=message;
      a.frame.contentWindow.postMessage({kind:"ack",message,ok,sent},location.origin);
    };
    if(code.length>30000)return ack(false,"程式超過 30,000 字，尚未儲存");
    const value={code,result:sent?String(result||"").slice(0,60):""};
    api.setVal(p,null,value);
    if(!sent){api.queueDraft(p,null);a.status.textContent="草稿編輯中";return}
    a.sending=true;
    a.frame.contentWindow.postMessage({kind:"busy"},location.origin);
    a.status.textContent="正在送出…";
    try {
      await api.save(p,null,true);
      const row=api.server(p)?.sent;
      const ok=row?.code===code&&row?.result===value.result;
      ack(ok,ok?"已繳交 · "+value.result:"未確認送達，請回課堂檢查");
    } catch {ack(false,"未送達，請再試一次")}
    finally {a.sending=false}
  });
  async function fingerprint(r) {
    const data=new TextEncoder().encode(JSON.stringify([r.owner,r.sent_ms,r.sent.code]));
    const hash=await crypto.subtle.digest("SHA-256",data);
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  }
  const submitted=(p,api)=>api.people(p.id).filter(r=>!r.hidden&&typeof r.sent?.code==="string");
  // 結果是「通過數 / 地圖數 通過」；兩個數字一樣才算全部通過
  const passed=result=>{const m=/^(\d+) \/ (\d+) 通過/.exec(String(result||""));return !!m&&m[1]===m[2]&&+m[2]>0};
  const act=(op,title,extra="")=>'<button class="btn sm" data-act="tool" data-op="'+op+'" '+extra+'>'+title+'</button>';
  registerTool("karel",{
    answerable:true,
    student(p,api){
      const sent=api.server(p)?.sent;
      return '<section class="kl-page" data-kl-page="'+p.id+'"><p>'+esc(p.question)+'</p>'+
        act("notes",sent?"講義與我的程式":"先讀互動講義")+"　"+
        (api.isOpen(p)?act("start","開啟 Karel Lab"):'<p>目前未開放作答</p>')+
        (sent?'<p>已繳交 · '+esc(sent.result||"")+'</p>':"")+api.statusBox(p)+'</section>';
    },
    studentClick(p,el,api){if(el.dataset.op==="notes")return launch(p,api,false,true);if(el.dataset.op==="start"&&api.isOpen(p))launch(p,api,false)},
    dock(p,x){
      return act("notes","互動講義")+act("demo","示範程式")+(x.klHash?act("hide","收回投影"):"");
    },
    controls(p,x,api){
      const rows=submitted(p,api);
      // 一眼看到誰全部通過、誰還沒過、誰還沒交；細節再點開看程式
      const seat=r=>+r.owner.slice(1), list=a=>a.length?a.sort((m,n)=>m-n).join("、")+" 號":"";
      const pass=rows.filter(r=>passed(r.sent.result)).map(seat), fail=rows.filter(r=>!passed(r.sent.result)).map(seat);
      const done=new Set(rows.map(seat)), none=api.seats().map(Number).filter(n=>!done.has(n));
      return '<div class="t-sec kl-page" data-kl-page="'+p.id+'"><strong>程式檢閱 · '+rows.length+' 份</strong>'+
        '<p class="kl-sum"><span class="chip ok">全部通過 '+pass.length+' 人</span> '+esc(list(pass))+'<br><span class="chip warn">還沒通過 '+fail.length+' 人</span> '+esc(list(fail))+'<br><span class="chip">還沒交 '+none.length+' 人</span> '+esc(list(none))+'</p>'+
        '<p>投影前請確認程式與註解沒有個人資訊。成績來自學生自測。</p>'+
        rows.map((r,i)=>'<details><summary>'+(passed(r.sent.result)?"✓ ":"")+esc(r.owner.slice(1))+' 號 · '+esc(r.sent.result||"")+'</summary><pre>'+esc(r.sent.code)+'</pre>'+
          act("share","匿名投影此版本",'data-index="'+i+'"')+'</details>').join("")+'</div>';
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
        (x.klHash?'<div id="kl-preview" data-hash="'+esc(x.klHash)+'" data-versions="'+versions+'">核對作品版本中…</div>':'<p>'+esc(p.question)+'</p>')+
        '<p>已繳交 '+rows.length+' / '+api.seats().length+'　'+act("notes","互動講義")+act("demo","開啟示範")+'</p></section>';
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
    summary(p,data){return String(data?.result||"未測試")},
    demo(){return {code:"def main():\n    move()",result:"示範作答"}},
    css:'.kl-sum{line-height:2}.kl-page pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:45vh;overflow:auto;text-align:left}.kl-dialog{width:98vw;max-width:98vw;height:96vh;max-height:96vh;border:0;padding:0;border-radius:14px;background:#faf9f4;color:inherit}.kl-dialog::backdrop{background:#10251daa}.kl-dialog>div{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 12px;height:52px}.kl-dialog iframe{display:block;border:0;width:100%;height:calc(100% - 52px)}.kl-dialog span{font-size:.85rem}'
  });
})();
