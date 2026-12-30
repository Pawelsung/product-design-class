// Karel 挑戰題的瀏覽器測試（示範模式，資料只在這個瀏覽器裡）：分頁、上鎖、每題各自的草稿與繳交。
// 用法：先 npm ci，還要有本機的 Chrome，執行 node tools/karel-challenge-browser.cjs
// 這裡不放任何一題的解法：「基本題通過」是直接把示範資料庫裡已繳交的結果改成通過，模擬平台上存的那一筆。
// 前半是第 1 節（第一批）；後半是第 2–4 節（第二批）：題名和地圖、好幾張地圖各自判定、過了前一題才打開。
const {launch}=require('./helpers/playwright.cjs')
const assert=require('node:assert/strict')
const ROOT=require('node:path').resolve(__dirname,'..')
;(async()=>{
 const browser=await launch()
 const base='http://127.0.0.1:4192/'
 const errors=[]
 // 每一段各用一個全新的瀏覽器環境（示範資料存在 localStorage，互不影響）；網頁直接讀專案資料夾裡的檔案
 const fresh=async()=>{
  const ctx=await browser.newContext({serviceWorkers:'block'})
  await ctx.route('**/*',route=>{
   const url=new URL(route.request().url())
   if(url.origin+'/'!==base)return route.abort()
   const path=ROOT+decodeURIComponent(url.pathname)
   if(!require('fs').existsSync(path))return route.fulfill({status:404,body:''})
   return route.fulfill({path})
  })
  ctx.on('page',p=>{p.on('pageerror',e=>{console.error(e.message);errors.push(e)});p.setDefaultTimeout(8500)})
  return ctx
 }
 const ctx=await fresh()
 const t=await ctx.newPage(),s=await ctx.newPage()
 const f=s.frameLocator('.kl-dialog iframe')
 const tabs=()=>f.locator('#tabs button')
 const code=()=>f.locator('.CodeMirror').evaluate(n=>n.CodeMirror.getValue())
 const type=text=>f.locator('.CodeMirror').evaluate((n,c)=>n.CodeMirror.setValue(c),text)
 const row=()=>s.evaluate(()=>JSON.parse(localStorage.getItem('pdc-demo-db')).responses.find(r=>r.page==='kl1-1'))
 const open=async()=>{await s.locator('[data-op="start"]').click();await f.locator('#message').filter({hasText:'準備就緒'}).waitFor()}
 const close=()=>s.locator('.kl-dialog button').click()
 try{
 await t.goto(base+'teacher.html?demo=1')
 const session=await t.evaluate(async()=>{
  await rpc('lesson_create',{p_label:'Karel 挑戰題',p_lesson:8101,p_groups:{1:1,2:1},p_seats:2,p_state:{draftId:'test',page:'kl1-1',pages:{'kl1-1':{open:true}},focus:{off:true}}})
  return JSON.parse(localStorage.getItem('pdc-demo-db')).sessions[0]
 })
 await s.goto(base+'index.html?c='+session.code+'&seat=1')

 // 一開始：三個分頁，挑戰題鎖著，點了也不會換題；起始程式只有 def main()
 await open()
 assert.deepEqual(await tabs().allInnerTexts(),['基本題','挑戰一 ★','挑戰二 ★★'])
 assert.deepEqual(await tabs().evaluateAll(a=>a.map(b=>b.disabled)),[false,true,true])
 assert.match(await f.locator('#lockNote').innerText(),/先繳交並通過「基本題」/)
 assert.equal(await code(),'def main():\n    # 把 pass 刪掉，在這裡寫下你的指令\n    pass\n')
 await tabs().nth(1).click({force:true})
 assert.equal(await f.locator('#title').innerText(),'登上階梯')

 // 交一份沒過的：挑戰一還是鎖著
 const first='def main():\n    move()\n'
 await type(first)
 await f.locator('#submit').click()
 await s.getByRole('status').filter({hasText:'已繳交 · 基本題 0 / 1'}).first().waitFor()
 assert.deepEqual(await tabs().evaluateAll(a=>a.map(b=>b.disabled)),[false,true,true])
 await close()

 // 平台上存的結果變成通過之後（這裡直接改示範資料），重開 Lab：挑戰一打開，而且直接停在挑戰一
 await s.evaluate(()=>{
  const db=JSON.parse(localStorage.getItem('pdc-demo-db')),r=db.responses.find(r=>r.page==='kl1-1')
  r.sent.result=r.data.result='1 / 1 通過'
  localStorage.setItem('pdc-demo-db',JSON.stringify(db))
 })
 await s.reload()
 await s.getByText('已繳交 · 基本題 1 / 1 通過').waitFor()
 await s.getByText('下一題是「挑戰一」').waitFor()
 const before=(await row()).sent
 await open()
 assert.deepEqual(await tabs().evaluateAll(a=>a.map(b=>b.disabled)),[false,false,true])
 assert.equal(await f.locator('#title').innerText(),'來回一趟')
 assert.equal(await f.locator('#tabs .active').innerText(),'挑戰一 ★')
 assert.match(await f.locator('#lockNote').innerText(),/先繳交並通過「挑戰一 ★」/)

 // 每一題各有自己的草稿：換過去再換回來都還在
 const draft='def main():\n    turn_left()\n'
 await type(draft)
 await tabs().nth(0).click()
 assert.equal(await f.locator('#title').innerText(),'登上階梯')
 assert.equal(await code(),first)
 await tabs().nth(1).click()
 assert.equal(await code(),draft)

 // 繳交挑戰一（沒過）：基本題已繳交的程式、結果、時間都不變；挑戰二還是鎖著
 await f.locator('#submit').click()
 await s.getByRole('status').filter({hasText:'已繳交 · 挑戰一 0 / 1'}).first().waitFor()
 const after=(await row()).sent
 assert.deepEqual([after.code,after.result,after.at],[before.code,before.result,before.at])
 assert.equal(after.extra.c1.code,draft)
 assert.deepEqual(await tabs().evaluateAll(a=>a.map(b=>b.disabled)),[false,false,true])

 // 基本題再改幾個字（不繳交），關掉重開：兩題的程式都帶得回來，已繳交的基本題沒被草稿蓋掉
 await tabs().nth(0).click()
 await type(first+'    # 改到一半\n')
 await s.waitForFunction(()=>JSON.parse(localStorage.getItem('pdc-demo-db')).responses.find(r=>r.page==='kl1-1').data.draft)
 await close()
 await open()
 assert.equal(await f.locator('#tabs .active').innerText(),'挑戰一 ★')
 assert.equal(await code(),draft)
 await tabs().nth(0).click()
 assert.equal(await code(),first+'    # 改到一半\n')
 assert.equal((await row()).sent.code,first)
 await close()

 // 控制台多兩行挑戰題名單；老師示範時三題都能點，而且不能繳交
 await t.goto(base+'teacher.html?s='+session.id)
 await t.locator('.kl-page .kl-sum').waitFor({state:'attached'})
 const sum=await t.locator('.kl-page .kl-sum').textContent()
 assert.match(sum,/全部通過 1 人 1 號/)
 assert.match(sum,/挑戰一通過 0 人/)
 assert.match(sum,/挑戰二通過 0 人/)
 assert.match(await t.locator('.kl-page summary').first().textContent(),/1 號 · 1 \/ 1 通過 · 挑戰一 未過/)
 await t.locator('[data-op="demo"]').first().click()
 const demo=t.frameLocator('.kl-dialog iframe')
 await demo.locator('#message').filter({hasText:'準備就緒'}).waitFor()
 assert.deepEqual(await demo.locator('#tabs button').evaluateAll(a=>a.map(b=>b.disabled)),[false,false,false])
 assert.equal(await demo.locator('#submit').isVisible(),false)
 await demo.locator('#tabs button').nth(2).click()
 assert.equal(await demo.locator('#title').innerText(),'斜斜放三個')
 assert.match(await demo.locator('#map').innerText(),/3 × 3/)
 await ctx.close()

 // ---------- 第二批：第 2–4 節 ----------
 // 每一節：[課程, 實作頁, 基本題幾張地圖, 挑戰一, 挑戰二…（第 2 節有四題）]；挑戰題是 [題名, 每張地圖的大小, 起始程式在每張地圖得到的訊息是否不同]
 const batch=[
  [8102,'kl2-1',1,['坑變多了',['11 × 4']],['每個坑放 99 個',['7 × 4']],['圍一圈',['8 × 8']],['疊金字塔',['7 × 7']]],
  [8103,'kl3-1',3,['一路撿乾淨',['8 × 1','8 × 1'],true],['通通反過來',['8 × 1','8 × 1'],true]],
  [8104,'kl4-1',1,['繞場一圈',['3 × 3','5 × 6']],['有坑才補',['8 × 4','7 × 4'],true]]
 ]
 const starter='def main():\n    # 把 pass 刪掉，在這裡寫下你的指令\n    pass\n'
 const NAMES=['挑戰一','挑戰二','挑戰三','挑戰四'],TABS=NAMES.map((n,i)=>n+' '+'★'.repeat(i+1))
 for(const [lesson,pid,baseMaps,...parts] of batch){
  // 打開到第 n 題（0 是基本題）時，後面的都還鎖著
  const upTo=n=>[false,...parts.map((p,j)=>j+1>n)]
  const ctx=await fresh(),t=await ctx.newPage(),s=await ctx.newPage()
  const f=s.frameLocator('.kl-dialog iframe')
  const tabs=()=>f.locator('#tabs button')
  const locks=()=>tabs().evaluateAll(a=>a.map(b=>b.disabled))
  const code=()=>f.locator('.CodeMirror').evaluate(n=>n.CodeMirror.getValue())
  const open=async()=>{await s.locator('[data-op="start"]').click();await f.locator('#message').filter({hasText:'準備就緒'}).waitFor()}
  const close=()=>s.locator('.kl-dialog button').click()
  // 把平台上已繳交的某一題改成全部通過（模擬學生真的做對了），再重新整理
  const pass=async(id,result)=>{
   await s.evaluate(([pid,id,result])=>{
    const db=JSON.parse(localStorage.getItem('pdc-demo-db')),r=db.responses.find(r=>r.page===pid)
    for(const v of [r.sent,r.data]){const part=id==='base'?v:v.extra[id];part.result=result}
    localStorage.setItem('pdc-demo-db',JSON.stringify(db))
   },[pid,id,result])
   await s.reload()
  }
  try{
  await t.goto(base+'teacher.html?demo=1')
  const session=await t.evaluate(async([lesson,pid])=>{
   await rpc('lesson_create',{p_label:'Karel 挑戰題',p_lesson:lesson,p_groups:{1:1,2:1},p_seats:2,p_state:{draftId:'test',page:pid,pages:{[pid]:{open:true}},focus:{off:true}}})
   return JSON.parse(localStorage.getItem('pdc-demo-db')).sessions[0]
  },[lesson,pid])
  await s.goto(base+'index.html?c='+session.code+'&seat=1')

  // 一開始挑戰題都鎖著；交一份沒過的基本題，還是鎖著
  await open()
  assert.deepEqual(await tabs().allInnerTexts(),['基本題',...TABS.slice(0,parts.length)])
  assert.deepEqual(await locks(),upTo(0))
  assert.equal(await code(),starter)
  await f.locator('#submit').click()
  await s.getByRole('status').filter({hasText:'已繳交 · 基本題 0 / '+baseMaps}).first().waitFor()
  assert.deepEqual(await locks(),upTo(0))
  await close()

  let id='base',all=baseMaps+' / '+baseMaps+' 通過'
  for(const [i,[title,sizes,differ]] of parts.entries()){
   // 前一題在平台上變成全部通過：這一題打開，重開 Lab 直接停在這一題
   await pass(id,all)
   await open()
   id='c'+(i+1);all=sizes.length+' / '+sizes.length+' 通過'
   assert.deepEqual(await locks(),upTo(i+1))
   assert.equal(await f.locator('#tabs .active').innerText(),TABS[i])
   assert.equal(await f.locator('#title').innerText(),title)
   assert.equal(await code(),starter,'挑戰題一開始只有起始程式')
   assert.deepEqual((await f.locator('#map option').allInnerTexts()).map(x=>x.replace(/\s+/g,' ').trim()),sizes.map((z,j)=>'地圖 '+(j+1)+' '+z))
   // 起始程式按「全部測試」：每張地圖各自判定，都不過
   await f.locator('#test').click()
   await f.locator('#message').filter({hasText:'0 / '+sizes.length+' 通過'}).waitFor()
   assert.deepEqual(await f.locator('#results button').allInnerTexts(),sizes.map((z,j)=>'× 地圖 '+(j+1)))
   // 單獨執行某一張：用的是那一張自己的過關條件
   await f.locator('#speed').selectOption('0')
   // 要真的做一個指令，才看得出每張地圖的條件；什麼都沒做時，每張都只會說「Karel 沒有動」
   const editor=f.locator('.CodeMirror')
   await editor.evaluate(n=>n.CodeMirror.setValue('def main():\n    turn_left()\n'))
   const said=[]
   for(const j of sizes.keys()){
    await f.locator('#map').selectOption(String(j))
    await f.locator('#run').click()
    await f.locator('#message.bad').waitFor()
    said.push(await f.locator('#message').innerText())
    assert.match(said[j],/^(座標 \(\d+,\d+\) 應有 \d+ 個 Beeper，目前有 \d+ 個。|請停在 .*)$/)
   }
   if(differ)assert.notEqual(said[0],said[1],title+'：兩張地圖的條件不一樣')
   await editor.evaluate((n,c)=>n.CodeMirror.setValue(c),starter)
   // 繳交（沒過）：前面幾題已繳交的結果不變，下一題不會打開
   const before=(await s.evaluate(pid=>JSON.parse(localStorage.getItem('pdc-demo-db')).responses.find(r=>r.page===pid).sent,pid))
   await f.locator('#submit').click()
   await s.getByRole('status').filter({hasText:'已繳交 · '+NAMES[i]+' 0 / '+sizes.length}).first().waitFor()
   const after=(await s.evaluate(pid=>JSON.parse(localStorage.getItem('pdc-demo-db')).responses.find(r=>r.page===pid).sent,pid))
   assert.deepEqual([after.code,after.result,after.at],[before.code,before.result,before.at])
   for(const n of NAMES.keys())if(n<i)assert.deepEqual(after.extra['c'+(n+1)],before.extra['c'+(n+1)])
   assert.deepEqual(await locks(),upTo(i+1))
   await close()
  }
  // 最後一題也變成通過：學生頁寫全部題目都通過；控制台每一行挑戰題名單各有 1 號
  await pass(id,all)
  await s.getByText((parts.length+1)+' 題都通過了！').waitFor()
  await t.goto(base+'teacher.html?s='+session.id)
  await t.locator('.kl-page .kl-sum').waitFor({state:'attached'})
  const sum=await t.locator('.kl-page .kl-sum').textContent()
  assert.match(sum,/全部通過 1 人 1 號/)
  for(const n of NAMES.slice(0,parts.length))assert.ok(sum.includes(n+'通過 1 人 1 號'),n)
  assert.match(await t.locator('.kl-page summary').first().textContent(),new RegExp('1 號 · \\d / \\d 通過 · '+NAMES.slice(0,parts.length).map(n=>n+' ✓').join(' · ')))
  }catch(e){for(const p of [t,s])console.log((await p.locator('body').innerText()).slice(0,280));throw e}
  await ctx.close()
 }

 // 第 5–8 節（作業）：基本題有小步驟，挑戰題先鎖著
 for(const [n,parts] of [[5,2],[6,2],[7,2],[8,5]]){
  const ctx=await fresh(),t=await ctx.newPage(),s=await ctx.newPage(),pid='kl'+n+'-1'
  await t.goto(base+'teacher.html?demo=1')
  const session=await t.evaluate(async([lesson,pid])=>{
   await rpc('lesson_create',{p_label:'Karel',p_lesson:lesson,p_groups:{1:1,2:1},p_seats:2,p_state:{draftId:'test',page:pid,pages:{[pid]:{open:true}},focus:{off:true}}})
   return JSON.parse(localStorage.getItem('pdc-demo-db')).sessions[0]
  },[8100+n,pid])
  await s.goto(base+'index.html?c='+session.code+'&seat=1')
  await s.locator('[data-op="start"]').click()
  await s.frameLocator('.kl-dialog iframe').locator('#message').filter({hasText:'準備就緒'}).waitFor()
  const lab=s.frameLocator('.kl-dialog iframe')
  assert.equal(await lab.locator('#tabs [data-part]').count(),parts,'第 '+n+' 節的分頁數')
  assert.equal(await lab.locator('#tabs [data-part]:disabled').count(),parts-1,'第 '+n+' 節的挑戰題要先鎖著')
  assert.ok(await lab.locator('#steps li').count()>=4,'第 '+n+' 節要有小步驟')
  await ctx.close()
 }
 assert.deepEqual(errors,[])
 console.log('Karel challenge integration passed')
 }catch(e){for(const p of [t,s])if(!p.isClosed())console.log((await p.locator('body').innerText()).slice(0,280));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
