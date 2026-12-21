// 飲食建議：依今天已經吃的熱量和蛋白質，算出剩下的額度，並用白話建議接下來怎麼吃。
// 純計算，不連網。依賴 food.js 的 MEALS、KC、calcMeal、dayTotals、kcalRange、proteinGoal、r1、fmtN、esc。
// 先載入 food.js，再載入這支，再載入 app.js。

var MAIN_MEALS = ['早餐', '午餐', '晚餐'];
var MEAL_WEIGHT = { '早餐': 0.28, '午餐': 0.36, '晚餐': 0.36 };
// 超過這個鐘點還沒記錄，就當作這餐已經過了（今天才用）
var MEAL_PAST_HOUR = { '早餐': 10.5, '午餐': 15, '晚餐': 22 };
var PROTEIN_PORTION_G = 7;   // 一份蛋白質約 7 g
var PROTEIN_PORTION_KCAL = 60; // 一份蛋白質約 60 大卡

function mealLogged(m) { return !!(m && ((m.items || []).length || m.carb || m.veg || m.oil)); }
function roundTo(n, step) { return Math.round(n / step) * step; }

// 一餐預算 → 白話餐盤：半盤蔬菜、幾份蛋白質、澱粉幾個拳頭
function plateFor(kcalMid, proteinG) {
  var portions = Math.max(1, roundTo(proteinG / PROTEIN_PORTION_G, 0.5));
  // 蛋白質食物的熱量最多佔這餐預算的六成，預算很少時蛋白質也只能先吃到這裡
  var cap = Math.max(1, Math.floor(kcalMid * 0.6 / PROTEIN_PORTION_KCAL * 2) / 2);
  var capped = portions > cap;
  if (capped) portions = cap;
  var carbBudget = kcalMid - KC.veg - 45 - portions * PROTEIN_PORTION_KCAL;
  var fists = Math.max(0, Math.min(2, roundTo(carbBudget / KC.carb, 0.5)));
  return { portions: portions, grams: Math.round(portions * PROTEIN_PORTION_G), fists: fists, capped: capped };
}
function plateText(p) {
  var carb = p.fists === 0 ? '澱粉這餐可以不吃或只吃幾口' : '澱粉約 ' + p.fists + ' 個拳頭';
  return '半盤蔬菜、蛋白質約 ' + p.portions + ' 份（約 ' + p.grams + ' g）、' + carb;
}

// 食物表裡「一份 ≈ 7 g 蛋白質」的基本食物，給白話舉例
function proteinExamples(foods) {
  var list = (foods || []).filter(function (x) { return x.cat === '基本' && !x.whole && x.protein >= 6 && x.protein <= 8; });
  return list.slice(0, 4).map(function (x) { return x.name + ' ' + x.portion.replace(/（.*?）/g, ''); }).join('、');
}

/**
 * meals：{餐名: 餐}；ci：當天打卡；opts：{ isToday, hour, foods }
 * 回傳 { eaten, left, headline, upcoming:[{meal,kcalLo,kcalHi,protein,plate}], alerts:[], wrap }
 */
function buildAdvice(meals, ci, opts) {
  opts = opts || {};
  var kr = kcalRange(), pGoal = proteinGoal();
  var t = dayTotals(meals, ci);
  var left = { kLo: kr.min - t.kcal, kHi: kr.max - t.kcal, p: pGoal - t.protein };
  var logged = MEALS.filter(function (n) { return mealLogged(meals[n]); });
  var out = { eaten: t, left: left, upcoming: [], alerts: [], wrap: '', logged: logged.length, kr: kr, pGoal: pGoal };

  // 還沒到的正餐：沒記錄、排在最後一個已記錄的餐之後、而且（今天）鐘點還沒過
  var lastIdx = -1;
  logged.forEach(function (n) { lastIdx = Math.max(lastIdx, MEALS.indexOf(n)); });
  var upcoming = [];
  if (opts.isToday) {
    MAIN_MEALS.forEach(function (n) {
      if (mealLogged(meals[n])) return;
      if (MEALS.indexOf(n) < lastIdx) return;
      if (typeof opts.hour === 'number' && opts.hour >= MEAL_PAST_HOUR[n]) return;
      upcoming.push(n);
    });
  }

  if (opts.isToday && upcoming.length && left.kHi > 120) {
    var wSum = 0; upcoming.forEach(function (n) { wSum += MEAL_WEIGHT[n]; });
    upcoming.forEach(function (n) {
      var w = MEAL_WEIGHT[n] / wSum;
      var lo = Math.max(0, roundTo(left.kLo * w, 10)), hi = Math.max(lo, roundTo(left.kHi * w, 10));
      var pg = Math.max(0, left.p) * w;
      pg = Math.min(40, Math.max(PROTEIN_PORTION_G * 2, roundTo(pg, 5))); // 至少兩份；一餐吃太多蛋白質身體用不完，最多抓 40 g
      out.upcoming.push({ meal: n, kcalLo: lo, kcalHi: hi, protein: pg, plate: plateFor((lo + hi) / 2, pg) });
    });
    var pSum = 0; out.upcoming.forEach(function (u) { pSum += u.protein; });
    if (left.p - pSum > 10) {
      out.alerts.push('蛋白質一餐吃太多身體用不完，這幾餐吃滿後還差約 ' + Math.round(left.p - pSum) + ' g，可以加一個點心補（例如茶葉蛋、無糖豆漿）。');
    }
    if (out.upcoming.some(function (u) { return u.plate.capped; })) {
      out.alerts.push('剩下的熱量不多，蛋白質很難今天補滿。把下一餐的肉、蛋、豆腐吃足就好，差的明天正餐再補。');
    }
  }

  // 提醒
  var kFrac = t.kcal / kr.min;
  var pFrac = t.protein / pGoal;
  if (t.kcal > kr.max) {
    out.alerts.push('今天已經超過目標約 ' + fmtN(t.kcal - kr.max) + ' 大卡。不用硬少吃來補，之後吃得清淡一點（蔬菜加一份蛋白質），吃完走一走就好。');
  } else if (logged.length && kFrac >= 0.4 && pFrac < kFrac * 0.7 && out.upcoming.length) {
    out.alerts.push('蛋白質比熱量落後（熱量已吃 ' + Math.round(kFrac * 100) + '%、蛋白質才 ' + Math.round(pFrac * 100) + '%）。下一餐先把肉、蛋、豆腐吃足。');
  }
  var mainLogged = MAIN_MEALS.filter(function (n) { return mealLogged(meals[n]); });
  var noVeg = mainLogged.filter(function (n) { return !meals[n].veg; });
  if (noVeg.length) out.alerts.push(noVeg.join('、') + '沒有勾半盤蔬菜' + (opts.isToday ? '，下一餐把蔬菜補上。' : '。'));
  var fruit = Number(ci && ci.fruit) || 0;
  if ((!opts.isToday || (opts.hour || 0) >= 17) && fruit < 2 && logged.length) out.alerts.push('水果' + (opts.isToday ? '還差 ' : '少了 ') + (2 - fruit) + ' 份（一天 2 份，一份一個拳頭）。');
  if (opts.weekTreat > 1) out.alerts.push('本週手搖飲和甜點已經 ' + opts.weekTreat + ' 次，接下來改喝無糖茶或黑咖啡。');

  // 全天總結（沒有後面的正餐時）
  if (logged.length && !out.upcoming.length && !opts.isToday) {
    out.wrap = '這天吃了約 ' + fmtN(t.kcal) + ' 大卡（目標 ' + fmtN(kr.min) + '–' + fmtN(kr.max) + '）、蛋白質 ' + t.protein + ' g（目標 ' + pGoal + '）。';
  } else if (logged.length && !out.upcoming.length) {
    if (t.kcal > kr.max) {
      out.wrap = '今天熱量超過一些，蛋白質' + (left.p > 0 ? '還差 ' + Math.round(left.p) + ' g' : '達標了') + '。';
    } else if (left.p > 5 && left.kHi > 120) {
      var pg2 = Math.round(left.p);
      out.wrap = '蛋白質還差約 ' + pg2 + ' g，熱量還有約 ' + fmtN(Math.max(0, left.kLo)) + '–' + fmtN(left.kHi) + ' 大卡。點心或宵夜可以補一份蛋白質（例如 ' + (proteinExamples(opts.foods) || '雞蛋、豆腐、無糖豆漿') + '），不要吃甜的。';
    } else if (left.p > 5) {
      out.wrap = '蛋白質還差約 ' + Math.round(left.p) + ' g，但熱量已經差不多了，不用硬補，明天正餐多一份蛋白質。';
    } else if (t.kcal < kr.min * 0.85 && (opts.hour || 0) >= 20 || (!opts.isToday && t.kcal < kr.min * 0.85)) {
      out.wrap = '今天吃得比目標少 ' + fmtN(kr.min - t.kcal) + ' 大卡以上，蛋白質有達標。不用特別補，明天正常吃，不要故意餓。';
    } else {
      out.wrap = '今天熱量和蛋白質都在目標附近，很好。';
    }
  }
  return out;
}

function kcalSpan(lo, hi) { return lo === hi ? fmtN(lo) : fmtN(lo) + '–' + fmtN(hi); }

// 「接下來怎麼吃」卡片
function renderAdviceCard(a, opts) {
  opts = opts || {};
  if (!a.logged && !a.upcoming.length) {
    return '<div class="card"><h2>接下來怎麼吃</h2><p class="muted">記下第一餐後，App 會算出今天還剩多少額度，並建議下一餐怎麼搭。</p></div>';
  }
  var h = '<div class="card"><h2>' + (opts.isToday ? '接下來怎麼吃' : '這一天回顧') + '</h2>';
  if (!opts.isToday) {
    if (a.wrap) h += '<p style="margin:0 0 8px">' + esc(a.wrap) + '</p>';
    a.alerts.forEach(function (x) { h += '<div class="due">' + esc(x) + '</div>'; });
    return h + '</div>';
  }
  h += '<p style="margin:0 0 8px">已吃約 <b>' + fmtN(a.eaten.kcal) + '</b> 大卡、蛋白質 <b>' + a.eaten.protein + '</b> g。' +
    (a.left.kHi > 0 ? '全天還剩約 <b>' + kcalSpan(Math.max(0, a.left.kLo), a.left.kHi) + '</b> 大卡' : '熱量已經用完') +
    (a.left.p > 0 ? '、蛋白質還差 <b>' + Math.round(a.left.p) + '</b> g。' : '，蛋白質達標。') + '</p>';
  a.upcoming.forEach(function (u) {
    h += '<div style="background:#f7f2ee;border-radius:12px;padding:10px 12px;margin-bottom:8px"><b>' + u.meal + '</b>：約 ' + kcalSpan(u.kcalLo, u.kcalHi) +
      ' 大卡<div class="muted" style="margin-top:2px">' + plateText(u.plate) + '</div></div>';
  });
  if (a.upcoming.length) {
    var ex = proteinExamples(opts.foods);
    if (ex) h += '<p class="muted" style="margin:0 0 8px">一份蛋白質 ≈ 7 g：' + esc(ex) + '。</p>';
  }
  if (a.wrap) h += '<p style="margin:0 0 8px">' + esc(a.wrap) + '</p>';
  a.alerts.forEach(function (x) { h += '<div class="due">' + esc(x) + '</div>'; });
  h += '<p class="muted" style="margin:6px 0 0">這是依你記下的資料算的粗估，餓了就吃、吃不下就別硬塞，只當參考。</p></div>';
  return h;
}

// 今日頁的一行提示
function adviceOneLine(a) {
  if (a.upcoming.length) {
    var u = a.upcoming[0];
    return '下一餐（' + u.meal + '）約 ' + kcalSpan(u.kcalLo, u.kcalHi) + ' 大卡、蛋白質約 ' + u.plate.grams + ' g';
  }
  if (a.wrap) return a.wrap;
  return '';
}
