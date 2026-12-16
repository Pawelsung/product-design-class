const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function setup() {
  const ctx = vm.createContext({
    document: { addEventListener() {} }, window: {}, location: {}, render() {},
    T: { session: { class_label: '測試班' } }
  });
  for (const name of ['content','catalog','common','class-manager','records']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8'),ctx);
  }
  return {ctx,...vm.runInContext('({CM, REC, recGroupsHTML})',ctx)};
}
function source() {
  return {
    ok:true, session:{lesson:1, state:{classKey:'class'}, groups:{1:1,2:1,3:2,4:2}},
    responses:[
      {page:'1-8',owner:'g1',sent:{product:{choice:'水壺'}},data:{product:{choice:'舊值'}}},
      {page:'1-8',owner:'g2',data:{product:{choice:'未交內容'}}}
    ]
  };
}
test('重編組號按座號找產品，有人請假也對得上，未交不帶入，取消不開課',async()=>{
  const {ctx,CM:cm}=setup(), old=source();
  cm.save=async()=>({id:'profile',class_key:'class'});
  const form={lesson:2,from:'prev',roster:[1,2,3,4],map:{1:2,2:2,3:1,4:1},absent:[]};
  let created;
  ctx.rpc=async(fn,args)=>{
    if(fn==='lesson_teacher_poll')return old;
    if(fn==='lesson_teacher_live')return {ok:true};
    assert.equal(fn,'lesson_create');
    created=args.p_state;
    return {ok:true,id:'new'};
  };
  ctx.confirm=()=>false;
  await cm.create(form);
  assert.equal(created,undefined);
  ctx.confirm=()=>true;
  await cm.create(form);
  assert.ok(created.draftId);
  assert.deepEqual({...created.products},{2:'水壺'});
  cm.launching=false; // 開課成功後會停在「準備開課」直到換頁
  form.absent=[2];
  await cm.create(form);
  assert.deepEqual({...created.products},{2:'水壺'});
  cm.launching=false;
  old.session.state.classKey='other';
  created=undefined;
  await cm.create(form);
  assert.equal(created,undefined);
  assert.match(form.error,/班級/);
});
test('學習紀錄分開列印變動組，完整換號可合併，學生版不含草稿',()=>{
  const {REC,recGroupsHTML}=setup();
  REC.data[1]=source();
  REC.data[2]={session:{groups:{1:2,2:2,3:1},state:{products:{1:'第二節產品'}}},responses:[]};
  const html=recGroupsHTML('student');
  const pages=html.split('<section>').slice(1);
  assert.equal(pages.length,3);
  assert.match(pages[0],/第 1 節第 1 組、第 2 節第 2 組/);
  assert.match(pages[0],/水壺/);
  assert.doesNotMatch(html,/未交內容|舊值/);
  assert.doesNotMatch(pages[1],/第二節產品/);
  assert.match(pages[2],/第二節產品/);
  assert.match(recGroupsHTML('teacher'),/未交內容/);
});
test('等待來源課堂時修改設定，不會把兩種設定混在同一堂課',async()=>{
  const {ctx,CM:cm}=setup();
  const form={lesson:2,from:'prev',roster:[1,2],map:{1:1,2:1},absent:[]};
  cm.save=async()=>({id:'profile',class_key:'class'});
  let created;
  ctx.rpc=async(fn,args)=>{
    if(fn==='lesson_teacher_poll'){
      form.lesson=1;
      form.absent.push(2);
      form.map[2]=3;
      return source();
    }
    if(fn==='lesson_teacher_live')return {ok:true};
    created=args;
    return {ok:true,id:'new'};
  };
  await cm.create(form);
  assert.equal(created.p_lesson,2);
  assert.equal(created.p_seats,2);
  assert.equal(created.p_groups[2],1);
  assert.equal(created.p_state.absent.length,0);
});
