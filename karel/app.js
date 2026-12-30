const $=s=>document.querySelector(s),el=id=>document.getElementById(id)
const html=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icons=()=>document.querySelectorAll('[data-i]').forEach(i=>i.style.setProperty('--icon','url(./lucide-static/icons/'+i.dataset.i+'.svg)'))
icons()
const cm=CodeMirror(el('editor'),{mode:'python',lineNumbers:true,indentUnit:4,extraKeys:{Tab:c=>c.execCommand('insertSoftTab'),'Ctrl-Enter':()=>el('run').click(),'Cmd-Enter':()=>el('run').click()}})
let task=0,worlds=[],w,base,worker,ready=false,waiting=false,clock,timer,events=[],pos=0,done=null,highlight,playing=false
// Static classroom build uses the host's seat and draft protocol, never the standalone API.
const classroom=location.pathname.endsWith('/karel/index.html')
const storage=classroom?{}:window.localStorage
let receiving=false
// 題目分頁（基本題／挑戰題）：課堂平台開啟、而且這一節有挑戰題時才有。part 是目前這一題的代號，基本題是空字串。
let part='',items=null,freeAll=false,busy=false,pending=null,canCheck=0
// 正在看「完成的樣子」：地圖畫目標，不是 Karel 現在的位置
let aiming=false
// 作業的小步驟：記住同一份程式在每張地圖最近一次的結果，照它打勾；程式改過再跑，就重新算
let stepRuns=[],stepCode=null,stepTask=-1
// 這一頁的版本號（index.html 裡 app.js?v=…）。worker、engine.py、地圖檔都帶同一個，新舊檔案才不會混在一起
const version=(document.currentScript?.src.split('?')[1]||'')&&'?'+document.currentScript.src.split('?')[1]
let room=storage.room||'SC001',nick=storage.nick||'',student=storage.student||crypto.randomUUID()
storage.student=student
const params=new URLSearchParams(location.hash.slice(1))
if(!classroom&&params.has('teacher')){sessionStorage.token=params.get('teacher');history.replaceState(null,'',location.pathname)}
let state={work:[],tasks:[],teacher:false}
const key=()=>room+'_'+student+'_'+task+(part?'_'+part:'')
const studio={title:'自由練習',file:'Playground',goal:'從右側選擇地圖，試著預測每個動作的結果。這裡不計分，切換地圖會保留目前的程式。',hint:'試試 DoubleBeepers，先走到有點的位置，再思考如何將數量加倍。',code:'def main():\n    while front_is_clear():\n        move()\n'}
const label=()=>task===8?studio:part?lessons[task].extra.find(c=>c.id===part):lessons[task]
const needs=c=>!c?0:[].concat(c).some(k=>k.noVars)?3:[].concat(c).some(k=>k.maxLines)?2:1
// 有結果（通過或失敗）時捲到看得見：平板畫面矮，訊息會落在畫面底下
const msg=(text,cls='')=>{el('message').textContent=text;el('message').className=cls;if(cls)el('message').scrollIntoView({block:'nearest'})}
const button=(id,f)=>el(id).onclick=f
function nav(){
 el('profile').textContent=state.teacher?'師':nick.slice(0,1)||'學'
 el('roomName').textContent=room
 let count=0
 $('nav').innerHTML=lessons.map((l,i)=>{
 const ok=storage[room+'_'+student+'_'+i+'passed']
 if(ok)count++
 const assigned=state.tasks.some(a=>a.task===i)
 return ({0:'<h4>01　基本指令</h4>',2:'<h4>02　條件與迴圈</h4>',4:'<h4>03　作業挑戰</h4>'}[i]||'')+'<button data-id="'+i+'" class="'+(task===i?'active':'')+'"><em>0'+(i+1)+'</em>'+l.title+'<div class="gap"></div>'+(assigned?'<i data-i="flag"></i>':'')+(ok?'<i class="ok" data-i="circle-check"></i>':'')+'</button>'
 }).join('')
 el('progress').innerHTML='已完成 '+count+' / 8 個任務<progress value="'+count+'" max="8"></progress>'
 icons()
}
function steps(){
 const list=!part&&task!==8&&lessons[task].steps||[]
 el('steps').hidden=!list.length
 if(stepTask!==task){stepTask=task;stepRuns=[];stepCode=null}
 // 已經繳交、全部通過、程式也沒再改：每一步都算完成
 const sent=items?.base.sent,done=sent&&allPass(sent.result)&&sent.code===cm.getValue()
 el('steps').innerHTML=list.map(s=>{
  const ok=done||!!s.done(stepRuns)
  return '<li'+(ok?' class="ok"':'')+'><i'+(ok?' data-i="circle-check"':'')+'></i>'+s.text+(ok?'<span class="sr">（完成）</span>':'')+'</li>'
 }).join('')
 icons()
}
// 記下這次的結果：runs 是 [[第幾張地圖, 結果]…]
function track(code,runs){
 if(part||!lessons[task]?.steps)return
 if(stepCode!==code){stepCode=code;stepRuns=[]}
 for(const [i,r] of runs)stepRuns[i]=r
 steps()
}
$('nav').onclick=e=>{let b=e.target.closest('button');if(b)choose(+b.dataset.id)}
function choose(i){
 task=i;document.body.classList.remove('open')
 const l=label()
 if(i===8)studio.maps=Object.keys(raw).sort()
 el('studio').classList.toggle('active',i===8)
 for(let id of ['submit','test','aim'])el(id).style.display=i===8?'none':''
 
 el('title').textContent=l.title
 el('file').textContent=l.file+'.py'
 el('goal').textContent=l.goal
 el('chapter').textContent=(classroom?'第 '+(i+1)+' 節'+(i>3&&i<8?'　 /　作業一第 '+(i-3)+' 題':''):['第 1 講','第 2 講','作業一'][i<2?0:i<4?1:2]+'　 /　任務 0'+(i+1))
 if(i===8)el("chapter").textContent="地圖實驗室　 /　37 張地圖"
 if(part)el('chapter').textContent+='　 /　'+names[part]
 // 過關條件跟著地圖走：整題一份就每張都帶同一份，寫成陣列就是一張地圖一份（同一份程式每張各自判定）
 worlds=l.maps.map((n,j)=>Object.assign(parse(raw[n],n),l.check&&{check:Array.isArray(l.check)?l.check[j]:l.check}))
 el('map').innerHTML=worlds.map((m,j)=>'<option value="'+j+'">'+(i===8?m.name:'地圖 '+(j+1))+'　'+m.W+' × '+m.H+'</option>').join('')
 base=worlds[0];cm.setValue(storage[key()]??l.code);cm.clearHistory()
 reset();nav();steps();cm.refresh()
}
let raw
// 目標畫成一張地圖：終點沒有規定時不畫 Karel
function aimed(){
 const g=goalOf(task,base),[x,y,d]=g.end||[]
 return {...base,x,y,d:d||0,points:g.beepers}
}
function aim(on){
 aiming=on&&!!(task!==8&&goalOf(task,base))
 el('aim').setAttribute('aria-pressed',aiming);el('aim').textContent=aiming?'回到現在的地圖':'看完成的樣子'
 draw()
}
function draw(){
 let {W,H,x,y,d,walls,points,dead,bump,hit}=aiming?aimed():w
 // 座標的字：地圖越大、格子越小，字要跟著放大才看得清楚；超過 20 格的只寫 1、5、10…
 const n=Math.max(W,H),cell=Math.min(540/(W+1),255/(H+1.2)),fs=Math.max(.23,Math.min(1.3,11.5/cell)),gap=fs*1.25+.26
 let svg='<svg role="img" aria-label="Karel 地圖" viewBox="'+-gap+' -.13 '+(W+gap+.2)+' '+(H+gap+.2)+'"><rect width="'+W+'" height="'+H+'" rx=".06" fill="white" stroke="#8189a7" stroke-width=".045"/>'
 for(let j=1;j<W;j++)svg+='<path d="M'+j+' 0v'+H+'" stroke="#dfe2ed" stroke-width=".022"/>'
 for(let j=1;j<H;j++)svg+='<path d="M0 '+j+'h'+W+'" stroke="#dfe2ed" stroke-width=".022"/>'
 for(let j=1;j<=Math.max(W,H);j++){
 if(n>20&&j>1&&j%5)continue
 if(j<=W)svg+='<text x="'+(j-.5)+'" y="'+(H+.16+fs)+'" font-size="'+fs+'" fill="#858da7" text-anchor="middle">'+j+'</text>'
 if(j<=H)svg+='<text x="'+-gap/2+'" y="'+(H-j+.5+fs*.35)+'" font-size="'+fs+'" text-anchor="middle" fill="#858da7">'+j+'</text>'
 }
 for(let [a,b,k] of walls)svg+='<path d="M'+(a-k)+' '+(H-b)+(k?'h1':'v1')+'" stroke="#333851" stroke-linecap="round" stroke-width=".094"/>'
 // Karel 腳下的 Beeper 畫在那一格的右下角、疊在 Karel 上面，才不會被身體擋住
 let under=''
 for(let coord in points){
 const [a,b]=coord.split(',').map(Number),here=x===a&&y===b
 const one='<g transform="translate('+(a-.5+(here?.29:0))+' '+(H-b+.5+(here?.29:0))+') scale('+(here?.72:1)+')"><path d="M0 -.26L.25 0 0 .26 -.25 0Z" fill="#ffc451" stroke="#df881b" stroke-width=".04"/><text y=".07" font-weight="bold" font-size=".2" text-anchor="middle" fill="#764500">'+points[coord]+'</text></g>'
 if(here)under=one;else svg+=one
 }
 // 撞到的那道牆畫成紅色
 if(hit)svg+='<path d="'+hit+'" stroke="#e5484d" stroke-linecap="round" stroke-width=".13"/>'
 // bump：撞上去那一下往前衝的距離；dead：撞壞了，或跑完但沒達成目標（miss），身體反白、眼睛變成 ×
 const [dx,dy]=[[1,0],[0,1],[-1,0],[0,-1]][d],o=bump||0
 if(x)svg+='<g transform="translate('+(x-.5+dx*o)+' '+(H-y+.5-dy*o)+') rotate('+(-90*d)+')">'+(dead
  ?'<rect x="-.46" y="-.46" width=".92" height=".92" rx=".16" fill="#e5484d" opacity=".16"/><path d="M0 -.22V-.36" stroke="#333851" stroke-width=".045"/><circle cy="-.35" r=".058" fill="#fff" stroke="#333851" stroke-width=".025"/><rect x="-.34" y="-.22" width=".64" height=".51" rx=".15" fill="#fff" stroke="#333851" stroke-width=".035"/><rect x="-.24" y="-.125" width=".45" height=".26" rx=".09" fill="#fff" stroke="#333851" stroke-width=".025"/><path d="M-.145 -.045l.09 .09M-.055 -.045l-.09 .09M.039 -.045l.09 .09M.129 -.045l-.09 .09" stroke="#e5484d" stroke-width=".035" stroke-linecap="round"/><path d="M.345 -.114L.48 0 .345 .114Z" fill="#fff" stroke="#333851" stroke-width=".025"/>'
  :'<rect x="-.46" y="-.46" width=".92" height=".92" rx=".16" fill="#7655ed" opacity=".09"/><path d="M0 -.22V-.36" stroke="#5035af" stroke-width=".045"/><circle cy="-.35" r=".058" fill="#8b64fb"/><rect x="-.34" y="-.22" width=".64" height=".51" rx=".15" fill="#7051e5" stroke="#4c37ac" stroke-width=".025"/><rect x="-.24" y="-.125" width=".45" height=".26" rx=".09" fill="#292352"/><g fill="#fff"><circle cx="-.10" r=".045"/><circle cx=".084" r=".045"/></g><path d="M.345 -.114L.48 0 .345 .114Z" fill="#4d33b3"/>')+'</g>'+under+'</svg>'
 el('world').innerHTML=svg
 if(aiming){
  const end=goalOf(task,base).end
  el('coord').textContent='完成時　'+(end?'Karel 在 ('+x+', '+y+')　·　'+(end.length>2?'朝'+['東','北','西','南'][d]:'面向哪裡都可以')+(goalOf(task,base).also?'　·　停在 ('+goalOf(task,base).also.join(', ')+') 也可以':''):'Karel 停在哪裡都可以')
 }else el('coord').textContent='位置 ('+x+', '+y+')　·　朝'+['東','北','西','南'][d]+(dead?'　·　'+({miss:'還沒完成',code:'程式有錯'}[dead]||'撞壞了'):'')
 el('count').textContent=Object.values(points).reduce((a,b)=>a+b,0)+' 個'+(points[x+','+y]?'（腳下 '+points[x+','+y]+'）':'')
}
function mark(line){
 if(highlight)cm.removeLineClass(highlight,'background','current')
 if(line){highlight=cm.addLineClass(line-1,'background','current');cm.scrollIntoView({line:line-1,ch:0},35)}
}
// 程式沒成功：Karel 反白、眼睛變成 ×。撞牆的先往牆衝一下、牆變紅；kind 是 miss 表示跑完了但目標沒達成
function crash(kind){
 const {x,y,d,H}=w
 if(kind!=='wall'){w.dead={miss:'miss',error:'code'}[kind]||true;draw();return}
 w.hit=['M'+x+' '+(H-y)+'v1','M'+(x-1)+' '+(H-y)+'h1','M'+(x-1)+' '+(H-y)+'v1','M'+(x-1)+' '+(H-y+1)+'h1'][d]
 const now=w;w.bump=.32;draw()
 setTimeout(()=>{if(w!==now)return;w.bump=0;w.dead=true;draw()},170)
}
const cause=r=>r.crash||('line' in r?(/牆/.test(r.message)?'wall':'error'):'miss')
function pause(){
 playing=false;clearTimeout(timer)
 el('run').innerHTML='<i data-i="play"></i>執行';icons()
}
function reset(){
 aiming=false;el('aim').setAttribute('aria-pressed',false);el('aim').textContent='看完成的樣子'
 pause();mark();events=[];pos=0;done=null
 if(waiting){worker.terminate();clearTimeout(clock);waiting=false;boot()}
 w=structuredClone(base);w.d=0;draw()
 el('results').innerHTML=''
 msg(ready?'準備就緒，按「執行」或「單步」開始。':'正在載入 Python…')
}
cm.on('change',()=>{
 if(!base)return
 storage[key()]=cm.getValue()
 if(classroom){
  if(!receiving){parent.postMessage({kind:'draft',id:part||'base',code:cm.getValue()},location.origin);el('saved').textContent='編輯中'}
 }else el('saved').textContent='本機已儲存'
 reset();steps()
})
el('map').onchange=()=>{base=worlds[+el('map').value];reset()}
function boot(){
 ready=false;worker=new Worker('./worker.js'+version)
 worker.onmessage=e=>{if(e.data.ready){ready=true;canCheck=+e.data.check||0;if(!waiting)msg('準備就緒，按「執行」或「單步」開始。')}}
 worker.onerror=()=>{waiting=false;msg('Python 載入失敗，請重新整理。','bad')}
}
function advance(){
 const count=playing&&+el('speed').value===0?events.length:1
 for(let i=0;i<count&&pos<events.length;i++){
 let [x,y,d,n,line,name]=events[pos++];Object.assign(w,{x,y,d})
 if(n)w.points[x+','+y]=n;else delete w.points[x+','+y]
 if(i===count-1||pos===events.length){mark(line);draw();msg('第 '+pos+' 步　'+name+'()')}
 }
 if(pos>=events.length){
 pause();if(done.line)mark(done.line)
 msg(done.message,done.ok?'good':'bad')
 track(done.code,[[worlds.indexOf(base),done]])
 // 舊版判定程式沒有 crash，看有沒有 line 這一欄（只有執行中出錯才會有）
 if(!done.ok)crash(cause(done))
 if(task!==8&&done.ok&&worlds.length===1){storage[key()+'passed']='yes';nav()}
 done=null
 }else if(playing)timer=setTimeout(advance,+el('speed').value)
}
// 要換方法的題目：和前面哪一題交過的程式一樣（不看註解、空白和空行），一樣就回傳那一題的代號
function same(){
 // 只改註解、空白或自己取的函式名字，還是同一份程式
 const plain=code=>{
  const text=String(code).replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g,'').replace(/#.*$/gm,''),names=[...text.matchAll(/\bdef\s+(\w+)/g)].map(m=>m[1])
  return text.replace(/\w+/g,t=>names.includes(t)?'f'+names.indexOf(t):t).replace(/\s+/g,'')
 }
 return items&&order().slice(0,order().indexOf(part)).find(id=>items[id].sent&&plain(items[id].sent.code)===plain(cm.getValue()))
}
function execute(mode){
 if(aiming)aim(false)
 if(!ready||waiting){msg(waiting?'程式執行中，可按重設停止。':'Python 準備中，請稍候。');return}
 if(playing){pause();if(mode==='play')return}
 if(done&&['step','play'].includes(mode)){play(mode);return}
 // 挑戰題的過關條件要新版的判定程式才看得懂（有行數上限的題目要第 2 版）；平板還留著舊檔時先不判，免得判錯。
 if(needs(label().check)>canCheck){msg('Karel Lab 剛更新，請關掉 Karel Lab，再開一次。','bad');return}
 const all=mode==='submit'||mode==='test',copy=all&&label().fresh&&same()
 if(copy){reset();msg('這份程式和「'+names[copy]+'」交過的一樣。這一題要換一種方法。','bad');return}
 reset();waiting=true;msg('正在執行 Python…')
 const code=cm.getValue()
 clock=setTimeout(()=>{reset();crash('error');msg('執行太久，已停止。Karel 一直停不下來，檢查迴圈什麼時候會結束。','bad')},4000)
 worker.onmessage=e=>{
 if(e.data.ready)return
 waiting=false;clearTimeout(clock)
 if(e.data.error){crash('error');return msg(e.data.error,'bad')}
 const runs=e.data.runs
 if(all){
 track(code,runs.map((r,i)=>[i,r]))
 const passed=runs.filter(r=>r.ok).length
 const result=passed+' / '+runs.length+' 通過'
 const fail=runs.find(r=>!r.ok)
 // 換到沒通過的那一張地圖，畫出 Karel 最後的樣子（舊版判定程式沒有 last，就照原本只列結果）
 if(fail&&fail.last){
  const i=runs.indexOf(fail);el('map').value=i;base=worlds[i];reset()
  const [x,y,d,points]=fail.last;Object.assign(w,{x,y,d,points});if(fail.line)mark(fail.line);crash(cause(fail))
 }else if(!fail){
  // 全部通過：地圖停在完成的樣子，不跳回起點
  const last=runs[+el('map').value]?.last
  if(last){const [x,y,d,points]=last;Object.assign(w,{x,y,d,points});draw()}
 }
 msg(result+(fail?'　'+fail.message:task===4?'　函式和註解由老師看，交之前再檢查一次。':''),fail?'bad':'good')
 if(!fail){storage[key()+'passed']='yes';nav()}
 const next=items&&order()[order().indexOf(part||'base')+1]
 if(mode==='test'&&!fail&&next&&locked(next))msg(result+'　再按「繳交作業」，「'+names[next]+'」就會打開。','good')
 el('results').innerHTML=runs.map((r,i)=>'<button class="'+(r.ok?'good':'bad')+'" data-map="'+i+'">'+(r.ok?'✓':'×')+' 地圖 '+(i+1)+'</button>').join('')
 if(mode==='submit'&&classroom){
   if(code!==cm.getValue())return
   pending={id:part||'base',code,result,why:fail?fail.message:''}
   parent.postMessage({kind:'send',id:pending.id,code,result},location.origin)
   msg('正在送出…')
 }else if(mode==='submit')api('submit',{code,result}).then(()=>msg('已繳交至 '+room+'　·　'+result+(fail?'　'+fail.message:''),fail?'bad':'good')).catch(report)
 }else{done={...runs[0],code};events=done.events;play(mode)}
 }
 worker.postMessage({task,code,worlds:all?worlds:[base]})
}
function play(mode){
 playing=mode==='play'
 if(playing){el('run').innerHTML='<i data-i="pause"></i>暫停';icons()}
 advance()
}
el('results').onclick=e=>{if(e.target.dataset.map){el('map').value=e.target.dataset.map;el('map').onchange();execute('play')}}
button('run',()=>execute('play'));button('step',()=>execute('step'));button('test',()=>execute('test'));button('reset',reset)
button('aim',()=>{if(!waiting&&!playing)aim(!aiming)})
button('restore',()=>{if(confirm('還原這一題的起始程式？可用復原鍵取消。'))cm.setValue(label().code)})
button('menu',()=>document.body.classList.toggle('open'))
button('present',()=>{document.body.classList.toggle('focus');cm.refresh()})
function show(title,content){
 el('heading').textContent=title;el('content').innerHTML=content;$('dialog').showModal()
}
const closeModal=()=>$('dialog').close()
button('close',closeModal)
button('hint',()=>show(label().title+' · 提示','<p>'+label().hint+'</p><p>先用「單步」觀察方向，找出第一個和預測不同的動作。</p>'))
button('studio',()=>choose(8))
button('guide',()=>show('Karel 指令手冊',[
 ['move()','沿目前方向前進一格'],['turn_left()','逆時針轉 90 度'],['pick_beeper()','撿起一個 Beeper'],['put_beeper()','放下一個 Beeper，背包無限供應'],['on_beeper()','腳下有 Beeper 嗎？'],['front_is_clear()','前面可以走嗎？'],['left_is_clear()','左邊可以走嗎？'],['right_is_clear()','右邊可以走嗎？'],['facing_east()','朝東嗎？可換 north、south、west']
].map(([a,b])=>'<p><code>'+a+'</code>　'+b+'</p>').join('')+'<h3>定義新指令</h3><pre>def turn_right():\n    turn_left()\n    turn_left()\n    turn_left()</pre><h3>重複固定的次數（第 1 節）</h3><pre>def main():\n    for i in range(3):\n        move()</pre><h3>前面沒有牆就一直走（第 3 節）</h3><pre>def main():\n    while front_is_clear():\n        move()</pre>題目裡說的「點」就是 Beeper。本課使用 Python 基礎語法。只需定義 main()，系統會自動呼叫。單步以機器人動作為單位。'))
async function api(action='',extra={}){
 const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token:sessionStorage.token,room,student,nick,task,...extra})})
 if(!response.ok)throw Error('連線失敗或資料格式有誤，請重試。')
 state=await response.json();nav()
}
const report=e=>msg(e.message,'bad')
function profile(submit=false){
 show(submit?'確認繳交 · '+label().title:'切換班級與身分','<form><label>班級代碼<input name="room" required maxlength="24" pattern="[a-zA-Z0-9一-龥_\\-]+" value="'+html(room)+'"></label><label>個人代號（請勿填真名）<input required maxlength="25" name="nick" value="'+html(nick)+'"></label><p>草稿與個人識別碼保存在此瀏覽器。共用電腦請使用獨立瀏覽器設定檔。'+(submit?'本次會送出目前的程式與測試結果。':'')+'</p><button class="primary">'+(submit?'測試並繳交':'進入班級')+'</button></form>')
 $('form').onsubmit=async e=>{
 e.preventDefault()
 const values=new FormData(e.target),next=values.get('room'),name=values.get('nick').trim()
 if(!name)return
 const changed=room!==next
 room=storage.room=next;nick=storage.nick=name
 closeModal()
 try{await api();if(submit){if(changed)storage[key()]=cm.getValue();execute('submit')}else{if(changed)choose(task);dashboard()}}catch(e){report(e)}
 }
}
button('profile',()=>profile())
button('submit',()=>profile(true))
async function dashboard(){
 await api()
 let tasks=state.tasks.map(a=>'<p><button data-go="'+a.task+'">'+lessons[a.task].title+' →</button>　'+(a.due?html(a.due)+' 截止':'不限期')+(state.teacher?'<button data-remove="'+a.task+'">撤下</button>':'')+'</p>').join('')
 let work=state.work.map(r=>'<details><summary>'+html(r.nick)+' · '+lessons[r.task].title+' · '+html(r.result)+'</summary><small>'+new Date(r.at).toLocaleString()+'</small><pre>'+html(r.code)+'</pre></details>').join('')
 show(room+(state.teacher?' · 教師管理':' · 我的班級'),'<button id="switch">切換班級／個人代號</button>'+(state.teacher?'<h3>指派任務</h3><select id="pick">'+lessons.map((l,i)=>'<option value="'+i+'" '+(i===task?'selected':'')+'>'+l.title+'</option>').join('')+'</select><label>截止日期（選填）<input type="date" id="due"></label><button class="primary" id="assign">發佈到本班</button><p><button id="planning">開啟教師備課索引</button></p>':'')+'<h3>班級任務</h3>'+(tasks||'尚未指派，可自由練習。')+'<h3>'+(state.teacher?'全班':'我的')+'繳交紀錄</h3><small>成績來自學生端自測，期限僅供提醒。</small>'+(work||'<p>目前沒有繳交紀錄。</p>'))
 button('switch',()=>profile())
 if(state.teacher){
 button('planning',async()=>{const r=await fetch('/planning',{headers:{Authorization:sessionStorage.token}});if(r.ok)location.href=URL.createObjectURL(await r.blob());else alert('教材索引無法開啟')})
 button('assign',async()=>{await api('assign',{task:+el('pick').value,due:el('due').value});await dashboard()})
 document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=async()=>{await api('remove',{task:+b.dataset.remove});await dashboard()})
 }
 document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{closeModal();choose(+b.dataset.go)})
}
for(let id of ['room','history'])button(id,()=>dashboard().catch(report))
// 上鎖只看平台存的已繳交結果（items[id].sent），不看這台裝置自己的紀錄；老師示範時全部不鎖。
const names={base:'基本題',c1:'挑戰一 ★',c2:'挑戰二 ★★',c3:'挑戰三 ★★★',c4:'挑戰四 ★★★★'}
const allPass=r=>{const m=/^(\d+) \/ (\d+) 通過/.exec(String(r||''));return !!m&&m[1]===m[2]&&+m[2]>0}
const order=()=>Object.keys(items)
const before=id=>order()[order().indexOf(id)-1]
const locked=id=>!freeAll&&!!before(id)&&!allPass(items[before(id)].sent?.result)
const why=id=>'先繳交並通過「'+names[before(id)]+'」，「'+names[id]+'」才會打開。'
function tabs(){
 if(!items)return
 const now=part||'base'
 el('tabs').innerHTML=order().map(id=>'<button role="tab" data-part="'+id+'" aria-selected="'+(id===now)+'"'+(id===now?' class="active"':'')+(locked(id)||busy?' disabled':'')+(locked(id)?' title="'+why(id)+'"':'')+'>'+(locked(id)?'<i data-i="lock"></i>':'')+names[id]+(allPass(items[id].sent?.result)?'<i class="ok" data-i="circle-check"></i>':'')+'</button>').join('')
 const next=order().find(locked)
 el('lockNote').textContent=next?why(next):''
 icons()
}
// 這一題交過沒有：交過而且沒再改，就顯示上次的結果。
function mine(){
 const it=items&&items[part||'base']
 el('saved').textContent=it&&it.sent?(cm.getValue()===it.sent.code?'已繳交 · '+it.sent.result:'有修改還沒繳交'):''
}
// 換題：每一題各有自己的程式、地圖和測試結果，換過去再換回來都還在。
function openPart(id){
 if(!items||!items[id]||locked(id)||busy||id===(part||'base'))return
 items[part||'base'].view=[el('message').textContent,el('message').className,el('results').innerHTML,el('map').value]
 part=id==='base'?'':id
 receiving=true;choose(task);receiving=false
 const v=items[id].view
 if(v&&v[2]){el('map').value=v[3];el('map').onchange();msg(v[0],v[1]);el('results').innerHTML=v[2]}
 mine();tabs()
}
async function start(){
 if(classroom){
  raw=await (await fetch('./worlds.json'+version)).json()
  let initialized=false
  window.addEventListener('message',e=>{
   if(e.origin!==location.origin||e.source!==parent||!e.data)return
   const data=e.data
   if(data.kind==='init'&&!initialized&&lessons[data.task]){
    initialized=true
    receiving=true
    task=data.task
    const extra=(data.work&&lessons[task].extra||[]).filter(c=>data.work[c.id])
    if(extra.length){
     items={base:{sent:data.work.base&&data.work.base.sent||null}}
     for(const c of extra)items[c.id]={sent:data.work[c.id].sent||null}
     freeAll=!!data.demo
     for(const id of order()){part=id==='base'?'':id;if(typeof data.work[id]?.code==='string')storage[key()]=data.work[id].code}
     // 回到上次做到的地方：第一個已經打開、但還沒通過的題目
     const go=freeAll?'base':order().find(id=>!locked(id)&&!allPass(items[id].sent?.result))||'base'
     part=go==='base'?'':go
     $('main').insertAdjacentHTML('afterbegin','<div class="tabs"><div id="tabs" role="tablist" aria-label="題目"></div><small id="lockNote"></small></div>')
     el('tabs').onclick=e=>{const b=e.target.closest('button');if(b)openPart(b.dataset.part)}
    }
    if(typeof data.code==='string')storage[room+'_'+student+'_'+data.task]=data.code
    choose(data.task)
    receiving=false
    el('saved').textContent=''
    mine();tabs()
    el('hint').before(el('guide'))
    if(data.demo)el('submit').hidden=true
    else button('submit',()=>execute('submit'))
    boot()
   }
   if(data.kind==='busy'||(data.kind==='ack'&&data.sent)){
    busy=data.kind==='busy'
    cm.setOption('readOnly',busy)
    el('submit').disabled=busy
    el('restore').disabled=busy
    tabs()
   }
   if(data.kind==='ack'){
    el('saved').textContent=data.message
    if(data.sent){
     // 交出去了但沒通過：原因要留在畫面上，學生才知道改哪裡
     const reason=data.ok&&pending&&pending.why||''
     let more=reason&&'　'+reason
     if(data.ok&&items&&pending){
      // 平台確認存好了，才把這一題記成已繳交；下一題有沒有打開也是這時候才算
      const was=order().filter(locked)
      items[pending.id].sent={code:pending.code,result:pending.result}
      const open=was.find(id=>!locked(id))
      if(open)more='　「'+names[open]+'」打開了，點上面的分頁繼續挑戰。'
      tabs();steps()
     }
     pending=null
     msg(data.message+more,data.ok&&!reason?'good':'bad')
    }
   }
  })
  parent.postMessage({kind:'ready'},location.origin)
  return
 }
 raw=await (await fetch('/worlds')).json()
 choose(0);boot();await api()
 if(state.teacher){
 el('history').lastChild.textContent='教師管理'
 }
}
start().catch(report)
