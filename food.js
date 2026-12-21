// 飲食記錄：五餐、蛋白質加總、餐盤勾選、拍照、粗估熱量
// 依賴 app.js 的 S、call、enqueue、saveCheckin、recorder、toast、render、esc、fmtDate、lsGet、lsSet、pad、todayStr
// 先載入這支，再載入 app.js（app.js 最後才啟動，所以函式都已存在）。

var MEALS = ['早餐', '午餐', '點心', '晚餐', '宵夜'];
// 粗估用的數字（大卡）：澱粉一拳頭、半盤蔬菜、油一茶匙、水果一份、手搖飲或甜點一次
var KC = { carb: 140, veg: 25, oil: 45, fruit: 60, treat: 250 };
var FOOD_CATS_ORDER = ['基本', '便利商店', '義大利麵', '韓式', '壽喜燒', '早午餐', '自訂'];

// 狀態放在 app.js 的 S：S.food（目前顯示的那一天）、S.photos（'日期|餐名' → 縮圖）、S.pick（挑食物視窗）

function emptyMeal() { return { items: [], veg: false, carb: 0, oil: false, photos: [] }; }
function mealOf(name) {
  var f = S.food; if (!f.meals[name]) f.meals[name] = emptyMeal();
  return f.meals[name];
}
function r1(n) { return Math.round(n * 10) / 10; }

// 一餐的蛋白質與大卡。有「整份外食」時，大卡以整份為準，餐盤的澱粉、蔬菜、油不再另外加。
function calcMeal(m) {
  var protein = 0, kcal = 0, portions = 0, whole = false;
  (m.items || []).forEach(function (it) {
    protein += (Number(it.q) || 0) * (Number(it.p) || 0);
    kcal += (Number(it.q) || 0) * (Number(it.k) || 0);
    portions += Number(it.q) || 0;
    if (it.w) whole = true;
  });
  if (!whole) kcal += (Number(m.carb) || 0) * KC.carb + (m.veg ? KC.veg : 0) + (m.oil ? KC.oil : 0);
  return { protein: r1(protein), kcal: Math.round(kcal), portions: r1(portions), whole: whole };
}
function mealRowToLocal(r) {
  var photos = (r.photos || []).map(function (x) { return { id: x.id }; });
  if (!photos.length && r.photo) photos = [{ id: 'p0' }];
  return { items: r.items || [], veg: !!r.veg, carb: Number(r.carb) || 0, oil: !!r.oil, photos: photos };
}

// 一天的合計。meals 是 {餐名: 餐}，ci 是當天打卡（水果、手搖飲）
function dayTotals(meals, ci) {
  var t = { protein: 0, kcal: 0, veg: 0, meals: 0 };
  MEALS.forEach(function (n) {
    var m = meals[n]; if (!m) return;
    var c = calcMeal(m);
    if ((m.items || []).length || m.carb || m.veg || m.oil) t.meals++;
    t.protein += c.protein; t.kcal += c.kcal;
    if (m.veg) t.veg++;
  });
  t.kcal += (Number(ci && ci.fruit) || 0) * KC.fruit + (Number(ci && ci.treat) || 0) * KC.treat;
  t.protein = r1(t.protein); t.kcal = Math.round(t.kcal);
  return t;
}
function kcalRange() {
  var st = (S.boot && S.boot.settings) || {};
  return { min: Number(st.kcalMin) || 1500, max: Number(st.kcalMax) || 1600 };
}
function proteinGoal() { return Number(((S.boot || {}).settings || {}).proteinGoal) || 90; }
function fmtN(n) { return Number(n).toLocaleString(); }

function summaryBars(t) {
  var g = proteinGoal(), kr = kcalRange();
  var pPct = Math.min(100, Math.round(t.protein / g * 100));
  var kPct = Math.min(100, Math.round(t.kcal / kr.max * 100));
  var over = t.kcal > kr.max;
  var h = '<div class="field" style="display:block;border-top:0;padding-top:4px"><div class="row between"><label>蛋白質</label>' +
    '<span><b>' + t.protein + '</b> / ' + g + ' g<span class="muted">（目標 ' + g + '–' + (g + 10) + '）</span></span></div>' +
    '<div class="bar' + (t.protein >= g ? ' ok' : '') + '"><i style="width:' + pPct + '%"></i></div></div>';
  h += '<div class="field" style="display:block"><div class="row between"><label>熱量（粗估）</label>' +
    '<span><b>' + fmtN(t.kcal) + '</b> 大卡<span class="muted">（目標 ' + fmtN(kr.min) + '–' + fmtN(kr.max) + '）</span></span></div>' +
    '<div class="bar' + (t.kcal >= kr.min && !over ? ' ok' : '') + '"><i style="width:' + kPct + '%' + (over ? ';background:var(--warn)' : '') + '"></i></div>' +
    (over ? '<div class="muted" style="margin-top:4px">已經超過目標一些，沒關係，下一餐清淡一點、多走一走就好。</div>' : '') + '</div>';
  return h;
}

// 今日頁的飲食摘要
function renderFoodSummaryCard(b) {
  var meals = {};
  (b.meals || []).forEach(function (r) { meals[r.meal] = mealRowToLocal(r); });
  var t = dayTotals(meals, b.checkin || {});
  var h = '<div class="card"><div class="row between"><h2>今天的飲食</h2>' +
    '<button class="btn small ghost" onclick="nav(\'food\')">去記錄 ›</button></div>';
  if (!t.meals && !(Number((b.checkin || {}).fruit) || 0)) h += '<p class="muted">還沒記錄。每餐吃完，點「去記錄」選吃了什麼，App 會幫你加總蛋白質。</p>';
  h += summaryBars(t);
  h += '<p class="muted" style="margin:6px 0 0">已記 ' + t.meals + ' 餐，其中 ' + t.veg + ' 餐有半盤蔬菜。</p>';
  if (t.meals) {
    var line = adviceOneLine(buildAdvice(meals, b.checkin || {}, { isToday: true, hour: nowHour(), foods: lsGet('foods', []), weekTreat: 0 }));
    if (line) h += '<div class="due" style="margin:8px 0 0;cursor:pointer" onclick="nav(\'food\')">' + esc(line) + ' ›</div>';
  }
  return h + '</div>';
}

// ── 載入某一天 ────────────────────────────────────────
function nowHour() { var d = new Date(); return d.getHours() + d.getMinutes() / 60; }
function foodToday() { return S.boot ? S.boot.today : todayStr(); }

function loadFood(date) {
  date = date || foodToday();
  var prevFoods = (S.food && S.food.foods) || lsGet('foods', []);
  S.food = { date: date, meals: {}, foods: prevFoods, checkin: {}, loading: true, ai: !!(S.food && S.food.ai) };
  if (S.boot && date === S.boot.today) {
    (S.boot.meals || []).forEach(function (r) { S.food.meals[r.meal] = mealRowToLocal(r); });
    S.food.checkin = { water: (S.boot.checkin || {}).water, fruit: (S.boot.checkin || {}).fruit, treat: (S.boot.checkin || {}).treat };
  }
  applyPending(S.food);
  if (S.page === 'food') render();
  call('apiFoodDay', date).then(function (r) {
    if (!S.food || S.food.date !== date) return;
    var f = { date: date, meals: {}, foods: r.foods || prevFoods, checkin: r.checkin || {}, loading: false, ai: !!r.ai };
    (r.meals || []).forEach(function (row) { f.meals[row.meal] = mealRowToLocal(row); });
    applyPending(f);
    S.food = f;
    if (r.foods && r.foods.length) lsSet('foods', r.foods);
    if (S.page === 'food') render();
    MEALS.forEach(function (n) { (f.meals[n] ? f.meals[n].photos : []).forEach(function (p) { if (!S.photos[pkey(date, n, p.id)]) fetchPhoto(date, n, p.id); }); });
  }).catch(function () {
    if (S.food && S.food.date === date) { S.food.loading = false; if (S.page === 'food') render(); }
    toast('目前離線，顯示手機上的資料');
  });
}
// 還沒上傳的修改以手機上的為準
function applyPending(f) {
  lsGet('outbox', []).forEach(function (j) {
    if (j.fn === 'apiSaveMeal' && j.args[0].date === f.date) {
      var r = j.args[0], old = f.meals[r.meal] || emptyMeal();
      f.meals[r.meal] = { items: r.items || [], veg: !!r.veg, carb: Number(r.carb) || 0, oil: !!r.oil, photos: old.photos };
    }
    if (j.fn === 'apiSaveCheckin' && j.args[0].date === f.date) {
      ['water', 'fruit', 'treat'].forEach(function (k) { if (j.args[0][k] !== undefined) f.checkin[k] = j.args[0][k]; });
    }
    if (j.fn === 'apiUploadPhoto' && j.args[0] === f.date) {
      var up = j.args[4] || 'p0', um = f.meals[j.args[1]] || (f.meals[j.args[1]] = emptyMeal());
      S.photos[pkey(f.date, j.args[1], up)] = j.args[2];
      if (!um.photos.some(function (x) { return x.id === up; })) um.photos.push({ id: up });
    }
    if (j.fn === 'apiGetPhoto' && j.args[0] === f.date && j.args[2] === true && f.meals[j.args[1]]) {
      var gm = f.meals[j.args[1]], gp = j.args[3];
      gm.photos = gp ? gm.photos.filter(function (x) { return x.id !== gp; }) : [];
      if (gp) delete S.photos[pkey(f.date, j.args[1], gp)];
    }
  });
}
function pkey(date, meal, pid) { return date + '|' + meal + '|' + pid; }
function fetchPhoto(date, meal, pid) {
  call('apiGetPhoto', date, meal, false, pid).then(function (r) {
    if (r && r.dataUrl) { S.photos[pkey(date, meal, pid)] = r.dataUrl; if (S.page === 'food' && S.food && S.food.date === date) render(); }
  }).catch(function () {});
}

// ── 飲食頁 ────────────────────────────────────────────
function renderFood() {
  var f = S.food;
  if (!f) return '<div class="loading">載入中…</div>';
  var isToday = f.date === foodToday();
  var t = dayTotals(f.meals, f.checkin);
  var h = '<div class="card"><div class="row between">' +
    '<button class="btn small line" onclick="foodNav(-1)">‹ 前一天</button>' +
    '<b>' + (isToday ? '今天 ' : '') + fmtDate(f.date) + '</b>' +
    '<button class="btn small line" onclick="foodNav(1)"' + (isToday ? ' disabled' : '') + '>後一天 ›</button></div>';
  if (!isToday) h += '<div style="margin-top:8px"><button class="btn small ghost" onclick="foodNav(0)">回到今天</button></div>';
  h += '</div>';

  h += '<div class="card"><div class="row between"><h2>這一天合計</h2><span class="sync" id="syncState"></span></div>' + summaryBars(t);
  var ci = f.checkin || {};
  var water = Number(ci.water) || 0, fruit = Number(ci.fruit) || 0, treat = Number(ci.treat) || 0;
  var wg = Number(((S.boot || {}).settings || {}).waterGoal) || 2000;
  h += '<div class="field"><div><label>喝水</label><div class="muted">' + water + ' / ' + wg + ' ml</div></div>' +
    '<div class="stepper"><button onclick="foodBump(\'water\',-250)">−</button><b>' + water + '</b><button onclick="foodBump(\'water\',250)">+</button></div></div>';
  h += '<div class="field"><div><label>水果</label><div class="muted">每份約 ' + KC.fruit + ' 大卡</div></div>' +
    '<div class="stepper"><button onclick="foodBump(\'fruit\',-1)">−</button><b>' + fruit + ' 份</b><button onclick="foodBump(\'fruit\',1)">+</button></div></div>';
  h += '<div class="field"><div><label>手搖飲或甜點</label><div class="muted">每次先算 ' + KC.treat + ' 大卡</div></div>' +
    '<div class="stepper"><button onclick="foodBump(\'treat\',-1)">−</button><b>' + treat + ' 次</b><button onclick="foodBump(\'treat\',1)">+</button></div></div>';
  h += '</div>';

  var adv = buildAdvice(f.meals, ci, { isToday: isToday, hour: nowHour(), foods: f.foods, weekTreat: isToday && S.boot ? weekTreatCount(S.boot, treat) : 0 });
  h += renderAdviceCard(adv, { isToday: isToday, foods: f.foods });

  MEALS.forEach(function (name, i) { h += renderMealCard(name, i); });
  h += '<p class="muted" style="padding:0 6px">熱量是粗估：蛋白質食物照食物表，澱粉一拳頭 ' + KC.carb + '、半盤蔬菜 ' + KC.veg + '、油一茶匙 ' + KC.oil +
    ' 大卡。外食整份已含飯麵，就不再另外加。食物表的數字可以在試算表修改。</p>';
  return h;
}

// 份量比例：照片裡是多人份時，只算自己吃的那一部分
var SHARES = [[1, '全部（我一個人吃）'], [0.75, '3/4'], [0.67, '2/3'], [0.5, '1/2'], [0.33, '1/3'], [0.25, '1/4'], [0.2, '1/5'], [0.17, '1/6']];
function shareName(s) {
  for (var i = 0; i < SHARES.length; i++) if (Math.abs(SHARES[i][0] - s) < 0.01) return SHARES[i][1];
  return Math.round(s * 100) + '%';
}
function groupShare(m, pid) {
  var it = m.items.filter(function (x) { return x.ph === pid; })[0];
  return it && it.s ? it.s : 1;
}

function renderMealCard(name, i) {
  var f = S.food, m = f.meals[name] || emptyMeal(), c = calcMeal(m);
  var has = m.items.length > 0;
  var h = '<div class="card meal"><div class="row between"><h2>' + name + '</h2>' +
    '<span class="muted">' + (has || m.carb || m.veg || m.oil ? c.protein + ' g 蛋白質・約 ' + fmtN(c.kcal) + ' 大卡' : '還沒記錄') + '</span></div>';
  m.items.forEach(function (it, j) {
    h += '<div class="field"><div class="grow" style="min-width:0"><label>' + esc(it.n) + (it.ai ? ' <span class="pill warn">AI 估</span>' : '') +
      (it.s && it.s < 1 ? ' <span class="pill">吃 ' + shareName(it.s) + '</span>' : '') + '</label>' +
      '<div class="muted">' + (it.d ? esc(it.d) + '・' : '') + r1(it.q * it.p) + ' g・' + Math.round(it.q * it.k) + ' 大卡</div></div>' +
      '<div class="stepper"><button onclick="itemQty(' + i + ',' + j + ',-0.5)">−</button><b>' + it.q + '</b>' +
      '<button onclick="itemQty(' + i + ',' + j + ',0.5)">+</button>' +
      '<button onclick="itemDel(' + i + ',' + j + ')" style="background:#f1e8e3;color:var(--sub);font-size:16px">✕</button></div></div>';
  });
  if (has) h += '<div class="muted" style="margin:2px 0 6px">共 ' + c.portions + ' 份</div>';
  var full = m.photos.length >= MAX_PHOTOS;
  h += '<div class="row" style="margin:6px 0 4px;flex-wrap:wrap"><button class="btn small ghost" onclick="openPicker(' + i + ')">＋ 加食物</button>' +
    '<button class="btn small line" onclick="photoPick(' + i + ')"' + (full ? ' disabled' : '') + '>' +
    (full ? '照片已滿 ' + MAX_PHOTOS + ' 張' : (m.photos.length ? '＋ 再加一張照片' : '拍照／選照片')) + '</button></div>';
  if (m.photos.length) h += '<div class="muted" style="margin-bottom:4px">一餐可以拍好幾張，每張的食物會合併在這一餐。</div>';
  m.photos.forEach(function (p, n) { h += renderPhotoPanel(name, i, m, p.id, n + 1); });
  if (S.food.ai) h += renderTextAi(name, i);
  h += '<div class="field"><label>半盤蔬菜</label><button class="toggle' + (m.veg ? ' on' : '') + '" onclick="togglePlate(' + i + ',\'veg\')">' + (m.veg ? '有' : '沒有') + '</button></div>';
  h += '<div class="field"><div><label>澱粉</label><div class="muted">一個拳頭算 1</div></div>' +
    '<div class="stepper"><button onclick="carbStep(' + i + ',-0.5)">−</button><b>' + m.carb + ' 拳</b><button onclick="carbStep(' + i + ',0.5)">+</button></div></div>';
  h += '<div class="field"><label>油 1 茶匙</label><button class="toggle' + (m.oil ? ' on' : '') + '" onclick="togglePlate(' + i + ',\'oil\')">' + (m.oil ? '有' : '沒有') + '</button></div>';
  if (c.whole) h += '<div class="muted">這餐有整份外食，熱量以整份為準，餐盤勾選只當提醒。</div>';
  return h + '</div>';
}

var INPUT_STYLE = 'flex:1;min-width:0;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:#fff';

// 一張照片：縮圖、移除、AI 辨識、份量比例
function renderPhotoPanel(name, i, m, pid, no) {
  var pk = pkey(S.food.date, name, pid), ph = S.photos[pk];
  var h = '<div style="border:1px solid var(--line);border-radius:14px;padding:8px;margin:8px 0">' +
    '<div class="row between" style="margin-bottom:6px"><b style="font-size:14px">照片 ' + no + '</b>' +
    '<button class="btn small line" onclick="photoRemove(' + i + ',\'' + pid + '\',this)">移除</button></div>' +
    (ph ? '<img src="' + ph + '" alt="" style="width:100%;max-height:220px;object-fit:cover;border-radius:10px;display:block">' : '<div class="muted">照片載入中…</div>');
  if (S.food.ai && ph) h += renderAiBlock(name, i, m, pid, pk);
  return h + '</div>';
}
function renderAiBlock(name, i, m, pid, pk) {
  var mine = m.items.filter(function (it) { return it.ph === pid; });
  if (S.aiBusy[pk]) return '<div class="due" style="margin-top:8px">AI 正在看照片，約 5–15 秒…</div>';
  var h = '<div style="background:#f7f2ee;border-radius:12px;padding:10px 12px;margin-top:8px">';
  if (S.aiNote[pk]) h += '<div style="font-size:14px;margin-bottom:6px">' + esc(S.aiNote[pk]) + '</div>';
  if (mine.length) {
    var s = groupShare(m, pid), serv = S.aiServ[pk] || 1;
    h += '<div style="margin-bottom:6px;font-size:14px">' +
      (serv >= 1.5 && s === 1 ? '<b style="color:var(--warn)">這份看起來約 ' + serv + ' 人份，如果不是你一個人吃，請選你吃的比例：</b>' : '這張照片的份量，我吃了：') + '</div>' +
      '<select onchange="setShare(' + i + ',\'' + pid + '\',this.value)" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:10px;background:#fff;margin-bottom:6px">' +
      SHARES.map(function (x) { return '<option value="' + x[0] + '"' + (Math.abs(x[0] - s) < 0.01 ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<div class="muted" style="margin-bottom:6px">AI 的數字只是估計，份量和做法不同差很多，請用 − ＋ 調整或刪掉。</div>';
  }
  h += '<div class="row"><input id="hint_' + pid + '" placeholder="補充（選填），例如：4 個人分著吃" style="' + INPUT_STYLE + '">' +
    '<button class="btn small ghost" onclick="analyzePhoto(' + i + ',\'' + pid + '\')">' + (mine.length ? '重新辨識' : 'AI 辨識') + '</button></div></div>';
  return h;
}
// 沒拍到的部分，用文字描述讓 AI 估
function renderTextAi(name, i) {
  var key = pkey(S.food.date, name, 'txt');
  if (S.aiBusy[key]) return '<div class="due">AI 正在估算，約 5–15 秒…</div>';
  return '<div style="margin:8px 0">' + (S.aiNote[key] ? '<div style="font-size:14px;margin-bottom:6px">' + esc(S.aiNote[key]) + '</div>' : '') + '<div class="muted" style="margin-bottom:4px">沒拍到的部分，可以用文字說，AI 幫你估：</div><div class="row">' +
    '<input id="txt' + i + '" placeholder="例如：一碗牛肉麵，吃了一半" style="' + INPUT_STYLE + '">' +
    '<button class="btn small ghost" onclick="analyzeText(' + i + ')">估算</button></div></div>';
}
function setShare(i, pid, v) {
  var s = Number(v) || 1, m = mealOf(MEALS[i]);
  m.items.forEach(function (it) {
    if (it.ph !== pid) return;
    it.s = s; it.p = r1((it.bp != null ? it.bp : it.p) * s); it.k = Math.round((it.bk != null ? it.bk : it.k) * s);
  });
  persistMeal(i); render();
}

function foodNav(delta) {
  var today = foodToday();
  var d = delta === 0 ? today : shiftDate(S.food.date, delta);
  if (d > today) return;
  loadFood(d);
}
function shiftDate(s, n) {
  var d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function foodBump(field, delta) {
  var f = S.food, v = Math.max(0, (Number(f.checkin[field]) || 0) + delta);
  f.checkin[field] = v;
  var o = {}; o[field] = v;
  saveCheckin(o, f.date);
  render();
}

// 存一餐：重算合計、放進上傳佇列、同步到今日頁的摘要
function persistMeal(i) {
  var f = S.food, name = MEALS[i], m = mealOf(name), c = calcMeal(m);
  var rec = { date: f.date, meal: name, items: m.items, protein: c.protein, kcal: c.kcal, veg: m.veg, carb: m.carb, oil: m.oil, recorder: recorder() };
  enqueue('apiSaveMeal', [rec], 'meal_' + f.date + '_' + name);
  if (S.boot && f.date === S.boot.today) {
    var arr = (S.boot.meals || []).filter(function (r) { return r.meal !== name; });
    arr.push({ date: f.date, meal: name, items: m.items, protein: c.protein, kcal: c.kcal, veg: m.veg, carb: m.carb, oil: m.oil, photo: m.photos.length ? 'y' : '', photos: m.photos.slice(), recorder: recorder() });
    S.boot.meals = arr; lsSet('boot', S.boot);
  }
}
function itemQty(i, j, d) {
  var m = mealOf(MEALS[i]), it = m.items[j]; if (!it) return;
  it.q = Math.max(0.5, r1(it.q + d));
  persistMeal(i); render();
}
function itemDel(i, j) {
  mealOf(MEALS[i]).items.splice(j, 1);
  persistMeal(i); render();
}
function togglePlate(i, k) { var m = mealOf(MEALS[i]); m[k] = !m[k]; persistMeal(i); render(); }
function carbStep(i, d) { var m = mealOf(MEALS[i]); m.carb = Math.max(0, Math.min(4, r1(m.carb + d))); persistMeal(i); render(); }

// ── 挑食物的視窗 ──────────────────────────────────────
function foodCats() {
  var seen = {}, cats = [];
  (S.food.foods || []).forEach(function (x) { if (!seen[x.cat]) { seen[x.cat] = 1; cats.push(x.cat); } });
  cats.sort(function (a, b) {
    var ia = FOOD_CATS_ORDER.indexOf(a), ib = FOOD_CATS_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return cats;
}
function openPicker(i) {
  var cats = foodCats();
  S.pick = { meal: i, cat: cats[0] || '基本' };
  var box = el('pickBack');
  box.innerHTML = '<div class="pk-sheet" id="pickSheet"></div>';
  box.style.display = 'flex';
  document.documentElement.classList.add('mv-open');
  drawPicker(true);
}
function closePicker() {
  el('pickBack').style.display = 'none'; el('pickBack').innerHTML = '';
  document.documentElement.classList.remove('mv-open');
  S.pick = null; render();
}
function drawPicker(full) {
  var p = S.pick, name = MEALS[p.meal], m = mealOf(name);
  if (full) {
    el('pickSheet').innerHTML = '<div class="mv-head"><b id="pkTitle"></b><button class="mv-x" onclick="closePicker()">✕</button></div>' +
      '<div class="pk-cats" id="pkCats"></div><div id="pkList"></div>' +
      '<details class="pk-custom"><summary>找不到？自己填一項</summary>' +
      '<div class="setting"><span>名稱</span><input id="cuName" style="width:180px"></div>' +
      '<div class="setting"><span>蛋白質（g）</span><input id="cuP" inputmode="decimal"></div>' +
      '<div class="setting"><span>熱量（大卡）</span><input id="cuK" inputmode="decimal"></div>' +
      '<div class="setting"><span>整份已含飯麵</span><input id="cuW" type="checkbox" style="width:24px;height:24px"></div>' +
      '<div class="setting"><span>記到食物表，下次直接選</span><input id="cuS" type="checkbox" checked style="width:24px;height:24px"></div>' +
      '<div style="height:8px"></div><button class="btn big" onclick="addCustom()">加進這一餐</button></details>' +
      '<div style="height:12px"></div><button class="btn big ok" onclick="closePicker()">完成</button>';
  }
  el('pkTitle').textContent = name + '：加食物';
  el('pkCats').innerHTML = foodCats().map(function (c) {
    return '<button class="pk-chip' + (c === p.cat ? ' on' : '') + '" onclick="pickCat(this.getAttribute(\'data-c\'))" data-c="' + esc(c) + '">' + esc(c) + '</button>';
  }).join('');
  var list = (S.food.foods || []).filter(function (x) { return x.cat === p.cat; });
  el('pkList').innerHTML = list.map(function (x) {
    var n = 0; m.items.forEach(function (it) { if (it.n === x.name) n += it.q; });
    return '<button class="pk-item" onclick="pickFood(this.getAttribute(\'data-n\'))" data-n="' + esc(x.name) + '">' +
      '<span class="grow"><b>' + esc(x.name) + '</b><span class="muted"> ' + esc(x.portion) + '</span><br>' +
      '<span class="muted">' + x.protein + ' g 蛋白質・' + x.kcal + ' 大卡' + (x.whole ? '・已含飯麵' : '') + '</span></span>' +
      (n ? '<span class="pill ok">已加 ' + n + '</span>' : '<span class="pill">＋</span>') + '</button>';
  }).join('') || '<p class="muted">這個分類還沒有食物。</p>';
}
function pickCat(c) { S.pick.cat = c; drawPicker(false); }
function pickFood(name) {
  var x = (S.food.foods || []).filter(function (y) { return y.name === name; })[0]; if (!x) return;
  var m = mealOf(MEALS[S.pick.meal]);
  var ex = m.items.filter(function (it) { return it.n === x.name; })[0];
  if (ex) ex.q = r1(ex.q + 1);
  else m.items.push({ n: x.name, q: 1, p: x.protein, k: x.kcal, w: x.whole ? 1 : 0 });
  persistMeal(S.pick.meal); drawPicker(false);
}
function addCustom() {
  var name = el('cuName').value.trim(), p = Number(el('cuP').value), k = Number(el('cuK').value);
  if (!name) { toast('請填名稱'); return; }
  if (isNaN(p) || isNaN(k) || p < 0 || k < 0) { toast('蛋白質和熱量請填數字'); return; }
  var whole = el('cuW').checked;
  var m = mealOf(MEALS[S.pick.meal]);
  m.items.push({ n: name, q: 1, p: p, k: k, w: whole ? 1 : 0 });
  persistMeal(S.pick.meal);
  if (el('cuS').checked) {
    call('apiSaveFood', { name: name, portion: '1 份', protein: p, kcal: k, cat: '自訂', whole: whole }).then(function (r) {
      S.food.foods = r.foods; lsSet('foods', r.foods);
      if (S.pick) drawPicker(false);
    }).catch(function () { toast('這項沒存進食物表（離線），這一餐有記到'); });
  }
  el('cuName').value = ''; el('cuP').value = ''; el('cuK').value = '';
  toast('已加入「' + name + '」');
  drawPicker(false);
}

// ── 照片（一餐最多 4 張）──────────────────────────────
var MAX_PHOTOS = 4;
var photoMeal = 0;
function photoPick(i) {
  if (mealOf(MEALS[i]).photos.length >= MAX_PHOTOS) { toast('一餐最多 ' + MAX_PHOTOS + ' 張照片'); return; }
  photoMeal = i;
  var inp = el('photoIn'); inp.value = ''; inp.click();
}
function shrinkPhoto(file, maxSide, quality) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var w = img.naturalWidth, h = img.naturalHeight, sc = Math.min(1, maxSide / Math.max(w, h));
      var cv = document.createElement('canvas'); cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', quality));
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('讀不到這張照片')); };
    img.src = url;
  });
}
function newPid(prefix) { return prefix + Date.now().toString(36) + Math.floor(Math.random() * 36).toString(36); }
function photoChosen(inp) {
  var file = inp.files && inp.files[0]; if (!file) return;
  var i = photoMeal, name = MEALS[i], date = S.food.date, pid = newPid('p');
  shrinkPhoto(file, 1024, 0.72).then(function (d) {
    if (d.length > 450000) return shrinkPhoto(file, 800, 0.6);
    return d;
  }).then(function (d) {
    var m = mealOf(name);
    if (m.photos.length >= MAX_PHOTOS) { toast('一餐最多 ' + MAX_PHOTOS + ' 張照片'); return; }
    S.photos[pkey(date, name, pid)] = d;
    m.photos.push({ id: pid });
    enqueue('apiUploadPhoto', [date, name, d, recorder(), pid], 'photo_' + date + '_' + name + '_' + pid);
    persistMeal(i);
    render(); toast('照片已存，會自動上傳');
    if (S.food.ai) analyzePhoto(i, pid);
  }).catch(function (err) { toast((err && err.message) || '照片處理失敗'); });
}
function photoRemove(i, pid, btn) {
  if (!armed('ph' + pid, btn, '再按一次（連 AI 項目一起移除）')) return;
  var name = MEALS[i], date = S.food.date, m = mealOf(name);
  delete S.photos[pkey(date, name, pid)];
  m.photos = m.photos.filter(function (x) { return x.id !== pid; });
  m.items = m.items.filter(function (it) { return it.ph !== pid; });
  enqueue('apiGetPhoto', [date, name, true, pid], 'photo_' + date + '_' + name + '_' + pid);
  persistMeal(i); render();
}

// ── AI 估熱量（後端呼叫 Gemini，金鑰不在手機上）────────────
function knownNames(m, exceptPid) {
  return m.items.filter(function (it) { return it.ph !== exceptPid; }).map(function (it) { return it.n; });
}
// 把 AI 結果放進這一餐：同一張照片重新辨識會換掉自己的項目，其他照片、手動加的項目不動
function applyAi(i, pid, r) {
  var m = mealOf(MEALS[i]), old = m.items.filter(function (it) { return it.ph === pid; });
  var s = old.length && old[0].s ? old[0].s : 1;
  m.items = m.items.filter(function (it) { return it.ph !== pid; });
  (r.items || []).forEach(function (it) {
    // AI 估的是整份（已含飯麵、醬汁），標成整份，餐盤欄位不再另外加熱量；bp、bk 是還沒乘比例的原始估計
    m.items.push({ n: it.name, q: 1, p: r1(it.protein * s), k: Math.round(it.kcal * s), w: 1, ai: 1, d: it.portion, ph: pid, bp: it.protein, bk: it.kcal, s: s });
  });
  if (!old.length && (r.items || []).length) {
    m.veg = m.veg || !!r.veg; m.oil = m.oil || !!r.oil;
    m.carb = Math.min(4, Math.round((m.carb + (r.carb || 0)) * 2) / 2);
  }
}
function runAi(i, pid, key, photo, hint) {
  var name = MEALS[i], date = S.food.date, m = mealOf(name);
  if (S.aiBusy[key]) return;
  S.aiBusy[key] = true; render();
  call('apiAnalyzeFood', photo || '', hint, name, knownNames(m, pid)).then(function (r) {
    delete S.aiBusy[key];
    if (!S.food || S.food.date !== date) return;
    applyAi(i, pid, r);
    S.aiNote[key] = r.note || ((r.items || []).length ? '' : '看不出這是什麼食物，請手動加。');
    S.aiServ[key] = r.servings || 1;
    persistMeal(i); render();
    toast((r.items || []).length ? 'AI 已填入，請確認數字' : '沒辨識出食物');
  }).catch(function (err) {
    delete S.aiBusy[key];
    toast(err && err.message === 'NET' ? '連不上網路，之後可以按「AI 辨識」' : ((err && err.message) || '辨識失敗'), 4000);
    render();
  });
}
function analyzePhoto(i, pid) {
  var name = MEALS[i], key = pkey(S.food.date, name, pid), photo = S.photos[key];
  if (!photo) return;
  var hintEl = el('hint_' + pid);
  runAi(i, pid, key, photo, hintEl ? hintEl.value.trim() : '');
}
function analyzeText(i) {
  var name = MEALS[i], inp = el('txt' + i), text = inp ? inp.value.trim() : '';
  if (text.length < 2) { toast('請先寫一下吃了什麼'); return; }
  // 文字描述每次都是新的一組項目
  runAi(i, newPid('t'), pkey(S.food.date, name, 'txt'), '', text);
}
