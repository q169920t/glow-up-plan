// 換動作、加做動作、自己新增動作（v2.5.0）
// 健身房沒有某個器材 → 菜單上的動作「換動作」，以後都改做選的那個（可以改回）。
// 想做菜單以外的動作 → 重訓頁最下面「加做其他動作」，也可以自己輸入名稱。
// 狀態放在 app.js 的 S：S.ep（挑動作視窗）、S.exLib（設定頁用的動作清單）
// 挑動作視窗和飲食的挑食物視窗共用 #pickBack。

var EQUIPS = ['機器', '啞鈴', '槓鈴', '徒手', '計時'];

function epLib() {
  return (S.ep && S.ep.from === 'train' && S.session && S.session.lib) || S.exLib || null;
}
function epFind(id) { return (epLib() || []).filter(function (x) { return x.id === id; })[0]; }
function epSub(x) {
  return x.equip + '・' + x.sets + ' 組 × ' + x.min + (x.max !== x.min ? '–' + x.max : '') + ' ' + x.unit + (x.perSide ? '（每邊）' : '');
}

// mode：'swap'（換掉菜單上的 slotId）或 'add'（這次訓練加做）；from：'train' 或 'settings'
function openExPick(mode, slotId, from) {
  S.ep = { mode: mode, slotId: slotId || '', from: from || 'train', busy: false };
  var box = el('pickBack');
  box.innerHTML = '<div class="pk-sheet" id="pickSheet"></div>';
  box.style.display = 'flex';
  document.documentElement.classList.add('mv-open');
  if (!epLib()) {
    el('pickSheet').innerHTML = '<p class="muted">載入動作清單中…</p>';
    call('apiExerciseList').then(function (r) {
      S.exLib = r.lib; if (S.session) S.session.lib = r.lib;
      if (S.ep) drawExPick();
    }).catch(function (err) {
      if (S.ep) el('pickSheet').innerHTML = '<p class="muted">需要網路才能換動作或加做。' + esc(err && err.message === 'NET' ? '' : (err && err.message) || '') + '</p>' +
        '<button class="btn big" onclick="closeExPick()">關閉</button>';
    });
    return;
  }
  drawExPick();
}
function closeExPick() {
  el('pickBack').style.display = 'none'; el('pickBack').innerHTML = '';
  document.documentElement.classList.remove('mv-open');
  S.ep = null;
  var y = window.scrollY; render(); window.scrollTo(0, y);
}

function drawExPick() {
  var p = S.ep, lib = epLib() || [];
  var slot = p.mode === 'swap' ? epFind(p.slotId) : null;
  var cur = slot && slot.swapTo && slot.swapTo !== '-' ? epFind(slot.swapTo) : null;
  var day = slot ? slot.day : (S.session ? S.session.day : '');
  var h = '<div class="mv-head"><b>' + (slot ? '換掉「' + esc(slot.name) + '」' : '加做其他動作') + '</b>' +
    '<button class="mv-x" onclick="closeExPick()" aria-label="關閉">&#x2715;&#xFE0E;</button></div>';
  var hide = {};
  if (slot) {
    h += '<p class="muted">健身房沒有這個器材，或做了會不舒服，就換一個。選好之後，以後每次 ' + esc(day) + ' 日都會改做這個；想改回來，在這裡或「設定 → 器材與動作」都可以。</p>';
    if (cur) h += '<p class="muted">目前改做：<b>' + esc(cur.name) + '</b></p>';
    if (slot.swapTo) h += epItem('', '改回原本的「' + slot.name + '」', '照原本菜單做');
    if (slot.swapTo !== '-') h += epItem('-', '先不做這個動作', '健身房沒有、也不想換的時候');
    hide[slot.id] = 1;
    if (cur) hide[cur.id] = 1;
  } else {
    h += '<p class="muted">只加在今天這一次，下次不會自動出現。做過的動作會記住重量，下次加做時會提醒要不要加重。</p>';
    (S.session ? S.session.plan : []).forEach(function (e) { hide[e.id] = 1; });
  }
  var alts = slot ? (slot.alts || []).filter(function (id) { return !hide[id] && epFind(id); }) : [];
  if (alts.length) {
    h += '<h3 class="ep-h">建議替代</h3>';
    alts.forEach(function (id) { var x = epFind(id); hide[id] = 1; h += epItem(x.id, x.name, epSub(x)); });
  }
  var gym = lib.filter(function (x) { return x.gym && !hide[x.id]; });
  if (gym.length) {
    h += '<h3 class="ep-h">這間健身房的機器</h3>';
    gym.forEach(function (x) { hide[x.id] = 1; h += epItem(x.id, x.name, epSub(x)); });
  }
  // 換動作時不列 A/B 菜單上的動作（避免同一天做兩次）；加做時可以加另一天的動作
  var rest = lib.filter(function (x) {
    if (hide[x.id]) return false;
    if (x.day === 'A' || x.day === 'B') return !slot && x.day !== day;
    return true;
  });
  if (rest.length) {
    h += '<h3 class="ep-h">' + (slot ? '其他動作' : '其他動作（含另一天的菜單）') + '</h3>';
    rest.forEach(function (x) { h += epItem(x.id, x.name, epSub(x) + (x.day === 'A' || x.day === 'B' ? '・' + x.day + ' 日菜單' : '')); });
  }
  h += '<details class="pk-custom"' + (lib.length ? '' : ' open') + '><summary>找不到？自己輸入一個動作</summary>' +
    '<div class="setting"><span>動作名稱</span><input id="cxName" style="width:180px" placeholder="例如：史密斯深蹲"></div>' +
    '<div class="setting"><span>器材</span><select id="cxEquip" class="sel">' + EQUIPS.map(function (q) { return '<option>' + q + '</option>'; }).join('') + '</select></div>' +
    '<div class="setting"><span>算次數還是秒數</span><select id="cxUnit" class="sel" onchange="cxUnitChanged()"><option value="下">次數（下）</option><option value="秒">秒數（例如棒式）</option></select></div>' +
    '<div class="setting"><span>組數</span><input id="cxSets" inputmode="numeric" value="3"></div>' +
    '<div class="setting"><span>每組最少</span><input id="cxMin" inputmode="numeric" value="10"></div>' +
    '<div class="setting"><span>每組最多</span><input id="cxMax" inputmode="numeric" value="12"></div>' +
    '<div class="setting"><span>左右邊分開做</span><input id="cxSide" type="checkbox" style="width:24px;height:24px"></div>' +
    '<div class="setting"><span>這間健身房的機器</span><input id="cxGym" type="checkbox" style="width:24px;height:24px"></div>' +
    '<p class="muted">會存進動作清單，下次可以直接選。重量和次數一樣會記錄、會提醒加重。</p>' +
    '<button class="btn big" onclick="addCustomEx(this)">' + (slot ? '換成這個動作' : '加進今天') + '</button></details>';
  h += '<div style="height:12px"></div><button class="btn big ghost" onclick="closeExPick()">取消</button>';
  el('pickSheet').innerHTML = h;
}
function epItem(id, name, sub) {
  return '<button class="pk-item" onclick="epPick(this.getAttribute(\'data-id\'))" data-id="' + esc(id) + '">' +
    '<span class="grow"><b>' + esc(name) + '</b><br><span class="muted">' + esc(sub) + '</span></span>' +
    (window.MOVES && window.MOVES.keyFor(name, id) ? '<span class="pill">有圖解</span>' : '') + '</button>';
}
function cxUnitChanged() {
  var sec = el('cxUnit').value === '秒';
  el('cxMin').value = sec ? 30 : 10; el('cxMax').value = sec ? 45 : 12;
  if (sec) el('cxEquip').value = '計時';
}

function epBusy(on) {
  if (!S.ep) return false;
  if (on && S.ep.busy) return false;
  S.ep.busy = on;
  Array.prototype.forEach.call(document.querySelectorAll('#pickSheet button'), function (b) { b.disabled = on; });
  return true;
}
function epFail(err) {
  epBusy(false);
  var m = (err && err.message) || '';
  toast(m === 'NET' ? '需要網路才能換動作或加做，等有網路再試' : '沒有成功：' + m, 3500);
}
// 換動作或加做完成後，更新畫面
function epDone(data, msg) {
  if (S.ep && S.ep.from === 'train' && data && data.plan) {
    S.session = mergeLocalSets(data); lsSet('session', S.session);
    if (data.lib) S.exLib = data.lib;
  } else if (data && data.lib) {
    S.exLib = data.lib;
    if (S.session) S.session.lib = data.lib;
  }
  closeExPick();
  toast(msg, 2600);
}

function epPick(id) {
  var p = S.ep; if (!p || !epBusy(true)) return;
  var x = epFind(id), slot = epFind(p.slotId);
  var sid = p.from === 'train' && S.session ? S.session.sid : '';
  if (p.mode === 'swap') {
    call('apiSwapExercise', p.slotId, id, sid).then(function (data) {
      epDone(data, id === '-' ? '已拿掉「' + (slot ? slot.name : '') + '」，以後也先不做' :
        id === '' ? '已改回「' + (slot ? slot.name : '') + '」' : '以後都改做「' + (x ? x.name : '') + '」');
    }).catch(epFail);
  } else {
    call('apiAddExtra', sid, id).then(function (data) {
      epDone(data, '已加做「' + (x ? x.name : '') + '」');
      setTimeout(function () { var c = el('ex_' + id); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'center' }); }, 50);
    }).catch(epFail);
  }
}

function addCustomEx(btn) {
  var p = S.ep; if (!p) return;
  var def = {
    name: el('cxName').value.trim(), equip: el('cxEquip').value, unit: el('cxUnit').value,
    sets: Number(el('cxSets').value), min: Number(el('cxMin').value), max: Number(el('cxMax').value),
    perSide: el('cxSide').checked, gym: el('cxGym').checked
  };
  if (!def.name) { toast('請填動作名稱'); el('cxName').focus(); return; }
  if ([def.sets, def.min, def.max].some(function (n) { return !n || isNaN(n) || n < 1; })) { toast('組數和次數請填 1 以上的數字'); return; }
  if (def.max < def.min) { var t = def.min; def.min = def.max; def.max = t; }
  if (!epBusy(true)) return;
  var sid = p.from === 'train' && S.session ? S.session.sid : '';
  var opt = p.mode === 'swap' ? { slotId: p.slotId, sid: sid } : { sid: sid };
  call('apiAddCustomExercise', def, opt).then(function (r) {
    epDone(r.data, p.mode === 'swap' ? '以後都改做「' + def.name + '」' : '已加做「' + def.name + '」');
  }).catch(epFail);
}

function removeExtra(btn, exId) {
  if (!armed('rmx_' + exId, btn, '確定拿掉？再按一次')) return;
  btn.disabled = true;
  call('apiRemoveExtra', S.session.sid, exId).then(function (data) {
    S.session = mergeLocalSets(data); lsSet('session', S.session);
    var y = window.scrollY; render(); window.scrollTo(0, y);
    toast('已拿掉');
  }).catch(function (err) { btn.disabled = false; toast(err && err.message === 'NET' ? '需要網路才能拿掉' : (err && err.message)); });
}

// ── 設定頁：器材與動作 ─────────────────────────────────
function loadExList() {
  call('apiExerciseList').then(function (r) { S.exLib = r.lib; if (S.page === 'settings') { var y = window.scrollY; render(); window.scrollTo(0, y); } })
    .catch(function () {});
}
function renderGymCard() {
  var h = '<div class="card"><h2>器材與動作</h2><p class="muted">健身房沒有某個器材時，按「換」選別的動作，以後的菜單就會自動換掉，也可以先不做。訓練中每個動作下面也有「換動作」。</p>';
  var lib = S.exLib;
  if (!lib) return h + '<p class="muted">載入中…</p></div>';
  function nameOf(id) { var x = lib.filter(function (y) { return y.id === id; })[0]; return x ? x.name : id; }
  ['A', 'B'].forEach(function (d) {
    h += '<h3 class="ep-h">' + d + ' 日' + dayName(d) + '</h3>';
    lib.filter(function (x) { return x.day === d; }).sort(function (a, b) { return a.order - b.order; }).forEach(function (x) {
      var now = x.swapTo === '-' ? '<span class="pill warn">先不做</span>' :
        x.swapTo ? '<span class="pill ok">改做：' + esc(nameOf(x.swapTo)) + '</span>' : '';
      h += '<div class="setting"><span class="grow"><span' + (x.swapTo ? ' class="strike"' : '') + '>' + esc(x.name) + '</span>' + (now ? '<br>' + now : '') + '</span>' +
        '<button class="btn small line" onclick="openExPick(\'swap\',\'' + esc(x.id) + '\',\'settings\')">換</button></div>';
    });
  });
  return h + '</div>';
}
