// 飲食記錄：五餐、蛋白質加總、餐盤勾選、拍照、粗估熱量
// 依賴 app.js 的 S、call、enqueue、saveCheckin、recorder、toast、render、esc、fmtDate、lsGet、lsSet、pad、todayStr
// 先載入這支，再載入 app.js（app.js 最後才啟動，所以函式都已存在）。

var MEALS = ['早餐', '午餐', '點心', '晚餐', '宵夜'];
// 粗估用的數字（大卡）：澱粉一拳頭、半盤蔬菜、油一茶匙、水果一份、手搖飲或甜點一次
var KC = { carb: 140, veg: 25, oil: 45, fruit: 60, treat: 250 };
var FOOD_CATS_ORDER = ['基本', '便利商店', '義大利麵', '韓式', '壽喜燒', '早午餐', '自訂'];

// 狀態放在 app.js 的 S：S.food（目前顯示的那一天）、S.photos（'日期|餐名' → 縮圖）、S.pick（挑食物視窗）

function emptyMeal() { return { items: [], veg: false, carb: 0, oil: false, hasPhoto: false }; }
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
  return { items: r.items || [], veg: !!r.veg, carb: Number(r.carb) || 0, oil: !!r.oil, hasPhoto: !!r.photo };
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
  h += '<p class="muted" style="margin:6px 0 0">已記 ' + t.meals + ' 餐，其中 ' + t.veg + ' 餐有半盤蔬菜。</p></div>';
  return h;
}

// ── 載入某一天 ────────────────────────────────────────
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
    MEALS.forEach(function (n, i) { if (f.meals[n] && f.meals[n].hasPhoto && !S.photos[date + '|' + n]) fetchPhoto(date, n); });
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
      f.meals[r.meal] = { items: r.items || [], veg: !!r.veg, carb: Number(r.carb) || 0, oil: !!r.oil, hasPhoto: old.hasPhoto };
    }
    if (j.fn === 'apiSaveCheckin' && j.args[0].date === f.date) {
      ['water', 'fruit', 'treat'].forEach(function (k) { if (j.args[0][k] !== undefined) f.checkin[k] = j.args[0][k]; });
    }
    if (j.fn === 'apiUploadPhoto' && j.args[0] === f.date) {
      S.photos[f.date + '|' + j.args[1]] = j.args[2];
      var m = f.meals[j.args[1]] || (f.meals[j.args[1]] = emptyMeal()); m.hasPhoto = true;
    }
    if (j.fn === 'apiGetPhoto' && j.args[0] === f.date && j.args[2] === true) {
      delete S.photos[f.date + '|' + j.args[1]];
      if (f.meals[j.args[1]]) f.meals[j.args[1]].hasPhoto = false;
    }
  });
}
function fetchPhoto(date, meal) {
  call('apiGetPhoto', date, meal).then(function (r) {
    if (r && r.dataUrl) { S.photos[date + '|' + meal] = r.dataUrl; if (S.page === 'food' && S.food && S.food.date === date) render(); }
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

  MEALS.forEach(function (name, i) { h += renderMealCard(name, i); });
  h += '<p class="muted" style="padding:0 6px">熱量是粗估：蛋白質食物照食物表，澱粉一拳頭 ' + KC.carb + '、半盤蔬菜 ' + KC.veg + '、油一茶匙 ' + KC.oil +
    ' 大卡。外食整份已含飯麵，就不再另外加。食物表的數字可以在試算表修改。</p>';
  return h;
}

function renderMealCard(name, i) {
  var f = S.food, m = f.meals[name] || emptyMeal(), c = calcMeal(m);
  var has = m.items.length > 0;
  var h = '<div class="card meal"><div class="row between"><h2>' + name + '</h2>' +
    '<span class="muted">' + (has || m.carb || m.veg || m.oil ? c.protein + ' g 蛋白質・約 ' + fmtN(c.kcal) + ' 大卡' : '還沒記錄') + '</span></div>';
  m.items.forEach(function (it, j) {
    h += '<div class="field"><div class="grow" style="min-width:0"><label>' + esc(it.n) + (it.ai ? ' <span class="pill warn">AI 估</span>' : '') + '</label>' +
      '<div class="muted">' + (it.d ? esc(it.d) + '・' : '') + r1(it.q * it.p) + ' g・' + Math.round(it.q * it.k) + ' 大卡</div></div>' +
      '<div class="stepper"><button onclick="itemQty(' + i + ',' + j + ',-0.5)">−</button><b>' + it.q + '</b>' +
      '<button onclick="itemQty(' + i + ',' + j + ',0.5)">+</button>' +
      '<button onclick="itemDel(' + i + ',' + j + ')" style="background:#f1e8e3;color:var(--sub);font-size:16px">✕</button></div></div>';
  });
  if (has) h += '<div class="muted" style="margin:2px 0 6px">共 ' + c.portions + ' 份</div>';
  h += '<div class="row" style="margin:6px 0 4px"><button class="btn small ghost" onclick="openPicker(' + i + ')">＋ 加食物</button>' +
    '<button class="btn small line" onclick="photoPick(' + i + ')">' + (m.hasPhoto ? '換照片' : '拍照／選照片') + '</button></div>';
  var ph = S.photos[S.food.date + '|' + name];
  if (m.hasPhoto) {
    h += '<div style="margin:8px 0;position:relative">' +
      (ph ? '<img src="' + ph + '" alt="" style="width:100%;max-height:260px;object-fit:cover;border-radius:12px;display:block">' : '<div class="muted">照片載入中…</div>') +
      '<button onclick="photoRemove(' + i + ',this)" style="position:absolute;right:8px;top:8px;background:rgba(43,37,34,.7);color:#fff;border-radius:16px;padding:6px 12px;font-size:13px">移除</button></div>';
  }
  if (m.hasPhoto && ph && S.food.ai) h += renderAiBlock(name, i, m);
  h += '<div class="field"><label>半盤蔬菜</label><button class="toggle' + (m.veg ? ' on' : '') + '" onclick="togglePlate(' + i + ',\'veg\')">' + (m.veg ? '有' : '沒有') + '</button></div>';
  h += '<div class="field"><div><label>澱粉</label><div class="muted">一個拳頭算 1</div></div>' +
    '<div class="stepper"><button onclick="carbStep(' + i + ',-0.5)">−</button><b>' + m.carb + ' 拳</b><button onclick="carbStep(' + i + ',0.5)">+</button></div></div>';
  h += '<div class="field"><label>油 1 茶匙</label><button class="toggle' + (m.oil ? ' on' : '') + '" onclick="togglePlate(' + i + ',\'oil\')">' + (m.oil ? '有' : '沒有') + '</button></div>';
  if (c.whole) h += '<div class="muted">這餐有整份外食，熱量以整份為準，餐盤勾選只當提醒。</div>';
  return h + '</div>';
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
    arr.push({ date: f.date, meal: name, items: m.items, protein: c.protein, kcal: c.kcal, veg: m.veg, carb: m.carb, oil: m.oil, photo: m.hasPhoto ? 'y' : '', recorder: recorder() });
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

// ── 照片 ──────────────────────────────────────────────
var photoMeal = 0;
function photoPick(i) {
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
function photoChosen(inp) {
  var file = inp.files && inp.files[0]; if (!file) return;
  var i = photoMeal, name = MEALS[i], date = S.food.date;
  shrinkPhoto(file, 1024, 0.72).then(function (d) {
    if (d.length > 450000) return shrinkPhoto(file, 800, 0.6);
    return d;
  }).then(function (d) {
    S.photos[date + '|' + name] = d;
    mealOf(name).hasPhoto = true;
    enqueue('apiUploadPhoto', [date, name, d, recorder()], 'photo_' + date + '_' + name);
    if (S.boot && date === S.boot.today) {
      var r = (S.boot.meals || []).filter(function (x) { return x.meal === name; })[0];
      if (r) { r.photo = 'y'; lsSet('boot', S.boot); }
    }
    render(); toast('照片已存，會自動上傳');
    if (S.food.ai) analyzeMeal(i);
  }).catch(function (err) { toast((err && err.message) || '照片處理失敗'); });
}
function photoRemove(i, btn) {
  if (!armed('ph' + i, btn, '再按一次移除')) return;
  var name = MEALS[i], date = S.food.date;
  delete S.photos[date + '|' + name];
  mealOf(name).hasPhoto = false;
  enqueue('apiGetPhoto', [date, name, true], 'photo_' + date + '_' + name);
  render();
}

// ── AI 看照片估熱量（後端呼叫 Gemini，金鑰不在手機上）────────────
function renderAiBlock(name, i, m) {
  var key = S.food.date + '|' + name;
  var hasAi = m.items.some(function (it) { return it.ai; });
  if (S.aiBusy[key]) return '<div class="due">AI 正在看照片，約 5–15 秒…</div>';
  var h = '<div style="background:#f7f2ee;border-radius:12px;padding:10px 12px;margin:6px 0">';
  if (S.aiNote[key]) h += '<div style="font-size:14px;margin-bottom:6px">' + esc(S.aiNote[key]) + '</div>';
  if (hasAi) h += '<div class="muted" style="margin-bottom:6px">AI 的數字只是估計，份量和做法不同差很多，請照實際情況用 − ＋ 調整或刪掉。</div>';
  h += '<div class="row"><input id="hint' + i + '" placeholder="補充（選填），例如：只吃一半" style="flex:1;min-width:0;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:#fff">' +
    '<button class="btn small ghost" onclick="analyzeMeal(' + i + ')">' + (hasAi ? '重新辨識' : 'AI 辨識') + '</button></div></div>';
  return h;
}
function analyzeMeal(i) {
  var f = S.food, name = MEALS[i], date = f.date, key = date + '|' + name;
  var photo = S.photos[key];
  if (!photo || S.aiBusy[key]) return;
  var hintEl = el('hint' + i), hint = hintEl ? hintEl.value.trim() : '';
  S.aiBusy[key] = true; render();
  call('apiAnalyzeFood', photo, hint, name).then(function (r) {
    delete S.aiBusy[key];
    if (!S.food || S.food.date !== date) return;
    var m = mealOf(name);
    m.items = m.items.filter(function (it) { return !it.ai; });
    (r.items || []).forEach(function (it) {
      // AI 估的是整份（已含飯麵、醬汁），所以標成整份，餐盤欄位不再另外加熱量
      m.items.push({ n: it.name, q: 1, p: it.protein, k: it.kcal, w: 1, ai: 1, d: it.portion });
    });
    if ((r.items || []).length) { m.veg = !!r.veg; m.carb = r.carb || 0; m.oil = !!r.oil; }
    S.aiNote[key] = r.note || ((r.items || []).length ? '' : '看不出這是什麼食物，請手動加。');
    persistMeal(i); render();
    toast((r.items || []).length ? 'AI 已填入，請確認數字' : '沒辨識出食物');
  }).catch(function (err) {
    delete S.aiBusy[key];
    toast(err && err.message === 'NET' ? '連不上網路，照片已存，之後可按「AI 辨識」' : ((err && err.message) || '辨識失敗'), 4000);
    render();
  });
}
