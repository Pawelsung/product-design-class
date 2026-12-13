// 2-2 手套挑戰：操作者從有登入的人挑、兩輪同一人、老師可改、卡住原因的統計、帶入頁不露出動作
const vm = require('vm'), fs = require('fs');
const root = require('path').join(__dirname, '../');
const ctx = vm.createContext({ console, Math, JSON, Date, URLSearchParams, location: { search: '', hostname: 'localhost' }, localStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] }, window: { addEventListener() {} }, navigator: { userAgent: '' }, addEventListener() {}, setTimeout, clearTimeout, setInterval: () => 0 });
for (const f of ['content', 'common']) vm.runInContext(fs.readFileSync(root + 'js/' + f + '.js', 'utf8'), ctx);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(m + '：預期 ' + JSON.stringify(b) + '，實際 ' + JSON.stringify(a)); };

vm.runInContext(`
  const eq = ${eq.toString()};
  // 操作者：組內最小座號，兩輪同一人
  eq(gloveOperator([3, 7, 12], 1), 3, '第一輪是組內最小座號');
  eq(gloveOperator([3, 7, 12], 2), 3, '第二輪還是同一人');
  eq(gloveOperator([5], 2), 5, '只有一人時還是他');
  eq(gloveOperators({ 1: 1, 2: 1, 3: 2, 4: 2 }, 2), [{ g: 1, seat: 1 }, { g: 2, seat: 3 }], '每組的操作者');

  // 從有登入的人挑：最小座號沒登入就跳過；第二輪沿用第一輪的人
  eq(glovePickOp([1, 9, 17, 25], [9, 25], 1, null), 9, '第一輪挑有登入的最小座號');
  eq(glovePickOp([1, 9, 17, 25], [9, 25], 2, 9), 9, '第二輪沿用第一輪的人');
  eq(glovePickOp([1, 9, 17, 25], [], 1, null), 1, '全組都沒登入時照名單');
  eq(glovePickOp([4, 8], [4, 8], 2, 30), 4, '第一輪的人不在這組時照有登入的挑');
  // 存進頁面狀態的人選優先；不是這組的人就不算
  eq(gloveOpOf({ ops: { 1: { 1: 17 } } }, [1, 9, 17], 1, 1), 17, '照老師／系統存的人');
  eq(gloveOpOf({ ops: { 1: { 1: 30 } } }, [1, 9, 17], 1, 1), 1, '存的人不在這組就退回名單');
  eq(gloveOpOf({}, [1, 9, 17], 2, 1), 1, '沒存過照名單最小座號');
  eq(gloveOpOf({ ops: { 1: { 1: 17 } } }, [1, 9, 17], 2, 1), 17, '第二輪沒另外指定就沿用第一輪');
  eq(gloveOpOf({ ops: { 1: { 1: 17 }, 2: { 1: 9 } } }, [1, 9, 17], 2, 1), 9, '老師另外指定第二輪就照老師的');

  // 卡住原因：一組多人點同一個只算 1 組；「順利完成」的原因不算
  const groups = { 1: 1, 2: 1, 3: 2, 4: 2 };
  const R = (seat, r1) => ({ page: '2-2', owner: 'p' + seat, sent: { r1 } });
  const list = [
    R(1, { a0: '卡住了', c0: ['迴紋針夾不上卡片', '其他'] }),
    R(2, { a0: '卡住了', c0: ['迴紋針夾不上卡片'] }),
    R(3, { a0: '卡住了', c0: ['迴紋針夾不上卡片', '卡片插不回卡套'] }),
    R(4, { a0: '順利完成', c0: ['卡片抽不出來'] })
  ];
  const g = gloveStats(list, groups);
  eq(g.stats[1][0], 2, '兩組都卡住');
  eq(g.reasons[1][0]['迴紋針夾不上卡片'], 2, '同組兩人點同一原因只算 1 組');
  eq(g.reasons[1][0]['卡片抽不出來'], undefined, '沒選卡住的原因不算');
  eq(gloveReasonRows(g, 0).map(r => r.c), ['迴紋針夾不上卡片', '卡片插不回卡套', '其他'], '原因依組數排序，同數依選項順序');

  // 每一步都有原因選項，最後一個是「其他」
  eq(GLOVE_REASONS.length, GLOVE_ACTIONS.length, '每一步都有原因');
  GLOVE_REASONS.forEach((a, i) => eq(a[a.length - 1], GLOVE_OTHER, '第 ' + (i + 1) + ' 步最後是其他'));
  eq(GLOVE_LABELS.length, 3, '長條圖三欄');

  // 新舊版都在 2-2 前有帶入頁，而且不露出動作
  [2, 12].forEach(n => {
    const ps = LESSONS[n].pages, i = ps.findIndex(p => p.id === '2-2');
    eq(ps[i - 1].id, '2-2p', '第 ' + n + ' 課 2-2 前是帶入頁');
    const txt = ps[i - 1].lines.join('');
    ['紅色迴紋針', '插回', '放進去', '夾上'].forEach(w => { if (txt.includes(w)) throw Error('帶入頁露出動作：' + w); });
  });
  console.log('glove ok');
`, ctx);
