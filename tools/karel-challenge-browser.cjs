// Karel 挑戰題的瀏覽器測試（示範模式，資料只在這個瀏覽器裡）：分頁、上鎖、每題各自的草稿與繳交。
// 用法和 tools/karel-browser.cjs 一樣：在專案資料夾執行 node tools/karel-challenge-browser.cjs
// 這裡不放任何一題的解法：「基本題通過」是直接把示範資料庫裡已繳交的結果改成通過，模擬平台上存的那一筆。
const {chromium}=require('../../Karel-Lab/node_modules/playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 const base='http://127.0.0.1:4192/'
 const ctx=await browser.newContext({serviceWorkers:'block'})
 const errors=[]
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.origin+'/'!==base)return route.abort()
  const path='.'+decodeURIComponent(url.pathname)
  if(!require('fs').existsSync(path))return route.fulfill({status:404,body:''})
  return route.fulfill({path})
 })
 ctx.on('page',p=>{p.on('pageerror',e=>{console.error(e.message);errors.push(e)});p.setDefaultTimeout(8500)})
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
 assert.equal(await code(),'def main():\n    # 在這裡寫下你的指令\n    pass\n')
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
 assert.deepEqual(errors,[])
 console.log('Karel challenge integration passed')
 }catch(e){for(const p of [t,s])console.log((await p.locator('body').innerText()).slice(0,280));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
