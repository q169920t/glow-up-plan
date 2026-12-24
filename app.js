// 養成計畫 PWA 前端
var APP_VER = 'v2.7.0';
var LS = window.localStorage;

// 金鑰(k)與 API 位置(d)：第一次從網址 # 後面讀取並存在這台手機，不會傳到 GitHub。
function readHashCreds(str) {
  var m = {};
  String(str || '').replace(/^.*#/, '').split('&').forEach(function (p) {
    var kv = p.split('='); if (kv[0]) m[kv[0]] = decodeURIComponent(kv[1] || '');
  });
  return (m.k && m.d) ? { k: m.k, d: m.d } : null;
}
(function () {
  var c = readHashCreds(location.hash);
  if (c) { LS.setItem('cred_k', c.k); LS.setItem('cred_d', c.d); }
})();
var K = LS.getItem('cred_k') || '';
function apiUrl() { return 'https://script.google.com/macros/s/' + LS.getItem('cred_d') + '/exec'; }
function pin() { return LS.getItem('pin') || ''; }

if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}

// ── 狀態 ──────────────────────────────────────────────
var S = { draft: {}, page: 'today', boot: null, session: null, history: null, settings: null, sheetUrl: '', armed: {}, food: null, photos: {}, pick: null, aiBusy: {}, aiNote: {}, aiServ: {}, ep: null, exLib: null, exMenu: '', cardioKind: '' };

function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function el(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function names() {
  var st = (S.boot && S.boot.settings) || {};
  return { user: st.userName || LS.getItem('name_user') || '我', helper: st.helperName || LS.getItem('name_helper') || '代記' };
}
function recorder() { return LS.getItem('recorder') || names().user; }
// 動作圖解按鈕（moves.js）
function mvBtn(name, id, label) { return window.MOVES ? window.MOVES.btn(name, id, label) : ''; }
function lsGet(k, d) { try { var v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function lsSet(k, v) { try { LS.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

var toastTimer = null;
function toast(msg, ms) {
  var t = el('toast'); t.textContent = msg; t.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.style.display = 'none'; }, ms || 2200);
}

// ── 後端呼叫 ───────────────────────────────────────────
function call(fn) {
  var args = Array.prototype.slice.call(arguments, 1);
  return fetch(apiUrl(), {
    redirect: 'follow',
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ fn: fn, k: K, pin: pin(), args: args })
  }).catch(function () {
    throw new Error('NET');
  }).then(function (r) {
    if (!r.ok) throw new Error('網路錯誤（' + r.status + '）');
    return r.json().catch(function () { throw new Error('API 回應不是資料，請確認部署的「誰可以存取」是「所有人」。'); });
  }).then(function (res) {
    if (res.ok) return res.data;
    var msg = res.error || '發生錯誤';
    if (/^PIN_(WRONG|NOT_SET)/.test(msg)) { LS.removeItem('pin'); if (!pinActive) showPin(); }
    throw new Error(msg);
  });
}

// 離線容錯：寫入先放進 outbox，依序送出；失敗就留著，有網路再送。
var flushing = false;
function enqueue(fn, args, mergeKey) {
  var box = lsGet('outbox', []);
  if (mergeKey) box = box.filter(function (j) { return j.key !== mergeKey; });
  box.push({ fn: fn, args: args, key: mergeKey || '' });
  if (!lsSet('outbox', box)) toast('手機儲存空間不足，這筆記錄沒有存到', 3500);
  updateSync();
  flush();
}
function flush() {
  if (flushing) return;
  var box = lsGet('outbox', []);
  if (!box.length) { updateSync(); return; }
  flushing = true;
  var job = box[0];
  call.apply(null, [job.fn].concat(job.args)).then(function () {
    var b = lsGet('outbox', []);
    if (b.length && b[0].fn === job.fn && JSON.stringify(b[0].args) === JSON.stringify(job.args)) b.shift();
    else b = b.filter(function (j) { return JSON.stringify(j) !== JSON.stringify(job); });
    lsSet('outbox', b);
    if (job.key && job.key.indexOf('checkin_') === 0 && !b.some(function (j) { return j.key === job.key; })) LS.removeItem(job.key);
    flushing = false;
    flush();
  }).catch(function (err) {
    flushing = false;
    updateSync();
    var msg = (err && err.message) || '';
    if (/^PIN_/.test(msg)) {
      setTimeout(flush, 60000);
    } else if (/連結無效|找不到|不能|不支援/.test(msg)) {
      // 永久性錯誤，丟掉這筆避免卡住
      var b = lsGet('outbox', []); b.shift(); lsSet('outbox', b);
      toast(msg, 3500); flush();
    } else {
      setTimeout(flush, 15000);
    }
  });
}
function updateSync() {
  var n = lsGet('outbox', []).length;
  var s = el('syncState');
  if (!s) return;
  s.textContent = n ? ('尚有 ' + n + ' 筆等待上傳') : '已同步';
  s.className = 'sync' + (n ? ' pending' : '');
}
window.addEventListener('online', flush);
setInterval(flush, 30000);

// 注音輸入：組字中不觸發自動儲存
var imeComposing = false;
document.addEventListener('compositionstart', function () { imeComposing = true; });
document.addEventListener('compositionend', function (e) {
  imeComposing = false;
  if (e.target && e.target.dispatchEvent) e.target.dispatchEvent(new Event('input', { bubbles: true }));
});

// 記住重訓頁還沒按 ✓ 的輸入，重新繪製時不會消失
document.addEventListener('input', function (e) {
  var id = e.target && e.target.id;
  if (id && /^[wr]_/.test(id)) S.draft[id] = e.target.value;
});

// 兩段式確認（iframe 內不能用 confirm）
function armed(key, btn, armText) {
  if (S.armed[key]) { delete S.armed[key]; return true; }
  S.armed[key] = btn.textContent;
  btn.textContent = armText;
  btn.classList.add('warn');
  setTimeout(function () {
    if (S.armed[key]) { btn.textContent = S.armed[key]; btn.classList.remove('warn'); delete S.armed[key]; }
  }, 4000);
  return false;
}

// ── 導覽 ──────────────────────────────────────────────
function nav(page) {
  S.page = page;
  Array.prototype.forEach.call(document.querySelectorAll('nav button'), function (b) {
    b.classList.toggle('on', b.getAttribute('data-page') === page);
  });
  render();
  window.scrollTo(0, 0);
  if (page === 'train') { S.cardioKind = ''; loadTrain(); }
  if (page === 'settings') { loadSettings(); loadExList(); }
  if (page === 'progress') loadBody();
  if (page === 'food') loadFood(foodToday());
}
el('nav').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (b) nav(b.getAttribute('data-page'));
});
el('who').addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  var n = names(), who = b.getAttribute('data-who') === 'helper' ? n.helper : n.user;
  LS.setItem('recorder', who); renderWho();
  toast(who === n.user ? '目前由' + n.user + '記錄' : '目前由' + n.helper + '代記');
});
function renderWho() {
  var n = names();
  if (S.boot) { LS.setItem('name_user', n.user); LS.setItem('name_helper', n.helper); }
  el('title').textContent = (S.boot ? n.user : '') + '養成計畫';
  document.title = el('title').textContent;
  Array.prototype.forEach.call(document.querySelectorAll('#who button'), function (b) {
    var helper = b.getAttribute('data-who') === 'helper';
    b.textContent = helper ? (S.boot ? n.helper + '代記' : '代記') : n.user;
    b.classList.toggle('on', (helper ? n.helper : n.user) === recorder());
  });
}

function render() {
  var m = el('main');
  if (S.page === 'today') m.innerHTML = renderToday();
  else if (S.page === 'train') m.innerHTML = renderTrain();
  else if (S.page === 'food') m.innerHTML = renderFood();
  else if (S.page === 'progress') m.innerHTML = renderProgress();
  else if (S.page === 'settings') m.innerHTML = renderSettings();
  updateSync();
  renderWho();
  var b = S.boot;
  el('subtitle').textContent = b ? ('第 ' + b.week + ' 週' + (b.isDeload ? '・減量週' : '') + '・' + fmtDate(b.today)) : '載入中…';
}
function fmtDate(s) {
  var d = new Date(s + 'T00:00:00');
  return (d.getMonth() + 1) + '/' + d.getDate() + '（' + '日一二三四五六'.charAt(d.getDay()) + '）';
}

// ── 啟動 ──────────────────────────────────────────────
function boot() {
  renderWho();
  if (!K || !LS.getItem('cred_d')) { showLinkScreen(); return Promise.resolve(); }
  if (!pin()) { showPin(); return Promise.resolve(); }
  el('nav').style.display = '';
  var cached = lsGet('boot', null);
  if (cached && cached.today === todayStr()) { S.boot = cached; render(); }
  return call('apiBootstrap', todayStr()).then(function (b) {
    // 本機尚未上傳的打卡以本機為準
    var local = lsGet('checkin_' + b.today, null);
    if (local) b.checkin = Object.assign({}, b.checkin || {}, local);
    var pend = lsGet('outbox', []);
    if (b.activeSession && pend.some(function (j) { return j.fn === 'apiFinishSession' && j.args[0] === b.activeSession.sid; })) {
      b.activeSession = null; b.trainedToday = true;
    }
    // 還沒上傳的飲食修改，今日摘要也要算進去
    pend.forEach(function (j) {
      if (j.fn !== 'apiSaveMeal' || j.args[0].date !== b.today) return;
      var r = j.args[0];
      b.meals = (b.meals || []).filter(function (x) { return x.meal !== r.meal; });
      b.meals.push({ date: r.date, meal: r.meal, items: r.items, protein: r.protein, kcal: r.kcal, veg: r.veg, carb: r.carb, oil: r.oil, photo: '', recorder: r.recorder });
    });
    b.cycles = applyCycleOutbox(b.cycles || []);
    S.boot = b; lsSet('boot', b);
    if (S.page === 'today' || !cached) render();
  }).catch(function (err) {
    if (/^PIN_/.test((err && err.message) || '')) return;
    if (!S.boot) el('main').innerHTML = '<div class="card"><h2>無法載入</h2><p class="muted">' + netHelp(err) + '</p><button class="btn" onclick="boot()">重試</button></div>';
    else toast('目前離線，顯示上次的資料');
  });
}

// ── 今日頁 ────────────────────────────────────────────
function renderToday() {
  var b = S.boot;
  if (!b) return '<div class="loading">載入中…</div>';
  var c = b.checkin || {};
  var h = '';
  h += '<div class="stats" style="margin-bottom:12px">' +
    '<div class="stat"><b>' + b.streak + '</b><span>連續打卡天數</span></div>' +
    '<div class="stat"><b>' + b.weekSessions + '/' + b.weeklyTarget + '</b><span>本週重訓</span></div>' +
    '<div class="stat"><b>' + b.totalSessions + '</b><span>累積訓練</span></div></div>';

  (b.due || []).forEach(function (d) {
    var go = (d.id === 'waist' || d.id === 'inbody' || d.id === 'photo') ? ' onclick="nav(\'progress\')" style="cursor:pointer"' : '';
    h += '<div class="due"' + go + '>' + esc(d.text) + (go ? ' ›' : '') + '</div>';
  });
  if (b.deloadNextWeek && !b.isDeload) h += '<div class="due">下週是減量週，這週照常努力。</div>';
  h += cycleNotice(b);
  var onPeriod = cyInfo(b.today).onPeriod;

  // 重訓卡
  h += '<div class="card"><div class="row between"><h2>重訓</h2>';
  if (b.isDeload) h += '<span class="pill warn">減量週</span>';
  h += '</div>';
  if (b.activeSession) {
    h += '<p class="muted">' + fmtDate(b.activeSession.date) + ' 的 ' + b.activeSession.day + ' 日還沒結束。</p>' +
      '<button class="btn big" onclick="nav(\'train\')">繼續訓練</button>';
  } else if (b.trainedToday) {
    h += '<p>今天練完了，做得好！</p><p class="muted">下次排 ' + b.nextDay + ' 日' + dayName(b.nextDay) + '。記得兩次訓練之間休息一天。</p>';
  } else {
    var left = b.weeklyTarget - b.weekSessions;
    h += '<p class="muted">下一次排到 <b style="color:var(--ink)">' + b.nextDay + ' 日' + dayName(b.nextDay) + '</b>。' +
      (left > 0 ? (onPeriod ? '本週還差 ' + left + ' 次，這幾天有力氣再練就好，不用勉強。' : '本週還差 ' + left + ' 次。') : '本週目標已達成！') + '</p>';
    if (b.trainedYesterday) h += '<div class="due">昨天練過了，建議今天休息、走走路。真的要練請按兩次。</div>';
    h += '<button class="btn big" id="startBtn" onclick="startTraining(this)">今天要練</button>';
  }
  h += '</div>';
  h += renderWeekCard(b);

  // 每日打卡
  var steps = c.steps === '' || c.steps == null ? '' : c.steps;
  var stepPct = steps === '' ? 0 : Math.min(100, Math.round(steps / b.stepTarget * 100));
  var water = Number(c.water) || 0, waterGoal = Number(b.settings.waterGoal) || 2000;
  var fruit = Number(c.fruit) || 0, treat = Number(c.treat) || 0;
  var weekTreat = weekTreatCount(b, treat);
  h += '<div class="card"><div class="row between"><h2>每日打卡</h2><span class="sync" id="syncState"></span></div>';
  h += '<div class="field" style="display:block"><div class="row between"><label>步數</label>' +
    '<input class="num" id="ciSteps" inputmode="numeric" pattern="[0-9]*" placeholder="輸入步數" value="' + esc(steps) + '" oninput="onCheckinInput()"></div>' +
    '<div class="row between muted" style="margin-top:4px"><span>本週目標 ' + b.stepTarget.toLocaleString() + ' 步</span><span>' + stepPct + '%</span></div>' +
    '<div class="bar' + (stepPct >= 100 ? ' ok' : '') + '"><i style="width:' + stepPct + '%"></i></div></div>';
  h += '<div class="field"><div><label>5 分鐘伸展</label><div class="muted">髖屈肌伸展、臀橋、坐姿調整</div>' +
    '<div class="mv-chips">' + mvBtn('弓箭步髖屈肌伸展', '', '髖屈肌伸展') + mvBtn('臀橋', '', '臀橋') + mvBtn('坐姿調整', '', '坐姿') + '</div></div>' +
    '<button class="toggle' + (c.stretch === '是' ? ' on' : '') + '" onclick="toggleStretch()">' + (c.stretch === '是' ? '完成' : '還沒') + '</button></div>';
  h += '<div class="field"><div><label>喝水</label><div class="muted">' + water + ' / ' + waterGoal + ' ml</div></div>' +
    '<div class="stepper"><button onclick="bump(\'water\',-250)">−</button><b>' + water + '</b><button onclick="bump(\'water\',250)">+</button></div></div>';
  h += '<div class="field"><div><label>水果</label><div class="muted">每天 2 份，一份一個拳頭</div></div>' +
    '<div class="stepper"><button onclick="bump(\'fruit\',-1)">−</button><b>' + fruit + ' 份</b><button onclick="bump(\'fruit\',1)">+</button></div></div>';
  h += '<div class="field"><div><label>手搖飲或甜點</label><div class="muted">本週 ' + weekTreat + ' 次（每週最多 1 次）</div></div>' +
    '<div class="stepper"><button onclick="bump(\'treat\',-1)">−</button><b>' + treat + ' 次</b><button onclick="bump(\'treat\',1)">+</button></div></div>';
  if (weekTreat > 1) h += '<div class="due">本週手搖飲和甜點已經 ' + weekTreat + ' 次，接下來改喝無糖茶或黑咖啡吧。</div>';
  h += '<div style="padding-top:10px"><label style="font-weight:600">今天的心情或身體狀況</label>' +
    '<textarea id="ciNote" placeholder="例如：今天腿很痠、睡不好" oninput="onCheckinInput()">' + esc(c.note || '') + '</textarea></div>';
  h += '</div>';

  h += renderFoodSummaryCard(b);
  h += renderCycleCard(b);
  return h;
}
function dayName(d) {
  if (menuIsMin()) return d === 'A' ? '（胸推、下拉日）' : '（肩推、划船日）';
  return d === 'A' ? '（深蹲日）' : '（臀推日）';
}

function weekTreatCount(b, todayTreat) {
  var start = weekStart(b.today), n = Number(todayTreat) || 0;
  (b.recentCheckins || []).forEach(function (r) {
    if (r.date !== b.today && r.date >= start && r.date < b.today) n += Number(r.treat) || 0;
  });
  return n;
}
function weekStart(s) {
  var d = new Date(s + 'T00:00:00'); var dow = d.getDay(); var back = dow === 0 ? 6 : dow - 1;
  d.setDate(d.getDate() - back);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function checkinState() {
  var b = S.boot; b.checkin = b.checkin || { date: b.today };
  return b.checkin;
}
function saveCheckin(fields, date) {
  var b = S.boot;
  date = date || b.today;
  var local = lsGet('checkin_' + date, {});
  Object.keys(fields).forEach(function (k) { local[k] = fields[k]; });
  lsSet('checkin_' + date, local);
  if (date === b.today) {
    var c = checkinState();
    Object.keys(fields).forEach(function (k) { c[k] = fields[k]; });
    lsSet('boot', b);
  }
  var rec = Object.assign({ date: date, recorder: recorder() }, local);
  enqueue('apiSaveCheckin', [rec], 'checkin_' + date);
}
var ciTimer = null;
function onCheckinInput() {
  if (imeComposing) return;
  clearTimeout(ciTimer);
  ciTimer = setTimeout(function () {
    var v = el('ciSteps').value.replace(/[^0-9]/g, '');
    saveCheckin({ steps: v === '' ? '' : Number(v), note: el('ciNote').value });
    var b = S.boot, pct = v === '' ? 0 : Math.min(100, Math.round(Number(v) / b.stepTarget * 100));
    if (pct >= 100 && !S.stepCheered) { S.stepCheered = true; toast('今天步數達標！'); }
  }, 800);
}
function toggleStretch() {
  var c = checkinState();
  saveCheckin({ stretch: c.stretch === '是' ? '否' : '是' });
  render();
}
function bump(field, delta) {
  var c = checkinState();
  var v = Math.max(0, (Number(c[field]) || 0) + delta);
  var o = {}; o[field] = v; saveCheckin(o);
  render();
}

// ── 重訓頁 ────────────────────────────────────────────
function startTraining(btn) {
  var b = S.boot;
  if (b.trainedYesterday && !armed('start', btn, '昨天練過，確定要練？再按一次')) return;
  btn.disabled = true; btn.textContent = '準備菜單中…';
  unlockAudio();
  call('apiStartSession', b.today, recorder(), '').then(function (s) {
    S.session = s; b.activeSession = { sid: s.sid, date: s.date, day: s.day }; lsSet('boot', b);
    lsSet('session', s);
    nav('train');
  }).catch(function (err) { btn.disabled = false; btn.textContent = '今天要練'; toast('無法開始：' + (err && err.message)); });
}

function loadTrain() {
  var b = S.boot;
  if (b && b.activeSession) {
    var cached = lsGet('session', null);
    if (cached && cached.sid === b.activeSession.sid) { S.session = mergeLocalSets(cached); render(); }
    call('apiGetSession', b.activeSession.sid).then(function (s) {
      S.session = mergeLocalSets(s); lsSet('session', S.session); if (S.page === 'train') render();
    }).catch(function () { if (!S.session) toast('離線中，無法載入菜單'); });
  } else {
    S.session = null;
    call('apiHistory', 10).then(function (h) { S.history = h; if (S.page === 'train') render(); }).catch(function () {});
  }
}
// 還沒上傳的組數以本機為準
function mergeLocalSets(s) {
  var box = lsGet('outbox', []);
  box.forEach(function (j) {
    if (j.fn !== 'apiSaveSet' || j.args[0].sid !== s.sid) return;
    var r = j.args[0];
    s.plan.forEach(function (ex) {
      if (ex.id !== r.exId) return;
      ex.logged = ex.logged.filter(function (l) { return l.setNo !== r.setNo; });
      ex.logged.push({ setNo: r.setNo, weight: r.weight, reps: r.reps, pain: r.pain });
    });
  });
  return s;
}

function renderTrain() {
  var b = S.boot;
  if (!b) return '<div class="loading">載入中…</div>';
  if (!b.activeSession) {
    var h = '<div class="card"><h2>' + (b.trainedToday ? '今天練完了' : '還沒開始訓練') + '</h2>' +
      '<p class="muted">下一次是 ' + b.nextDay + ' 日' + dayName(b.nextDay) + '。本週 ' + b.weekSessions + '/' + b.weeklyTarget + ' 次。</p>';
    if (!b.trainedToday) h += '<button class="btn big" onclick="startTraining(this)">今天要練</button>';
    h += '</div>';
    h += '<div class="card"><h2>最近的訓練</h2>';
    if (!S.history) h += '<p class="muted">載入中…</p>';
    else if (!S.history.length) h += '<p class="muted">還沒有記錄。第一次訓練完成後會出現在這裡。</p>';
    else S.history.forEach(function (x) {
      h += '<div class="hist"><b>' + fmtDate(x.date) + '・' + x.day + ' 日</b>' + (x.deload ? ' <span class="pill warn">減量</span>' : '') +
        x.items.map(function (i) { return '<div class="muted">' + esc(i.name) + '：' + esc(i.sets.join('、')) + '</div>'; }).join('') +
        (x.cardio ? '<div class="muted">踩階梯：' + esc(x.cardio) + '</div>' : '') + '</div>';
    });
    return h + '</div>' + moveLibrary();
  }
  var s = S.session;
  if (!s) return '<div class="loading">載入菜單中…</div>';
  var anyLogged = s.plan.some(function (e) { return e.logged.length; });
  var h2 = '<div class="card"><div class="row between"><h2>' + s.day + ' 日' + dayName(s.day) + '</h2>' +
    (s.deload ? '<span class="pill warn">減量週</span>' : '<span class="pill">第 ' + s.week + ' 週</span>') + '</div>' +
    '<div class="row between"><span class="sync" id="syncState"></span>' +
    (anyLogged ? '' : '<button class="btn small line" onclick="switchDay(this)">改練 ' + (s.day === 'A' ? 'B' : 'A') + ' 日</button>') + '</div></div>';

  if (s.onPeriod) h2 += '<div class="due">今天是生理期：重量先維持、不用加重，次數做得到的就好，不舒服可以少做一組。表現差不代表退步。</div>';
  h2 += '<div class="card"><details' + (anyLogged ? '' : ' open') + '><summary>熱身 8–10 分鐘</summary><ul class="warm">' +
    [['飛輪或跑步機快走 5 分鐘', '快走'], ['徒手深蹲 10 下 × 2 組', '徒手深蹲'], ['臀橋 15 下 × 2 組', '臀橋'], ['貓牛式 10 下 × 2 組', '貓牛式']].map(function (w) {
      return '<li><span>' + w[0] + '</span>' + mvBtn(w[1]) + '</li>';
    }).join('') + '</ul></details></div>';

  h2 += renderSessionCats(s);
  s.plan.forEach(function (ex, i) { h2 += renderExercise(ex, i); });
  if (s.skipped && s.skipped.length) h2 += '<p class="muted" style="margin:0 4px 12px">先不做：' + esc(s.skipped.map(function (x) { return x.name; }).join('、')) + '（在「設定 → 器材與動作」可以改回）</p>';
  h2 += '<div class="card"><button class="btn big ghost" onclick="openExPick(\'add\')">＋ 加做其他動作</button>' +
    '<p class="muted" style="margin:8px 0 0">菜單以外的動作也可以，找不到還能自己輸入名稱。</p></div>';

  h2 += renderCardioCard(s);

  var total = 0, doneSets = 0;
  s.plan.forEach(function (e) { total += e.sets; doneSets += Math.min(e.sets, e.logged.length); });
  h2 += '<div class="card"><div class="muted" style="margin-bottom:8px">已完成 ' + doneSets + ' / ' + total + ' 組</div>' +
    '<textarea id="sessNote" placeholder="這次的心得（選填）"></textarea><div style="height:10px"></div>' +
    '<button class="btn big ok" onclick="finishSession(this,' + (doneSets < total) + ')">完成今天的訓練</button>' +
    '<div style="height:10px"></div><button class="btn small line" onclick="deleteSession(this)">誤按開始？刪除這次訓練</button></div>';
  return h2;
}

// 還沒開始訓練時，可以先看所有動作的圖解
function moveLibrary() {
  if (!window.MOVES) return '';
  var A = ['高腳杯深蹲', '啞鈴羅馬尼亞硬舉', '坐姿划船機', '上斜啞鈴臥推', '臥姿腿後勾', '死蟲式'];
  var B = ['臀推', '腿推機', '滑輪下拉', '坐姿肩推', '啞鈴弓箭步（後退式）', '棒式', '側棒式'];
  var MA = ['腿推機', '臀部後踢機', '坐姿胸推機', '滑輪下拉', '腹部捲曲機'];
  var MB = ['腿推機', '大腿外展機', '坐姿肩推機', '坐姿划船機', '旋轉軀幹機'];
  var G = ['大腿內收機', '上斜胸推機', '單手啞鈴划船', '臀部後踢機', '腹部捲曲機', '旋轉軀幹機', '大腿外展機', '坐姿胸推機'];
  var W = ['快走', '徒手深蹲', '臀橋', '貓牛式', '踩階梯', '弓箭步髖屈肌伸展', '坐姿調整'];
  function grp(t, arr) { return '<h3 style="margin-top:12px">' + t + '</h3><div class="mv-chips">' + arr.map(function (n) { return mvBtn(n, '', n); }).join('') + '</div>'; }
  var h = '<div class="card"><h2>動作圖解</h2><p class="muted">第一次看到的動作，點一下就能看小人示範和白話說明。</p>';
  if (menuIsMin()) h += grp('A 日' + dayName('A'), MA) + grp('B 日' + dayName('B'), MB) + grp('原本完整計畫的動作', A.concat(B)) + grp('其他健身房機器', G.slice(0, 3));
  else h += grp('A 日（深蹲日）', A) + grp('B 日（臀推日）', B) + grp('健身房的機器和替代動作', G);
  return h + grp('熱身、有氧和每天伸展', W) + '</div>';
}
function renderExercise(ex, i) {
  var unit = ex.unit === '秒' ? '秒' : '下';
  var weighted = ['啞鈴', '槓鈴', '機器'].indexOf(ex.equip) >= 0;
  var done = ex.logged.length >= ex.sets;
  var h = '<div class="card ex' + (done ? ' done' : '') + '" id="ex_' + ex.id + '">';
  h += '<div class="row between ex-top"><h3>' + (i + 1) + '. ' + esc(ex.name) + '</h3>' + (ex.levelUp ? '<span class="pill ok">今天加重</span>' : ex.extra ? '<span class="pill">加做</span>' : '') + '</div>';
  h += mvBtn(ex.name, ex.id);
  if (ex.swappedFrom) h += '<div class="swapnote">原本是「' + esc(ex.swappedFrom.name) + '」，已換成這個</div>';
  h += '<div class="muted">' + ex.sets + ' 組 × ' + ex.min + (ex.max !== ex.min ? '–' + ex.max : '') + ' ' + unit + (ex.perSide ? '（每邊）' : '') +
    '・休息 ' + restText(ex.rest) + (ex.equip === '啞鈴' ? '・重量填單手一顆' : '') + (ex.cat ? '・練' + ex.cat : '') + '</div>';
  h += '<div class="muted">' + esc(ex.tip) + '</div>';
  if (ex.hint) h += '<div class="hint' + (ex.levelUp ? ' up' : '') + (ex.prev && ex.prev.pain ? ' pain' : '') + '">' + esc(ex.hint) + '</div>';
  if (ex.prev) h += '<div class="prev">上次（' + fmtDate(ex.prev.date) + '）：' + ex.prev.sets.map(function (p) {
    return (p.weight !== '' ? p.weight + '磅×' : '') + p.reps;
  }).join('、') + '</div>';
  var n = Math.max(ex.sets, ex.logged.length);
  for (var k = 1; k <= n; k++) {
    var lg = ex.logged.filter(function (l) { return l.setNo === k; })[0];
    var w = lg ? lg.weight : (lastLoggedWeight(ex, k) !== null ? lastLoggedWeight(ex, k) : ex.suggestWeight);
    var r = lg ? lg.reps : ex.suggestReps;
    var dw = S.draft['w_' + ex.id + '_' + k], dr = S.draft['r_' + ex.id + '_' + k];
    if (dw !== undefined) w = dw;
    if (dr !== undefined) r = dr;
    h += '<div class="set' + (lg ? ' logged' : '') + '"><span class="no">第 ' + k + ' 組</span>';
    if (weighted) h += '<input id="w_' + ex.id + '_' + k + '" inputmode="decimal" placeholder="重量" value="' + esc(w) + '"><span class="u">磅</span>';
    h += '<input id="r_' + ex.id + '_' + k + '" inputmode="numeric" placeholder="' + unit + '" value="' + esc(r) + '"><span class="u">' + unit + '</span>';
    h += '<button class="chk" onclick="logSet(\'' + ex.id + '\',' + k + ')">&#10003;&#xFE0E;</button></div>';
  }
  h += '<div class="row" style="margin-top:8px;gap:8px">' +
    '<button class="btn small line" onclick="addSet(\'' + ex.id + '\')">多一組</button>' +
    '<button class="btn small line" onclick="markPain(\'' + ex.id + '\')">會痛</button>' +
    (ex.logged.length ? '' : ex.extra ? '<button class="btn small line" onclick="removeExtra(this,\'' + ex.id + '\')">拿掉</button>' :
      ex.slotId ? '<button class="btn small line" onclick="openExPick(\'swap\',\'' + ex.slotId + '\',\'train\')">換動作</button>' : '') + '</div>';
  return h + '</div>';
}
function restText(sec) { return sec >= 60 ? (sec % 60 ? Math.floor(sec / 60) + ' 分 ' + sec % 60 + ' 秒' : sec / 60 + ' 分鐘') : sec + ' 秒'; }
// 同一次訓練中，下一組預設帶入前一組的重量
function lastLoggedWeight(ex, k) {
  var prev = ex.logged.filter(function (l) { return l.setNo < k && l.weight !== ''; }).sort(function (a, b) { return b.setNo - a.setNo; })[0];
  return prev ? prev.weight : null;
}
function findEx(id) { return S.session.plan.filter(function (e) { return e.id === id; })[0]; }

function logSet(exId, k) {
  unlockAudio();
  var s = S.session, ex = findEx(exId);
  var wIn = el('w_' + exId + '_' + k), rIn = el('r_' + exId + '_' + k);
  var weight = wIn ? wIn.value.trim() : '';
  var reps = rIn.value.trim();
  if (reps === '' || isNaN(Number(reps))) { toast('請填' + (ex.unit === '秒' ? '秒數' : '次數')); rIn.focus(); return; }
  if (weight !== '' && isNaN(Number(weight))) { toast('重量請填數字'); return; }
  var old = ex.logged.filter(function (l) { return l.setNo === k; })[0];
  var rec = { sid: s.sid, date: s.date, exId: exId, exName: ex.name, setNo: k,
    weight: weight === '' ? '' : Number(weight), reps: Number(reps), pain: old ? old.pain || '' : '', recorder: recorder() };
  ex.logged = ex.logged.filter(function (l) { return l.setNo !== k; });
  ex.logged.push({ setNo: k, weight: rec.weight, reps: rec.reps, pain: rec.pain });
  delete S.draft['w_' + exId + '_' + k]; delete S.draft['r_' + exId + '_' + k];
  lsSet('session', s);
  enqueue('apiSaveSet', [rec], 'set_' + s.sid + '_' + exId + '_' + k);
  var y = window.scrollY; render(); window.scrollTo(0, y);
  if (!old) {
    var allDone = s.plan.every(function (e) { return e.logged.length >= e.sets; });
    if (allDone) toast('重訓全部完成！接著有氧 25 分鐘（階梯機或游泳）');
    else startTimer(ex.rest, ex.logged.length >= ex.sets ? '換下一個動作' : '組間休息');
  }
}
function addSet(exId) {
  var ex = findEx(exId); ex.sets += 1; var y = window.scrollY; render(); window.scrollTo(0, y);
}
function markPain(exId) {
  var ex = findEx(exId), s = S.session;
  var last = ex.logged.slice().sort(function (a, b) { return b.setNo - a.setNo; })[0];
  if (!last) { toast('先記錄一組，再標記哪裡會痛'); return; }
  var opts = ['腰', '膝蓋', '肩膀', '手腕', '其他'];
  var cur = last.pain || '';
  var next = opts[(opts.indexOf(cur) + 1) % (opts.length + 1)] || '';
  last.pain = next;
  enqueue('apiSaveSet', [{ sid: s.sid, date: s.date, exId: exId, exName: ex.name, setNo: last.setNo, weight: last.weight,
    reps: last.reps, pain: next, recorder: recorder() }], 'set_' + s.sid + '_' + exId + '_' + last.setNo);
  lsSet('session', s);
  toast(next ? '已標記：' + next + '痛。下次會提醒降重量或換機器。再按可換部位' : '已取消疼痛標記', 3200);
}
function saveCardio() {
  var s = S.session, kind = cardioKind(s);
  var m = el('cdMin').value.trim();
  if (!m || isNaN(Number(m))) { toast('請填分鐘數'); return; }
  var rec = { sid: s.sid, date: s.date, minutes: Number(m), kind: kind, recorder: recorder() };
  if (kind === '游泳') {
    var d = el('cdDist').value.trim();
    if (d !== '' && isNaN(Number(d))) { toast('距離請填數字（公尺）'); return; }
    rec.distance = d === '' ? '' : Number(d); rec.stroke = el('cdStroke').value; rec.level = '';
  } else {
    rec.level = el('cdLv').value.trim();
  }
  s.cardio = { minutes: rec.minutes, level: rec.level, kind: kind, distance: rec.distance === undefined ? '' : rec.distance, stroke: rec.stroke || '', date: s.date };
  lsSet('session', s);
  enqueue('apiSaveCardio', [rec], 'cardio_' + s.sid);
  var y = window.scrollY; render(); window.scrollTo(0, y);
  toast(kind === '游泳' ? '游泳已記錄' : '踩階梯已記錄');
}
function switchDay(btn) {
  btn.disabled = true;
  call('apiSwitchDay', S.session.sid).then(function (s) {
    S.session = s; lsSet('session', s); S.boot.activeSession.day = s.day; render();
  }).catch(function (err) { btn.disabled = false; toast(err && err.message); });
}
function finishSession(btn, incomplete) {
  var miss = sessionCats(S.session).missing;
  if (miss.length && !armed('finish', btn, '還沒練到：' + miss.join('、') + '，確定完成？再按一次')) return;
  if (!miss.length && incomplete && !armed('finish', btn, '還有組數沒記錄，確定完成？再按一次')) return;
  var s = S.session, note = el('sessNote').value;
  btn.disabled = true; btn.textContent = '儲存中…';
  stopTimer();
  // 先把待上傳的組數送完再結束
  enqueue('apiFinishSession', [s.sid, note], 'finish_' + s.sid);
  var b = S.boot;
  b.activeSession = null; b.trainedToday = s.date === b.today; b.weekSessions += 1; b.totalSessions += 1;
  b.lastSession = { date: s.date, day: s.day }; b.nextDay = s.day === 'A' ? 'B' : 'A';
  lsSet('boot', b); LS.removeItem('session'); S.session = null; S.history = null;
  var ups = s.plan.filter(function (e) { return e.levelUp; }).length;
  el('main').innerHTML = '<div class="card center"><div class="big-done">&#10003;&#xFE0E;</div><h2>訓練完成！</h2>' +
    '<p class="muted">本週第 ' + b.weekSessions + ' 次' + (ups ? '，今天有 ' + ups + ' 個動作加重' : '') + '。記得補充蛋白質、明天休息。</p>' +
    '<button class="btn big" onclick="nav(\'today\')">回到今日</button></div>';
  setTimeout(function () { boot(); }, 4000);
}
function deleteSession(btn) {
  if (!armed('del', btn, '確定刪除這次所有記錄？再按一次')) return;
  var sid = S.session.sid;
  var box = lsGet('outbox', []).filter(function (j) { return !(j.args && j.args[0] && j.args[0].sid === sid); });
  lsSet('outbox', box);
  call('apiDeleteSession', sid).then(function () {
    S.boot.activeSession = null; S.session = null; LS.removeItem('session'); lsSet('boot', S.boot);
    stopTimer(); toast('已刪除'); nav('today'); boot();
  }).catch(function (err) { toast('刪除失敗：' + (err && err.message)); });
}

// ── 組間休息計時 ───────────────────────────────────────
var T = { end: 0, iv: null };
var audioCtx = null;
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {}
}
function beep() {
  try {
    if (!audioCtx) return;
    [0, 0.35, 0.7].forEach(function (t) {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.25);
      o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.26);
    });
  } catch (e) {}
}
function startTimer(sec, label) {
  T.end = Date.now() + sec * 1000;
  el('timerLabel').textContent = label || '組間休息';
  el('timer').className = 'timer show';
  clearInterval(T.iv); T.iv = setInterval(tick, 250); tick();
}
function tick() {
  var left = Math.ceil((T.end - Date.now()) / 1000);
  if (left <= 0) {
    el('timerNum').textContent = '0:00'; el('timer').className = 'timer show end'; el('timerLabel').textContent = '可以做下一組了';
    clearInterval(T.iv); beep(); if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    setTimeout(function () { if (el('timer').className.indexOf('end') >= 0) stopTimer(); }, 8000);
    return;
  }
  el('timerNum').textContent = Math.floor(left / 60) + ':' + pad(left % 60);
}
function stopTimer() { clearInterval(T.iv); el('timer').className = 'timer'; }
el('timerAdd').addEventListener('click', function () {
  if (el('timer').className.indexOf('end') >= 0) { startTimer(30, '組間休息'); return; }
  T.end += 30000; tick();
});
el('timerSkip').addEventListener('click', stopTimer);

// ── 飲食、進度（後續階段） ─────────────────────────────
function renderProgress() {
  var b = S.boot;
  var h = '<div class="stats" style="margin-bottom:12px">' +
    '<div class="stat"><b>' + (b ? b.week : '-') + '</b><span>第幾週</span></div>' +
    '<div class="stat"><b>' + (b ? b.totalSessions : '-') + '</b><span>累積訓練</span></div>' +
    '<div class="stat"><b>' + (b ? b.streak : '-') + '</b><span>連續天數</span></div></div>';
  h += '<div class="card"><h2>記錄身體數據</h2><p class="muted">腰圍每 2 週量一次：早上空腹、上完廁所、肚臍高度、吐氣後量。InBody 每月一次，只填有量的欄位即可。</p>' + (b ? bodyFormHint(b.today) : '');
  [['bdWaist', '腰圍（cm）'], ['bdWeight', '體重（kg）'], ['bdFat', '體脂率（%）'], ['bdMuscle', '骨骼肌重（kg）'], ['bdVisceral', '內臟脂肪']].forEach(function (f) {
    h += '<div class="setting"><span>' + f[1] + '</span><input id="' + f[0] + '" inputmode="decimal"></div>';
  });
  h += '<div class="setting"><span>測試褲</span><select id="bdPants" style="padding:8px;border:1px solid var(--line);border-radius:10px;background:#fff">' +
    '<option value="">沒試穿</option><option>偏緊</option><option>剛好</option><option>變鬆</option></select></div>';
  h += '<div style="height:10px"></div><button class="btn big" onclick="saveBody(this)">儲存今天的數據</button></div>';
  if (b) h += renderPhotoCard(b) + renderPhotoCompare() + renderCycleFull(b);
  h += '<div class="card"><h2>最近的測量</h2>';
  if (!S.body) h += '<p class="muted">載入中…</p>';
  else if (!S.body.length) h += '<p class="muted">還沒有記錄。起始數據：腰圍 83 cm、體重 59 kg、體脂 33%，建議第一天先量一次。</p>';
  else S.body.forEach(function (r) {
    var parts = [];
    if (r.waist !== '') parts.push('腰圍 ' + r.waist + ' cm');
    if (r.weight !== '') parts.push('體重 ' + r.weight + ' kg');
    if (r.fat !== '') parts.push('體脂 ' + r.fat + '%');
    if (r.muscle !== '') parts.push('骨骼肌 ' + r.muscle + ' kg');
    if (r.visceral !== '') parts.push('內臟脂肪 ' + r.visceral);
    if (r.pants) parts.push('測試褲' + r.pants);
    if (!parts.length) return;
    h += '<div class="hist"><b>' + fmtDate(r.date) + '</b>' + bodyFlagPill(r.date) + '<div class="muted">' + esc(parts.join('・')) + '</div></div>';
  });
  h += '</div><div class="card"><h2>趨勢圖與成就</h2><p class="muted">第三階段加入：腰圍、體脂、骨骼肌和各動作重量的趨勢圖，以及成就徽章。</p></div>';
  return h;
}
function loadBody() {
  bphLoad();
  call('apiBodyList').then(function (l) { S.body = l; if (S.page === 'progress') render(); }).catch(function () {});
}
function saveBody(btn) {
  var rec = { date: S.boot.today, recorder: recorder(),
    waist: el('bdWaist').value.trim(), weight: el('bdWeight').value.trim(), fat: el('bdFat').value.trim(),
    muscle: el('bdMuscle').value.trim(), visceral: el('bdVisceral').value.trim(), pants: el('bdPants').value };
  var bad = ['waist', 'weight', 'fat', 'muscle', 'visceral'].some(function (f) { return rec[f] !== '' && isNaN(Number(rec[f])); });
  if (bad) { toast('請填數字'); return; }
  if (!rec.waist && !rec.weight && !rec.fat && !rec.muscle && !rec.visceral && !rec.pants) { toast('還沒有填任何數據'); return; }
  btn.disabled = true; btn.textContent = '儲存中…';
  call('apiSaveBody', rec).then(function (r) {
    S.body = r.list; btn.disabled = false; render(); toast('已儲存'); boot();
  }).catch(function (err) { btn.disabled = false; btn.textContent = '儲存今天的數據'; toast('儲存失敗：' + (err && err.message)); });
}

// ── 設定頁 ────────────────────────────────────────────
var SETTING_FIELDS = [
  ['userName', '使用者名字', 't'], ['helperName', '代記者名字', 't'],
  ['startDate', '第 1 週開始日', 'date'], ['stepStart', '第 1 週步數目標', 'n'], ['stepInc', '每週增加步數', 'n'],
  ['stepGoal', '步數最終目標', 'n'], ['weeklyTarget', '每週重訓次數', 'n'], ['deloadEvery', '每幾週減量一次', 'n'],
  ['incDumbbell', '啞鈴加重（磅）', 'n'], ['incBarbell', '槓鈴加重（磅）', 'n'], ['incMachine', '機器加重（磅）', 'n'],
  ['incTime', '計時動作加幾秒', 'n'], ['waterGoal', '每日喝水目標（ml）', 'n'], ['proteinGoal', '每日蛋白質目標（g）', 'n'], ['kcalMin', '每日熱量下限（大卡）', 'n'], ['kcalMax', '每日熱量上限（大卡）', 'n'],
  ['workStart', '上班開始', 'time'], ['workEnd', '上班結束', 'time'], ['lunchStart', '午休開始', 'time'], ['lunchEnd', '午休結束', 'time'],
  ['remindNight', '每晚打卡提醒', 'time'], ['remindMorning', '量腰圍提醒', 'time']
];
function loadSettings() {
  call('apiGetSettings').then(function (r) { S.settings = r.settings; S.sheetUrl = r.sheetUrl; if (S.page === 'settings') render(); })
    .catch(function (err) { toast('無法載入設定：' + (err && err.message)); });
}
function renderSettings() {
  var st = S.settings;
  var h = '<div class="card"><h2>記錄人</h2><p class="muted">右上角可切換由誰記錄，每筆記錄會註明是誰記的。</p></div>';
  h += renderGymCard();
  h += '<div class="card"><h2>計畫設定</h2>';
  if (!st) h += '<p class="muted">載入中…</p>';
  else {
    SETTING_FIELDS.forEach(function (f) {
      var type = f[2] === 'date' ? 'date' : f[2] === 'time' ? 'time' : 'text';
      h += '<div class="setting"><span>' + f[1] + '</span><input id="st_' + f[0] + '" type="' + type + '"' +
        (f[2] === 'n' ? ' inputmode="decimal"' : '') + ' value="' + esc(st[f[0]]) + '"></div>';
    });
    h += '<div style="height:10px"></div><button class="btn big" onclick="saveSettings(this)">儲存設定</button>';
    h += '<p class="muted">日曆提醒會在第三階段依這裡的時間建立。</p>';
  }
  h += '</div>';
  h += '<div class="card"><h2>更改 PIN</h2>' +
    '<div class="setting"><span>目前的 PIN</span><input id="pinOld" type="password" inputmode="numeric" maxlength="4"></div>' +
    '<div class="setting"><span>新的 PIN</span><input id="pinNew" type="password" inputmode="numeric" maxlength="4"></div>' +
    '<div style="height:10px"></div><button class="btn line" onclick="changePin(this)">更改 PIN</button></div>';
  h += '<div class="card"><h2>資料</h2><p class="muted">所有記錄存在 Google 試算表，可以直接打開查看或修改（例如在「動作清單」換動作）。</p>' +
    (S.sheetUrl ? '<a class="btn line" href="' + esc(S.sheetUrl) + '" target="_blank">打開試算表</a>' : '') +
    '<p class="sync" id="syncState"></p><p class="muted">版本 ' + esc(APP_VER) + '</p></div>';
  return h;
}
function saveSettings(btn) {
  var obj = {};
  SETTING_FIELDS.forEach(function (f) {
    var v = el('st_' + f[0]).value.trim();
    if (f[2] === 'n' && v !== '' && isNaN(Number(v))) return;
    if (f[2] === 't' && v === '') return;
    obj[f[0]] = f[2] === 'n' && v !== '' ? Number(v) : v;
  });
  btn.disabled = true; btn.textContent = '儲存中…';
  call('apiSaveSettings', obj).then(function (r) {
    S.settings = r.settings; if (S.boot) S.boot.settings = r.settings; LS.removeItem('recorder');
    btn.disabled = false; btn.textContent = '儲存設定'; toast('已儲存'); boot();
  }).catch(function (err) { btn.disabled = false; btn.textContent = '儲存設定'; toast('儲存失敗：' + (err && err.message)); });
}

function netHelp(err) {
  var m = (err && err.message) || '';
  if (m !== 'NET') return esc(m);
  if (navigator.onLine === false) return '目前沒有網路，連上網路後再按重試。';
  return '連不到資料 API。可能原因：<br>1. 部署時「誰可以存取」不是「所有人」<br>2. 連結裡的部署代號不對（請用部署畫面上的網頁應用程式網址產生連結）<br>' +
    '<a href="' + esc(apiUrl()) + '" target="_blank">按這裡測試 API</a>，正常會看到「API 運作中」。';
}

// ── 連結與 PIN 畫面 ─────────────────────────────────────
function showLinkScreen() {
  el('nav').style.display = 'none';
  el('subtitle').textContent = '';
  el('main').innerHTML = '<div class="card"><h2>請用完整的連結開啟</h2>' +
    '<p class="muted">從 LINE 點收到的完整連結就能開啟。若是從主畫面圖示打開看到這個畫面，請把完整連結貼在下面。</p>' +
    '<textarea id="linkIn" placeholder="貼上完整連結"></textarea><div style="height:10px"></div>' +
    '<button class="btn big" onclick="useLink()">確定</button></div>';
}
function useLink() {
  var c = readHashCreds(el('linkIn').value.trim());
  if (!c) { toast('連結不完整，請確認有包含 #k= 那一段'); return; }
  LS.setItem('cred_k', c.k); LS.setItem('cred_d', c.d); K = c.k;
  boot();
}
var P = { mode: '', first: '', val: '' };
var pinActive = false;
function showPin() {
  pinActive = true;
  el('nav').style.display = 'none';
  el('subtitle').textContent = '';
  stopTimer();
  el('main').innerHTML = '<div class="loading">檢查中…</div>';
  call('apiPinStatus').then(function (r) {
    P = { mode: r.hasPin ? 'enter' : 'new', first: '', val: '' };
    renderPin('');
  }).catch(function (err) {
    el('main').innerHTML = '<div class="card"><h2>無法連線</h2><p class="muted">' + netHelp(err) + '</p><button class="btn" onclick="showPin()">重試</button>' +
      '<div style="height:10px"></div><button class="btn small line" onclick="LS.removeItem(\'cred_d\');LS.removeItem(\'cred_k\');K=\'\';showLinkScreen()">重新貼上連結</button></div>';
  });
}
function renderPin(msg) {
  var title = P.mode === 'enter' ? '輸入 PIN' : (P.first ? '再輸入一次確認' : '設定 4 位數 PIN');
  var sub = P.mode === 'enter' ? '這台手機輸入一次之後就會記住' : '之後每台手機第一次打開時要輸入';
  var dots = '';
  for (var i = 0; i < 4; i++) dots += '<span class="pdot' + (i < P.val.length ? ' on' : '') + '"></span>';
  var keys = '';
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].forEach(function (d) {
    keys += d === '' ? '<span></span>' : '<button type="button" class="pkey" data-k="' + d + '">' + d + '</button>';
  });
  el('main').innerHTML = '<div class="card center"><h2>' + title + '</h2><p class="muted">' + sub + '</p>' +
    '<div class="pdots">' + dots + '</div><p class="perr">' + esc(msg || '') + '</p><div class="pad">' + keys + '</div></div>';
}
// 只更新圓點和提示，不重畫按鈕（手指還在按鈕上時重畫，iPhone 容易誤判）
function updatePinDots(msg) {
  var ds = document.querySelectorAll('.pdots .pdot');
  if (!ds.length) { renderPin(msg); return; }
  for (var i = 0; i < ds.length; i++) ds[i].className = 'pdot' + (i < P.val.length ? ' on' : '');
  var pe = document.querySelector('.perr');
  if (pe) pe.textContent = msg || '';
}
// PIN 鍵盤：手指一離開就算按一下，並取消瀏覽器預設動作，
// 這樣快速連點不會被當成「點兩下放大」，也不會漏按。
var pinTouchKey = null;
el('main').addEventListener('touchstart', function (e) {
  var b = e.target.closest && e.target.closest('.pkey');
  pinTouchKey = b || null;
  if (b) b.classList.add('press');
}, { passive: true });
el('main').addEventListener('touchend', function (e) {
  var b = pinTouchKey; pinTouchKey = null;
  if (!b) return;
  b.classList.remove('press');
  e.preventDefault();
  if (e.touches && e.touches.length) return;
  pinKey(b.getAttribute('data-k'));
}, { passive: false });
el('main').addEventListener('touchcancel', function () {
  if (pinTouchKey) pinTouchKey.classList.remove('press');
  pinTouchKey = null;
});
// 電腦滑鼠或沒有觸控事件時，用一般點擊
el('main').addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('.pkey');
  if (b) { e.preventDefault(); pinKey(b.getAttribute('data-k')); }
});
// iPhone 保險：只在 PIN 畫面擋掉縮放手勢，其他畫面照常可兩指放大
document.addEventListener('gesturestart', function (e) { if (pinActive) e.preventDefault(); });
document.addEventListener('dblclick', function (e) {
  if (e.target.closest && e.target.closest('.pad')) e.preventDefault();
});
function pinKey(d) {
  if (!d) return;
  if (d === '⌫') { P.val = P.val.slice(0, -1); updatePinDots(''); return; }
  if (P.val.length >= 4) return;
  P.val += d; updatePinDots('');
  if (P.val.length < 4) return;
  var v = P.val;
  if (P.mode === 'new' && !P.first) { P.first = v; P.val = ''; setTimeout(function () { renderPin(''); }, 150); return; }
  if (P.mode === 'new' && P.first !== v) { P.first = ''; P.val = ''; renderPin('兩次輸入不一樣，請重新設定'); return; }
  var req = P.mode === 'new' ? call('apiSetPin', v, '') : Promise.resolve();
  req.then(function () {
    LS.setItem('pin', v);
    return call('apiBootstrap', todayStr());
  }).then(function () {
    pinActive = false;
    toast(P.mode === 'new' ? 'PIN 已設定' : '歡迎回來');
    boot(); flush();
  }).catch(function (err) {
    LS.removeItem('pin');
    var m = (err && err.message) || '';
    P.val = '';
    renderPin(/PIN_WRONG/.test(m) ? 'PIN 不對，請再試一次' : /PIN_LOCKED/.test(m) ? m.replace('PIN_LOCKED:', '') : m === 'NET' ? '連不到資料 API，請稍後再試' : '無法連線：' + m);
  });
}
function changePin(btn) {
  var o = el('pinOld').value.trim(), n = el('pinNew').value.trim();
  if (!/^\d{4}$/.test(n)) { toast('新 PIN 必須是 4 位數字'); return; }
  btn.disabled = true;
  call('apiSetPin', n, o).then(function () {
    LS.setItem('pin', n); btn.disabled = false; el('pinOld').value = ''; el('pinNew').value = ''; toast('PIN 已更改');
  }).catch(function (err) {
    btn.disabled = false;
    if (/PIN_/.test((err && err.message) || '')) return;
    toast('更改失敗：' + (err && err.message));
  });
}

// 回到 App 時重新整理（例如隔天打開）
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') {
    flush();
    if (S.boot && S.boot.today !== todayStr()) { S.boot = null; boot(); }
  }
});

boot();
flush();
