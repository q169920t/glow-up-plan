// 每月身體照片與生理期記錄
// 依賴 app.js 的 S、call、enqueue、recorder、toast、render、esc、fmtDate、lsGet、lsSet、armed、pad、el、todayStr、nav
// 載入順序：food.js → body.js → app.js（app.js 最後才啟動，所以函式都已存在）。
// 生理期是私人資料：只存在試算表與這支手機，不會放進公開的程式碼。

// ── 日期小工具（yyyy-MM-dd 字串） ───────────────────────────
function bdMs(s) { var p = String(s).split('-'); return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
function bdDiff(a, b) { return Math.round((bdMs(b) - bdMs(a)) / 86400000); }
function bdAdd(s, n) {
  var d = new Date(bdMs(s) + n * 86400000);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
function bdShort(s) { var p = String(s).split('-'); return Number(p[1]) + '/' + Number(p[2]); }

// ── 生理期 ────────────────────────────────────────────
function cyList() { return (S.boot && S.boot.cycles) || []; }
function cySave(list) { if (S.boot) { S.boot.cycles = list; lsSet('boot', S.boot); } }

// 這天是不是生理期：開始日到結束日；還沒填結束日就先當作最多 8 天
function cyIsPeriod(date, list) {
  list = list || cyList();
  for (var i = 0; i < list.length; i++) {
    var c = list[i];
    if (!c.start || c.start > date) continue;
    var d = bdDiff(c.start, date);
    if (c.end ? date <= c.end : d <= 7) return true;
  }
  return false;
}
// 那天落在「某次生理期開始前 7 天」內（用已經記錄的開始日）
function cyIsPre(date, list) {
  list = list || cyList();
  return list.some(function (c) { var d = bdDiff(date, c.start); return d > 0 && d <= 7; });
}
function bodyFlag(date) { return cyIsPeriod(date) ? 'during' : cyIsPre(date) ? 'pre' : ''; }

// 今天的狀態與預測。預測用最近 3 次的間隔平均，至少要有 2 次開始日才猜。
function cyInfo(today) {
  var list = cyList().slice().sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  var info = { onPeriod: false, day: 0, cur: null, next: '', daysToNext: null, soon: false, pre: false, late: 0, count: list.length, avg: 0 };
  list.forEach(function (c) {
    if (c.start <= today && cyIsPeriod(today, [c])) { info.onPeriod = true; info.cur = c; info.day = bdDiff(c.start, today) + 1; }
  });
  var gaps = [];
  for (var i = 1; i < list.length; i++) {
    var g = bdDiff(list[i - 1].start, list[i].start);
    if (g >= 18 && g <= 60) gaps.push(g);
  }
  gaps = gaps.slice(-3);
  if (gaps.length) {
    info.avg = Math.round(gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length);
    var last = list[list.length - 1].start;
    info.next = bdAdd(last, info.avg);
    info.daysToNext = bdDiff(today, info.next);
    if (!info.onPeriod) {
      if (info.daysToNext >= 0 && info.daysToNext <= 2) info.soon = true;
      else if (info.daysToNext > 2 && info.daysToNext <= 7) info.pre = true;
      else if (info.daysToNext < 0 && info.daysToNext >= -10 && last < info.next) info.late = -info.daysToNext;
    }
  }
  return info;
}
function cyNextText(ci) {
  if (!ci.next) return ci.count < 2 ? '再記錄一次開始日，就能推算下次大約什麼時候。' : '';
  if (ci.daysToNext > 0) return '下次大約 ' + bdShort(ci.next) + '（約 ' + ci.daysToNext + ' 天後，用最近幾次的間隔推算，僅供參考）。';
  if (ci.daysToNext === 0) return '推算下次大約今天前後（僅供參考）。';
  return '推算的日子已經過 ' + (-ci.daysToNext) + ' 天（僅供參考，晚幾天很常見）。';
}

// 還沒上傳的生理期修改也算進來
function applyCycleOutbox(list) {
  var out = (list || []).map(function (c) { return Object.assign({}, c); });
  lsGet('outbox', []).forEach(function (j) {
    if (j.fn === 'apiSaveCycle') out = cyMerge(out, j.args[0]);
    else if (j.fn === 'apiDeleteCycle') out = out.filter(function (c) { return c.start !== j.args[0]; });
  });
  return out;
}
// 只更新有送來的欄位，跟後端一樣
function cyMerge(list, rec) {
  var out = list.filter(function (c) { return c.start !== rec.start; });
  var old = list.filter(function (c) { return c.start === rec.start; })[0] || { start: rec.start, end: '', flow: '', pain: '', note: '' };
  var n = Object.assign({}, old);
  ['end', 'flow', 'pain', 'note'].forEach(function (f) { if (rec[f] !== undefined) n[f] = rec[f]; });
  out.push(n);
  out.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  return out;
}
function cyQueue(rec) {
  rec.recorder = recorder();
  var key = 'cycle_' + rec.start;
  var old = lsGet('outbox', []).filter(function (j) { return j.key === key && j.fn === 'apiSaveCycle'; })[0];
  var merged = old ? Object.assign({}, old.args[0], rec) : rec;
  cySave(cyMerge(cyList(), rec));
  enqueue('apiSaveCycle', [merged], key);
}

// 今日頁最上面的溫和提示
function cycleNotice(b) {
  var ci = cyInfo(b.today), h = '';
  if (ci.onPeriod) h += '<div class="due">生理期第 ' + ci.day + ' 天：重訓重量先維持、不用加重，不舒服就少做一組或改做伸展。今天表現差不代表退步。</div>';
  else if (ci.soon) h += '<div class="due">生理期可能快來了' + (ci.daysToNext ? '（大約 ' + ci.daysToNext + ' 天後）' : '（就在這幾天）') + '，先準備好。</div>';
  else if (ci.pre) h += '<div class="due">經期前一週比較容易水腫，體重、腰圍偏高是正常的，不用緊張。</div>';
  return h;
}
// 今日頁下方的小卡
function renderCycleCard(b) {
  var ci = cyInfo(b.today);
  var h = '<div class="card"><div class="row between"><h2>生理期</h2><button class="btn small ghost" onclick="nav(\'progress\')">詳細記錄 ›</button></div>';
  if (ci.onPeriod) {
    h += '<p class="muted">目前是生理期第 ' + ci.day + ' 天' + (ci.cur.end ? '（已記錄結束日 ' + bdShort(ci.cur.end) + '）' : '，結束後回來按一下就好') + '。</p>';
    if (!ci.cur.end) h += '<button class="btn line" onclick="cyToday(\'end\',this)">今天結束了</button>';
  } else {
    var t = cyNextText(ci);
    h += '<p class="muted">' + esc(t || '來的第一天按一下，App 會記起來，之後就能提醒你。') + '</p>';
    if (ci.late) h += '<p class="muted">比推算的日子晚了 ' + ci.late + ' 天，可以先不用在意。</p>';
    h += '<button class="btn line" onclick="cyToday(\'start\',this)">今天開始了</button>';
  }
  return h + '</div>';
}
function cyToday(kind, btn) {
  var b = S.boot, ci = cyInfo(b.today);
  if (kind === 'start') {
    if (ci.onPeriod) { toast('今天已經在生理期內'); return; }
    cyQueue({ start: b.today });
    toast('已記錄今天開始');
  } else {
    if (!ci.cur) return;
    cyQueue({ start: ci.cur.start, end: b.today });
    toast('已記錄今天結束');
  }
  render();
}

// 進度頁的生理期卡
var CY_FLOW = ['少', '中', '多'];
var CY_PAIN = ['沒有', '輕微', '明顯', '很不舒服'];
function renderCycleFull(b) {
  var ci = cyInfo(b.today), list = cyList().slice().reverse();
  var ed = S.cyEdit ? cyList().filter(function (c) { return c.start === S.cyEdit; })[0] : (ci.cur || null);
  ed = ed || { start: b.today, end: '', flow: '', pain: '', note: '' };
  var h = '<div class="card"><h2>生理期</h2><p class="muted">這是私人資料，只存在試算表。' + esc(cyNextText(ci)) + '</p>';
  h += '<div class="setting"><span>開始日</span><input id="cyStart" type="date" value="' + esc(ed.start) + '"></div>';
  h += '<div class="setting"><span>結束日（可晚點補）</span><input id="cyEnd" type="date" value="' + esc(ed.end || '') + '"></div>';
  h += '<div class="setting"><span>量</span><select id="cyFlow" class="sel"><option value="">沒填</option>' +
    CY_FLOW.map(function (f) { return '<option' + (ed.flow === f ? ' selected' : '') + '>' + f + '</option>'; }).join('') + '</select></div>';
  h += '<div class="setting"><span>不舒服的程度</span><select id="cyPain" class="sel"><option value="">沒填</option>' +
    CY_PAIN.map(function (f, i) { return '<option value="' + i + '"' + (ed.pain !== '' && Number(ed.pain) === i ? ' selected' : '') + '>' + i + '　' + f + '</option>'; }).join('') + '</select></div>';
  h += '<div class="setting"><span>備註</span><input id="cyNote" style="width:190px" placeholder="例如：第二天腰痠" value="' + esc(ed.note || '') + '"></div>';
  h += '<div style="height:10px"></div><button class="btn big" onclick="cySaveForm(this)">儲存這次生理期</button>';
  if (list.length) {
    h += '<div style="height:10px"></div>';
    list.slice(0, 6).forEach(function (c) {
      var parts = [bdShort(c.start) + (c.end ? '–' + bdShort(c.end) : '（還沒填結束）')];
      if (c.flow) parts.push('量' + c.flow);
      if (c.pain !== '' && c.pain != null) parts.push('不舒服 ' + c.pain);
      if (c.note) parts.push(c.note);
      h += '<div class="hist row between"><span class="muted" style="flex:1">' + esc(parts.join('・')) + '</span>' +
        '<button class="btn small line" onclick="cyEditRow(\'' + esc(c.start) + '\')">編輯</button>' +
        '<button class="btn small line" onclick="cyDelete(\'' + esc(c.start) + '\',this)">刪除</button></div>';
    });
  }
  return h + '</div>';
}
function cyEditRow(start) { S.cyEdit = start; render(); window.scrollTo(0, document.getElementById('cyStart').getBoundingClientRect().top + window.pageYOffset - 80); }
function cySaveForm(btn) {
  var start = el('cyStart').value, end = el('cyEnd').value;
  if (!start) { toast('請選開始日'); return; }
  if (end && end < start) { toast('結束日不能比開始日早'); return; }
  var pain = el('cyPain').value;
  cyQueue({ start: start, end: end, flow: el('cyFlow').value, pain: pain === '' ? '' : Number(pain), note: el('cyNote').value.trim() });
  S.cyEdit = null;
  toast('已儲存'); render();
}
function cyDelete(start, btn) {
  if (!armed('cyd' + start, btn, '再按一次刪除')) return;
  cySave(cyList().filter(function (c) { return c.start !== start; }));
  enqueue('apiDeleteCycle', [start], 'cycle_' + start);
  S.cyEdit = null; render();
}

// 最近測量那一列的小標記
function bodyFlagPill(date) {
  var f = bodyFlag(date);
  return f === 'during' ? ' <span class="pill warn">生理期中</span>' : f === 'pre' ? ' <span class="pill warn">經期前，數字偏高正常</span>' : '';
}
function bodyFormHint(today) {
  var f = bodyFlag(today), ci = cyInfo(today);
  if (f === 'during' || ci.onPeriod) return '<div class="due">今天在生理期中，體重和腰圍容易偏高，量了會加上小標記，不用在意數字。</div>';
  if (f === 'pre' || ci.pre || ci.soon) return '<div class="due">現在接近經期，容易水腫，量到偏高是正常的，會加上小標記。</div>';
  return '';
}

// ── 每月身體照片 ──────────────────────────────────────
var ANGLES = [['front', '正面'], ['side', '側面'], ['back', '背面']];
// S.bph：{ date 要拍哪天, list 有拍過的日期, cache 'date|角度'→照片, fetching, shown 已解除模糊, cmp 對照設定 }
function bph() {
  if (!S.bph) S.bph = { date: '', list: null, cache: {}, fetching: {}, shown: {}, cmp: { a: '', b: '', angle: 'front' } };
  if (!S.bph.date && S.boot) S.bph.date = S.boot.today;
  return S.bph;
}
function bphLoad() {
  call('apiBodyPhotoList').then(function (l) { bph().list = l; if (S.page === 'progress') render(); }).catch(function () {});
}
// 某天各角度有沒有照片（伺服器的資料＋還沒上傳的修改）
function bphHas(date) {
  var st = { front: false, side: false, back: false };
  ((bph().list) || []).forEach(function (r) { if (r.date === date) ANGLES.forEach(function (a) { st[a[0]] = !!r[a[0]]; }); });
  lsGet('outbox', []).forEach(function (j) {
    if (j.fn === 'apiUploadBodyPhoto' && j.args[0] === date) st[j.args[1]] = true;
    if (j.fn === 'apiDeleteBodyPhoto' && j.args[0] === date) st[j.args[1]] = false;
  });
  return st;
}
function bphEnsure(date, angle) {
  var p = bph(), key = date + '|' + angle;
  if (p.cache[key] || p.fetching[key]) return;
  p.fetching[key] = 1;
  call('apiGetBodyPhoto', date, angle).then(function (r) {
    if (r && r.dataUrl) { p.cache[key] = r.dataUrl; delete p.fetching[key]; if (S.page === 'progress') render(); }
  }).catch(function () { setTimeout(function () { delete p.fetching[key]; }, 30000); });
}
function bphImg(date, angle, label) {
  var p = bph(), key = date + '|' + angle, d = p.cache[key];
  if (!d) {
    bphEnsure(date, angle);
    return '<div class="bp-box"><span class="muted">載入中…</span></div>';
  }
  var on = p.shown[key];
  return '<div class="bp-box" onclick="bphReveal(this,\'' + key + '\')"><img class="bp-img' + (on ? ' show' : '') + '" src="' + d + '" alt="' + esc(label) + '">' +
    '<span class="bp-tip"' + (on ? ' style="display:none"' : '') + '>點一下看清楚</span></div>';
}
function bphReveal(box, key) {
  var p = bph(), on = !p.shown[key]; p.shown[key] = on;
  box.querySelector('.bp-img').classList.toggle('show', on);
  box.querySelector('.bp-tip').style.display = on ? 'none' : '';
}

function renderPhotoCard(b) {
  var p = bph(), has = bphHas(p.date);
  var due = (b.due || []).some(function (d) { return d.id === 'photo'; });
  var h = '<div class="card"><h2>每月身體照片</h2><p class="muted">每月拍一次，跟量 InBody 同一天。照片存在雲端硬碟，預設模糊顯示，點一下才看得清楚。</p>';
  h += '<details' + (due ? ' open' : '') + '><summary>拍照小提醒（讓每個月拍得一樣）</summary><ul class="warm">' +
    '<li>同一個地點、同一盞燈，背景越單純越好</li><li>穿同一套貼身衣服（運動內衣＋短褲之類）</li>' +
    '<li>早上空腹、上完廁所後拍</li><li>手機放在同樣的高度（例如固定在腰到胸口之間），用相機的倒數計時拍</li>' +
    '<li>站直、手自然放兩側，每次都面向同一個方向</li></ul></details>';
  h += '<div class="setting"><span>拍攝日期</span><input id="bpDate" type="date" value="' + esc(p.date) + '" onchange="bphDate(this.value)"></div>';
  h += '<div class="bp-grid">';
  ANGLES.forEach(function (a) {
    var k = p.date + '|' + a[0];
    h += '<div class="bp-slot"><b>' + a[1] + '</b>';
    h += has[a[0]] ? bphImg(p.date, a[0], a[1]) : '<div class="bp-box"><span class="muted">還沒拍</span></div>';
    h += '<button class="btn small line" onclick="bphPick(\'' + a[0] + '\')">' + (has[a[0]] ? '換照片' : '拍照／選照片') + '</button>';
    if (has[a[0]]) h += '<button class="btn small line" style="margin-top:6px" onclick="bphRemove(\'' + a[0] + '\',this)">移除</button>';
    h += '</div>';
  });
  h += '</div><p class="muted" style="margin-top:8px">背面不想拍可以跳過。</p></div>';
  return h;
}
function bphDate(v) { if (!v) return; bph().date = v; render(); }
var bphAngle = 'front';
function bphPick(angle) { bphAngle = angle; var inp = el('bphotoIn'); inp.value = ''; inp.click(); }
function bphotoChosen(inp) {
  var file = inp.files && inp.files[0]; if (!file) return;
  var p = bph(), date = p.date, angle = bphAngle;
  shrinkPhoto(file, 1024, 0.72).then(function (d) {
    if (d.length > 450000) return shrinkPhoto(file, 800, 0.6);
    return d;
  }).then(function (d) {
    p.cache[date + '|' + angle] = d; delete p.shown[date + '|' + angle];
    enqueue('apiUploadBodyPhoto', [date, angle, d, recorder()], 'bphoto_' + date + '_' + angle);
    render(); toast('照片已存，會自動上傳');
  }).catch(function (err) { toast((err && err.message) || '照片處理失敗'); });
}
function bphRemove(angle, btn) {
  if (!armed('bp' + angle, btn, '再按一次移除')) return;
  var p = bph(), date = p.date;
  delete p.cache[date + '|' + angle];
  enqueue('apiDeleteBodyPhoto', [date, angle], 'bphoto_' + date + '_' + angle);
  render();
}

// 並排對照：挑兩個日期、一個角度
function renderPhotoCompare() {
  var p = bph(), angle = p.cmp.angle;
  var dates = [];
  var seen = {};
  (p.list || []).forEach(function (r) { if (r[angle]) { dates.push(r.date); seen[r.date] = 1; } });
  lsGet('outbox', []).forEach(function (j) {
    if (j.fn === 'apiUploadBodyPhoto' && j.args[1] === angle && !seen[j.args[0]]) { dates.push(j.args[0]); seen[j.args[0]] = 1; }
  });
  dates.sort();
  var h = '<div class="card"><h2>前後對照</h2>';
  h += '<div class="pk-cats">' + ANGLES.map(function (a) {
    return '<button class="pk-chip' + (a[0] === angle ? ' on' : '') + '" onclick="bphAngleSet(\'' + a[0] + '\')">' + a[1] + '</button>';
  }).join('') + '</div>';
  if (!p.list) return h + '<p class="muted">載入中…</p></div>';
  if (dates.length < 2) {
    return h + '<p class="muted">' + (dates.length ? '目前只有一個月的' + ANGLES.filter(function (a) { return a[0] === angle; })[0][1] + '照片，下個月再拍一次就能並排比較。' : '這個角度還沒有照片。') + '</p></div>';
  }
  var a = dates.indexOf(p.cmp.a) >= 0 ? p.cmp.a : dates[0];
  var bb = dates.indexOf(p.cmp.b) >= 0 ? p.cmp.b : dates[dates.length - 1];
  function sel(id, cur) {
    return '<select id="' + id + '" class="sel" onchange="bphCmpSet()">' + dates.map(function (d) {
      return '<option value="' + d + '"' + (d === cur ? ' selected' : '') + '>' + esc(d) + '</option>';
    }).join('') + '</select>';
  }
  h += '<div class="bp-cmp-pick">' + sel('cmpA', a) + '<span class="muted">對照</span>' + sel('cmpB', bb) + '</div>';
  h += '<div class="bp-grid2"><div>' + bphImg(a, angle, a) + '</div><div>' + bphImg(bb, angle, bb) + '</div></div>';
  h += '<p class="muted" style="margin-top:6px">每張點一下才會看清楚。距離 ' + bdDiff(a, bb) + ' 天。</p></div>';
  return h;
}
function bphAngleSet(a) { bph().cmp.angle = a; render(); }
function bphCmpSet() { var p = bph(); p.cmp.a = el('cmpA').value; p.cmp.b = el('cmpB').value; render(); }
