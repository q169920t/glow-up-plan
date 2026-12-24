// 四大類漏練提醒、每週有氧（含游泳）（v2.6.0）
// 四大類：腿臀、推、拉、核心。每次訓練、每一週都要練到。
// 狀態放在 app.js 的 S：S.cardioKind（重訓頁有氧選階梯機或游泳）

var CATS = ['腿臀', '推', '拉', '核心'];
var STROKES = ['自由式', '蛙式', '兩種都有'];

function menuIsMin() {
  var st = (S.boot && S.boot.settings) || {};
  return st.menu !== 'full';
}
function catPills(have, cats) {
  return '<div class="cat-row">' + (cats || CATS).map(function (c) {
    return '<span class="cat' + (have[c] ? ' on' : '') + '">' + (have[c] ? '&#10003;&#xFE0E; ' : '') + c + '</span>';
  }).join('') + '</div>';
}
function toSet(arr) { var o = {}; (arr || []).forEach(function (x) { o[x] = 1; }); return o; }

// ── 今日頁：本週進度卡 ────────────────────────────────
function renderWeekCard(b) {
  var w = b.weekSum;
  if (!w) return '';
  var have = toSet(w.weekCats);
  var missing = CATS.filter(function (c) { return !have[c]; });
  var dow = new Date(b.today + 'T00:00:00').getDay(); // 0=日
  var late = dow === 0 || dow >= 4;
  var h = '<div class="card"><h2>本週四大類</h2>' +
    '<p class="muted">每週都要練到腿臀、推、拉、核心，身體才會均衡。</p>' + catPills(have);
  if (!w.weekHad) h += '<p class="muted">這週還沒開始重訓。</p>';
  else if (missing.length) {
    h += late ? '<div class="due">本週還沒練到：' + esc(missing.join('、')) + '。這週剩下的訓練記得補上，可以在重訓頁按「加做其他動作」。</div>'
      : '<p class="muted">本週還沒練到：' + esc(missing.join('、')) + '，下一次訓練會補到。</p>';
  } else h += '<p class="muted">本週四大類都練到了，很棒！</p>';
  var lastStill = (w.lastWeekMissed || []).filter(function (c) { return !have[c]; });
  if (lastStill.length) h += '<div class="due">上週漏了：' + esc(lastStill.join('、')) + '，這週優先練。</div>';
  if (w.menuMissing && w.menuMissing.length) {
    h += '<div class="due" onclick="nav(\'settings\')" style="cursor:pointer">現在的菜單少了「' + esc(w.menuMissing.join('、')) +
      '」（被換掉或先不做了）。到「設定 → 器材與動作」補一個 ›</div>';
  }
  // 有氧（階梯機＋游泳）
  var goal = w.cardioGoal || 75, pct = Math.min(100, Math.round(w.cardioMinutes / goal * 100));
  h += '<div class="field" style="display:block"><div class="row between"><label>本週有氧</label><span>' + w.cardioMinutes + ' / ' + goal + ' 分鐘</span></div>' +
    '<div class="bar' + (pct >= 100 ? ' ok' : '') + '"><i style="width:' + pct + '%"></i></div>' +
    '<div class="muted" style="margin-top:4px">階梯機和游泳都算' + (w.swimMinutes ? '；其中游泳 ' + w.swimMinutes + ' 分鐘' + (w.swimMeters ? '、' + w.swimMeters + ' 公尺' : '') : '') + '</div></div>';
  // 游泳（不在重訓那天、或練完再加游）
  var sw = w.todaySwim || {};
  h += '<div class="field" style="display:block"><label>今天有游泳嗎？</label>' +
    '<div class="muted">沒有重訓的日子去游，或練完再加游，都記在這裡。重訓時游泳取代階梯機，請記在重訓頁。</div>' +
    '<div class="set swim"><input id="swMin" inputmode="numeric" placeholder="分鐘" value="' + esc(sw.minutes || '') + '"><span class="u">分鐘</span>' +
    '<input id="swDist" inputmode="numeric" placeholder="公尺" value="' + esc(sw.distance || '') + '"><span class="u">公尺</span></div>' +
    '<div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">' + strokeChips('swStroke', sw.stroke || '') + '</div>' +
    '<div style="height:8px"></div><button class="btn line" onclick="saveSwim(this)">' + (sw.minutes ? '更新游泳記錄' : '記錄游泳') + '</button></div>';
  return h + '</div>';
}
function strokeChips(id, cur) {
  return '<input type="hidden" id="' + id + '" value="' + esc(cur) + '">' + STROKES.map(function (s) {
    return '<button class="pk-chip' + (s === cur ? ' on' : '') + '" type="button" onclick="pickStroke(\'' + id + '\',this)" data-s="' + s + '">' + s + '</button>';
  }).join('');
}
function pickStroke(id, btn) {
  var input = el(id), v = btn.getAttribute('data-s');
  input.value = input.value === v ? '' : v;
  Array.prototype.forEach.call(btn.parentNode.querySelectorAll('.pk-chip'), function (x) { x.classList.toggle('on', x.getAttribute('data-s') === input.value); });
}
function saveSwim(btn) {
  var b = S.boot, w = b.weekSum;
  var m = el('swMin').value.trim(), d = el('swDist').value.trim(), st = el('swStroke').value;
  if (m !== '' && (isNaN(Number(m)) || Number(m) < 0)) { toast('分鐘請填數字'); return; }
  if (d !== '' && isNaN(Number(d))) { toast('距離請填數字（公尺）'); return; }
  var rec = { date: b.today, minutes: m === '' ? 0 : Number(m), distance: d === '' ? '' : Number(d), stroke: st, recorder: recorder() };
  enqueue('apiSaveSwim', [rec], 'swim_' + b.today);
  // 先在畫面上更新本週數字
  var old = w.todaySwim || { minutes: 0, distance: 0 };
  w.cardioMinutes += rec.minutes - (Number(old.minutes) || 0);
  w.swimMinutes += rec.minutes - (Number(old.minutes) || 0);
  w.swimMeters += (Number(rec.distance) || 0) - (Number(old.distance) || 0);
  w.todaySwim = rec.minutes ? { minutes: rec.minutes, distance: rec.distance, stroke: st, kind: '游泳' } : null;
  lsSet('boot', b);
  var y = window.scrollY; render(); window.scrollTo(0, y);
  toast(rec.minutes ? '游泳已記錄：' + rec.minutes + ' 分鐘' : '已清除今天的游泳記錄');
}

// ── 重訓頁：今天四大類 ────────────────────────────────
function sessionCats(s) {
  var inPlan = {}, done = {};
  s.plan.forEach(function (e) { if (!e.cat) return; inPlan[e.cat] = 1; if (e.logged.length) done[e.cat] = 1; });
  return { inPlan: inPlan, done: done, missing: CATS.filter(function (c) { return !done[c]; }), notInPlan: CATS.filter(function (c) { return !inPlan[c]; }) };
}
function renderSessionCats(s) {
  var c = sessionCats(s);
  var h = '<div class="card"><div class="row between"><h3>今天的四大類</h3><span class="muted">記錄一組就打勾</span></div>' + catPills(c.done);
  if (c.notInPlan.length) h += '<div class="due" style="margin:8px 0 0">今天的菜單沒有「' + esc(c.notInPlan.join('、')) + '」。可以在下面按「加做其他動作」補一個。</div>';
  return h + '</div>';
}

// ── 重訓頁：有氧（階梯機或游泳）───────────────────────
function cardioKind(s) { return S.cardioKind || (s.cardio && s.cardio.kind) || '階梯機'; }
function setCardioKind(k) { S.cardioKind = k; var y = window.scrollY; render(); window.scrollTo(0, y); }
function renderCardioCard(s) {
  var kind = cardioKind(s), swim = kind === '游泳';
  var cd = s.cardio && (s.cardio.kind || '階梯機') === kind ? s.cardio : null;
  var pc = swim ? s.prevSwim : s.prevCardio;
  var h = '<div class="card ex' + (s.cardio ? ' done' : '') + '"><div class="row between"><h3>有氧 25 分鐘</h3>' + (swim ? '' : mvBtn('踩階梯')) + '</div>' +
    '<div class="row" style="gap:8px;margin:6px 0 8px">' + ['階梯機', '游泳'].map(function (k) {
      return '<button class="pk-chip' + (k === kind ? ' on' : '') + '" onclick="setCardioKind(\'' + k + '\')">' + k + '</button>';
    }).join('') + '</div>';
  if (s.cardio && !cd) h += '<div class="muted">已記錄' + esc(s.cardio.kind || '階梯機') + ' ' + s.cardio.minutes + ' 分鐘。改記這個會取代它。</div>';
  if (swim) {
    h += '<div class="muted">自由式、蛙式輪流游 25–30 分鐘，游到會喘、但還能講短句的程度；累了可以在池邊休息一下再繼續。膝蓋不舒服就少游蛙式、多游自由式。</div>';
    if (pc) h += '<div class="prev">上次游泳（' + fmtDate(pc.date) + '）：' + pc.minutes + ' 分鐘' + (pc.distance !== '' ? '、' + pc.distance + ' 公尺' : '') + (pc.stroke ? '・' + esc(pc.stroke) : '') + '</div>';
    h += '<div class="set' + (cd ? ' logged' : '') + '"><input id="cdMin" inputmode="numeric" value="' + esc(cd ? cd.minutes : 25) + '"><span class="u">分鐘</span>' +
      '<input id="cdDist" inputmode="numeric" placeholder="公尺" value="' + esc(cd && cd.distance !== '' ? cd.distance : '') + '"><span class="u">公尺</span>' +
      '<button class="chk" onclick="saveCardio()">&#10003;&#xFE0E;</button></div>' +
      '<div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">' + strokeChips('cdStroke', cd ? cd.stroke : (pc ? pc.stroke : '')) + '</div>';
  } else {
    h += '<div class="muted">能講短句但會喘。不要用手撐扶手。前 3 分鐘慢速、最後 2 分鐘放慢。</div>' +
      (pc ? '<div class="prev">上次：' + pc.minutes + ' 分鐘' + (pc.level ? '、等級 ' + esc(pc.level) : '') + '</div>' : '') +
      '<div class="set' + (cd ? ' logged' : '') + '"><input id="cdMin" inputmode="numeric" value="' + esc(cd ? cd.minutes : 25) + '"><span class="u">分鐘</span>' +
      '<input id="cdLv" inputmode="decimal" placeholder="等級" value="' + esc(cd ? cd.level : (pc ? pc.level : '')) + '"><span class="u">等級</span>' +
      '<button class="chk" onclick="saveCardio()">&#10003;&#xFE0E;</button></div>';
  }
  return h + '</div>';
}
