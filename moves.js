// 訓練動作圖解：用程式畫小人線條動畫（不用外部圖片或套件）。
// 小人是側面圖，面向右邊；深色是靠近你的那一側手腳，淺色是另一側。
(function () {
  'use strict';

  // ── 骨架長度（畫布 200×150，地面在 y=132）──────────────
  var L = { t: 46, ua: 24, fa: 22, th: 33, sh: 31, ft: 9, nk: 12 };
  var GROUND = 132;
  var INK = '#2b2522', FAR = '#c4b4aa', GEAR = '#9a8d85', DB = '#d9735b', FLOOR = '#e6dcd5';

  // 角度：0 = 朝下、90 = 朝前（右）、180 = 朝上、-90 = 朝後（左）
  function dir(a) { a = a * Math.PI / 180; return [Math.sin(a), Math.cos(a)]; }
  function add(p, len, a) { var v = dir(a); return [p[0] + len * v[0], p[1] + len * v[1]]; }
  function ang(dx, dy) { return Math.atan2(dx, dy) * 180 / Math.PI; }
  function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }

  // 兩節肢體反推（給目標點，算出關節）；b = 1 或 -1 決定膝蓋／手肘往哪邊彎
  function ik(base, tgt, l1, l2, b) {
    var dx = tgt[0] - base[0], dy = tgt[1] - base[1];
    var d = Math.min(Math.sqrt(dx * dx + dy * dy), l1 + l2 - 0.01);
    d = Math.max(d, Math.abs(l1 - l2) + 0.01);
    var a0 = ang(dx, dy);
    var c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    var al = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
    var a1 = a0 + b * al;
    var j = add(base, l1, a1);
    return [a1, ang(tgt[0] - j[0], tgt[1] - j[1])];
  }

  // 由姿勢參數算出各關節位置
  function solve(P) {
    var H = [0, 0], off = [0, 0];
    if (P.an[0] === 'H') { off = [P.an[1], P.an[2]]; H = off.slice(); }
    var N = add(H, L.t, P.t);
    var j = { H: H, N: N, Hd: add(N, L.nk, P.t + (P.hd || 0)) };
    ['N', 'F'].forEach(function (s) {
      var a = P['a' + s] || P.aN, l = P['l' + s] || P.lN, la, ll;
      la = a.k ? ik(N, a.k, L.ua, L.fa, a.b || 1) : a;
      j['E' + s] = add(N, L.ua, la[0]); j['W' + s] = add(j['E' + s], L.fa, la[1]);
      j['wa' + s] = la[1];
      ll = l.k ? ik(H, l.k, L.th, L.sh, l.b || -1).concat([l.f]) : l;
      j['K' + s] = add(H, L.th, ll[0]); j['A' + s] = add(j['K' + s], L.sh, ll[1]); j['T' + s] = add(j['A' + s], L.ft, ll[2]);
      j['sa' + s] = ll[1];
    });
    if (P.an[0] !== 'H') {
      var r = j[P.an[0]], dx = P.an[1] - r[0], dy = P.an[2] - r[1];
      for (var k in j) if (j[k] && j[k].length === 2) j[k] = [j[k][0] + dx, j[k][1] + dy];
    }
    j.c = P.c || 0; j.t = P.t;
    return j;
  }

  // 兩個姿勢之間平滑過渡
  function lerpV(a, b, f) {
    if (typeof a === 'number') return a + (b - a) * f;
    if (Array.isArray(a)) return a.map(function (x, i) { return typeof x === 'number' ? lerpV(x, b[i], f) : x; });
    if (a && typeof a === 'object') { var o = {}; for (var k in a) o[k] = lerpV(a[k], b[k], f); return o; }
    return a;
  }
  function lerpPose(A, B, f) {
    var o = {};
    for (var k in A) o[k] = (k in B) ? lerpV(A[k], B[k], f) : A[k];
    for (var k2 in B) if (!(k2 in o)) o[k2] = B[k2];
    return o;
  }
  function ease(f) { return f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2; }

  // ── 畫圖小工具 ─────────────────────────────────────
  function f1(n) { return Math.round(n * 10) / 10; }
  function ln(a, b, col, w) {
    return '<line x1="' + f1(a[0]) + '" y1="' + f1(a[1]) + '" x2="' + f1(b[0]) + '" y2="' + f1(b[1]) + '" stroke="' + col + '" stroke-width="' + (w || 5) + '" stroke-linecap="round"/>';
  }
  function pl(pts, col, w) {
    return '<polyline points="' + pts.map(function (p) { return f1(p[0]) + ',' + f1(p[1]); }).join(' ') +
      '" fill="none" stroke="' + col + '" stroke-width="' + (w || 5) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function rc(x, y, w, h, col, r) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (r || 2) + '" fill="' + col + '"/>'; }
  function ci(p, r, col) { return '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + r + '" fill="' + col + '"/>'; }
  // 啞鈴：在手的位置，角度 a 是握把方向
  function dumb(p, a) {
    var v = dir(a), q1 = [p[0] - 6 * v[0], p[1] - 6 * v[1]], q2 = [p[0] + 6 * v[0], p[1] + 6 * v[1]];
    return ln(q1, q2, DB, 3) + ci(q1, 3.6, DB) + ci(q2, 3.6, DB);
  }
  function floor() { return ln([6, GROUND + 3], [194, GROUND + 3], FLOOR, 3); }
  function focus(p) { return '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="11" fill="rgba(217,115,91,.22)"/>'; }

  function body(j) {
    var s = '';
    // 遠側手腳（淺色）
    s += pl([j.H, j.KF, j.AF, j.TF], FAR) + pl([j.N, j.EF, j.WF], FAR);
    // 軀幹（可以彎成弧線，例如貓牛式）
    var m = mid(j.H, j.N), pv = dir(j.t - 90), cp = [m[0] + pv[0] * j.c * 2, m[1] + pv[1] * j.c * 2];
    s += '<path d="M' + f1(j.H[0]) + ',' + f1(j.H[1]) + ' Q' + f1(cp[0]) + ',' + f1(cp[1]) + ' ' + f1(j.N[0]) + ',' + f1(j.N[1]) +
      '" fill="none" stroke="' + INK + '" stroke-width="7" stroke-linecap="round"/>';
    s += ln(j.N, j.Hd, INK, 5) + ci(j.Hd, 8, INK);
    // 近側手腳（深色）
    s += pl([j.H, j.KN, j.AN, j.TN], INK) + pl([j.N, j.EN, j.WN], INK);
    return s;
  }

  // ── 姿勢簡寫 ───────────────────────────────────────
  var STAND = { t: 180, aN: [6, 2], lN: [0, 0, 90], an: ['AN', 100, GROUND] };
  function P(o) { var r = {}; for (var k in STAND) r[k] = STAND[k]; for (var k2 in o) r[k2] = o[k2]; return r; }

  // ── 動作資料 ───────────────────────────────────────
  // f：姿勢清單；seq：播放順序；lb：每個姿勢的說明；hold/move：停留與移動毫秒
  var M = {};

  M.goblet = {
    name: '高腳杯深蹲', area: '大腿前側、屁股',
    f: [
      P({ t: 180, aN: [15, 165], an: ['AN', 95, GROUND] }),
      P({ t: 147, aN: [42, 175], lN: [84, -28, 90], an: ['AN', 95, GROUND] })
    ],
    lb: ['① 雙手把啞鈴抱在胸前，站直', '② 屁股往後往下坐，蹲到大腿約和地面平行'],
    focus: function (j) { return focus(mid(j.H, j.KN)) + focus(j.H); },
    gear: function (j) { return dumbV(j.WN); },
    how: ['雙腳打開比肩膀稍寬，腳尖微微朝外。', '一顆啞鈴直立，雙手捧住上端，貼在胸前。', '吸氣，像要坐到後面的椅子一樣，屁股往後、往下坐。', '蹲到大腿大約和地面平行，膝蓋朝著腳尖的方向。', '吐氣，用腳跟踩地站起來，站直時夾一下屁股。'],
    tips: ['整個腳掌踩穩，腳跟不要離地。', '胸口挺起來，眼睛看前方。', '蹲不到平行沒關係，先蹲到舒服、腰不會彎的深度。'],
    bad: ['膝蓋往內夾：膝蓋要跟腳尖同一個方向。', '駝背、啞鈴離開身體：把啞鈴貼緊胸口。', '腳跟抬起來：重心放在腳掌中間到腳跟。']
  };
  function dumbV(p) { return ln([p[0], p[1] - 7], [p[0], p[1] + 7], DB, 4) + ci([p[0], p[1] - 7], 4, DB) + ci([p[0], p[1] + 7], 4, DB); }

  M.bwsquat = {
    name: '徒手深蹲', area: '大腿、屁股（熱身用）',
    f: [
      P({ t: 180, aN: [8, 4], an: ['AN', 95, GROUND] }),
      P({ t: 147, aN: [95, 95], lN: [84, -28, 90], an: ['AN', 95, GROUND] })
    ],
    lb: ['① 站直，雙腳比肩膀稍寬', '② 屁股往後坐，手往前伸保持平衡'],
    focus: function (j) { return focus(mid(j.H, j.KN)); },
    how: ['雙腳打開比肩膀稍寬，腳尖微微朝外。', '屁股往後、往下坐，同時雙手往前伸直幫忙平衡。', '蹲到舒服的深度，再用腳跟踩地站起來。'],
    tips: ['這是熱身，速度放慢、動作做順就好，不用蹲很深。', '膝蓋朝腳尖方向，腳跟不離地。'],
    bad: ['膝蓋往內夾。', '彎腰駝背去低頭看地板。']
  };

  M.rdl = {
    name: '啞鈴羅馬尼亞硬舉', area: '大腿後側、屁股',
    f: [
      P({ t: 180, aN: [0, 0], an: ['AN', 100, GROUND] }),
      P({ t: 115, aN: [-12, -12], lN: [30, -8, 90], an: ['AN', 100, GROUND] })
    ],
    lb: ['① 雙手各拿一顆啞鈴，自然垂在大腿前', '② 屁股往後推、上半身往前倒，背保持平直'],
    focus: function (j) { return focus(mid(j.H, j.KN)) + focus(j.H); },
    gear: function (j) { return dumb(j.WN, 90); },
    how: ['雙腳與骨盆同寬站好，雙手各拿一顆啞鈴，垂在大腿前面。', '膝蓋微彎、固定不動。', '屁股往後推（像用屁股去關身後的門），上半身自然往前倒。', '啞鈴貼著大腿往下滑，到膝蓋下方、大腿後側有被拉緊的感覺就停。', '用屁股出力把身體拉回站直。'],
    tips: ['動作是「屁股往後推」，不是「彎腰往下」。', '整個過程背打直，從頭到屁股像一塊平板。', '大腿後側覺得緊，就是做對了。'],
    bad: ['駝背圓背：最容易傷到腰，重量先減輕。', '把它做成深蹲（膝蓋彎太多）：膝蓋只要微彎。', '啞鈴離身體太遠：要貼著腿上下。']
  };

  M.row = {
    name: '坐姿划船機', area: '上背、手臂',
    f: [
      { t: 180, aN: [90, 90], lN: [85, 62, 170], an: ['H', 70, 97] },
      { t: 180, aN: [-38, 84], lN: [85, 62, 170], an: ['H', 70, 97] }
    ],
    lb: ['① 坐直，手臂往前伸直握住把手', '② 手肘往後拉，把手拉到肚子前，夾背'],
    scene: function () {
      return floor() + rc(44, 99, 42, 6, GEAR) + ln([66, 105], [66, GROUND], GEAR, 4) + ln([178, 30], [178, GROUND], GEAR, 6) +
        ln([142, 96], [142, 124], GEAR, 4);
    },
    gear: function (j) { return ln(j.WN, [178, j.WN[1]], '#bfb2a9', 1.5) + ln([j.WN[0], j.WN[1] - 5], [j.WN[0], j.WN[1] + 5], DB, 4); },
    focus: function (j) { return focus(mid(j.N, j.H)); },
    how: ['坐上座椅，雙腳踩在前面的踏板，膝蓋微彎。', '身體坐直，手臂往前伸直握住把手。', '手肘貼著身體往後拉，把手拉到肚子前方。', '拉到底時把兩邊肩胛骨往中間夾，停 1 秒。', '慢慢把手放回前面，手臂伸直。'],
    tips: ['用背出力，想像「手肘往後拉」，手只是掛鉤。', '肩膀放鬆往下，不要聳肩。', '這是你原本就有在做的動作，重點是重量要慢慢往上加。'],
    bad: ['身體前後大幅搖晃借力：上半身保持不動。', '聳肩、縮脖子。', '放回去時太快，被重量拉走。']
  };

  M.incline = {
    name: '上斜啞鈴臥推', area: '胸口、手臂後側',
    f: [
      { t: -125, aN: { k: [80, 72], b: -1 }, lN: [93, 3, 90], an: ['H', 115, 100] },
      { t: -125, aN: [178, 180], lN: [93, 3, 90], an: ['H', 115, 100] }
    ],
    lb: ['① 躺在斜椅上，啞鈴在胸口兩側', '② 往上推到手臂伸直，在胸口正上方'],
    scene: function () {
      var a = [116, 108], b = add(a, 56, -125);
      return floor() + ln(a, b, GEAR, 6) + ln([116, 108], [140, 108], GEAR, 6) + ln([118, 110], [118, GROUND], GEAR, 4) + ln([86, 90], [86, GROUND], GEAR, 4);
    },
    gear: function (j) { return dumb(j.WN, 90); },
    focus: function (j) { return focus(mid(j.N, mid(j.N, j.H))); },
    how: ['把椅背調到約 30 度斜角，坐上去背靠好，雙腳踩穩地面。', '雙手各拿一顆啞鈴，放在胸口兩側，手肘在身體斜下方。', '吐氣，把啞鈴往上推到手臂伸直，停在胸口正上方。', '吸氣，慢慢放回胸口兩側。'],
    tips: ['肩胛骨往後往下靠緊椅背，胸口微微挺起。', '手肘不要完全打開成一直線，和身體保持約 45 度。', '一開始可以請旁邊的人幫你把啞鈴遞上來。'],
    bad: ['屁股離開椅子、腰拱很高：屁股和背都要貼著椅子。', '手肘張太開（像丁字）：容易傷肩膀。', '放下太快、啞鈴互相碰撞。']
  };

  M.legcurl = {
    name: '臥姿腿後勾', area: '大腿後側',
    f: [
      { t: -90, hd: -10, aN: { k: [44, 100], b: -1 }, lN: [90, 90, 0], an: ['H', 108, 86] },
      { t: -90, hd: -10, aN: { k: [44, 100], b: -1 }, lN: [90, 192, 95], an: ['H', 108, 86] }
    ],
    lb: ['① 趴在機器上，滾筒靠在腳踝後面', '② 膝蓋彎曲，把滾筒勾向屁股'],
    scene: function () { return floor() + rc(36, 92, 108, 7, GEAR) + ln([60, 99], [60, GROUND], GEAR, 4) + ln([126, 99], [126, GROUND], GEAR, 4); },
    gear: function (j) {
      var r = add(j.AN, 6, j.saN + 90); r = add(r, -4, j.saN);
      return ln(j.KN, r, '#bfb2a9', 2) + ci(r, 5, DB);
    },
    focus: function (j) { return focus(mid(j.H, j.KN)); },
    how: ['趴在機器上，膝蓋剛好在椅墊邊緣外面，滾筒靠在腳踝後面。', '雙手抓住前面的握把，肚子和骨盆貼住椅墊。', '吐氣，膝蓋彎曲，把滾筒往屁股方向勾。', '勾到最高停一下，再慢慢放回去。'],
    tips: ['放下時要慢，大約數 2–3 秒。', '這是你原本就有在做的動作，重點是重量要慢慢往上加。'],
    bad: ['屁股翹起來、骨盆離開椅墊：重量太重了。', '用甩的、放下時砰一聲：太快。']
  };

  M.deadbug = {
    name: '死蟲式', area: '肚子（核心穩定）',
    f: [
      { t: -90, aN: [180, 180], lN: [180, 90, 150], an: ['H', 120, 124] },
      { t: -90, aN: [-96, -96], aF: [180, 180], lN: [180, 90, 150], lF: [94, 93, 150], an: ['H', 120, 124] },
      { t: -90, aN: [180, 180], aF: [-96, -96], lN: [94, 93, 150], lF: [180, 90, 150], an: ['H', 120, 124] }
    ],
    seq: [0, 1, 0, 2], hold: 500, move: 1400,
    lb: ['① 躺平，手舉向天花板，膝蓋彎 90 度抬起', '② 一手往頭後方、對側腳往前伸，慢慢放低', '③ 換邊：另一隻手和對側腳'],
    scene: function () { return floor(); },
    focus: function (j) { return focus(mid(j.H, j.N)); },
    how: ['躺在地上，雙手伸直舉向天花板。', '雙腿抬起，膝蓋彎成 90 度（小腿和地面平行），像一隻翻過來的蟲。', '先把下背壓緊地板。', '吐氣，右手往頭後方放低、同時左腳往前伸直放低，都不碰地。', '收回來，換左手和右腳。左右各一次算 1 下。'],
    tips: ['全程下背都要貼著地板，這是最重要的事。', '越慢越有效，一邊做一邊慢慢吐氣。', '手腳不用放很低，腰快要離地就停。'],
    bad: ['腰拱起來、離開地板：手腳不要放那麼低。', '動作太快：變成在甩手腳，肚子沒出力。', '憋氣。']
  };

  M.hipthrust = {
    name: '臀推', area: '屁股',
    f: [
      { t: -117, aN: { k: [112, 112], b: 1 }, lN: { k: [150, GROUND - 1], b: 1, f: 90 }, an: ['H', 106, 121] },
      { t: -90, aN: { k: [123, 92], b: 1 }, lN: { k: [150, GROUND - 1], b: 1, f: 90 }, an: ['H', 117, 101] }
    ],
    lb: ['① 上背靠在椅子邊，屁股往下坐', '② 腳跟出力把屁股頂高，身體成一直線，夾緊停 1 秒'],
    hold: 700,
    scene: function () { return floor() + rc(22, 107, 50, 25, GEAR, 3); },
    gear: function (j) { var b = [j.H[0] + 3, j.H[1] - 9]; return ci(b, 11, 'rgba(217,115,91,.35)') + ci(b, 3, DB); },
    focus: function (j) { return focus(j.H); },
    how: ['坐在地上，上背（肩胛骨下緣）靠在椅子邊緣。', '槓鈴放在大腿和肚子交界的地方（墊一塊護墊比較不痛），雙手扶著。', '雙腳踩地，膝蓋彎曲，腳跟大約在膝蓋下方。', '用腳跟出力把屁股往上頂，頂到肩膀、屁股、膝蓋成一直線。', '在最高點用力夾緊屁股停 1 秒，再慢慢放下。'],
    tips: ['下巴微收、眼睛看前方，不要仰頭看天花板。', '頂到最高時肋骨往下收，用屁股撐住，不是用腰撐。', '用臀推機的話動作一樣，只是不用自己扶槓鈴。'],
    bad: ['頂太高、腰往後拱：只要頂到身體成一直線就好。', '用腳尖出力：重心放在腳跟。', '膝蓋往內倒：膝蓋朝腳尖方向。']
  };

  M.legpress = {
    name: '腿推機', area: '大腿、屁股',
    f: [
      { t: -140, aN: { k: [78, 108], b: 1 }, lN: { k: [96, 84], b: 1, f: 215 }, an: ['H', 70, 108] },
      { t: -140, aN: { k: [78, 108], b: 1 }, lN: { k: [119, 74], b: 1, f: 215 }, an: ['H', 70, 108] }
    ],
    lb: ['① 背靠好，膝蓋彎曲靠近胸口', '② 用腳跟把踏板推出去，膝蓋留一點彎度'],
    scene: function () {
      var a = [72, 114], b = add(a, 50, -140);
      return floor() + ln(a, b, GEAR, 6) + ln([60, 114], [88, 114], GEAR, 6) + ln([74, 116], [74, GROUND], GEAR, 4) +
        ln([92, 112], [178, 52], '#e3d8d0', 3);
    },
    gear: function (j) { var c = add(j.AN, 2, 125); return ln(add(c, 16, 35), add(c, 16, 215), GEAR, 5); },
    focus: function (j) { return focus(mid(j.H, j.KN)); },
    how: ['坐進機器，整個背和屁股貼緊椅背。', '雙腳踩在踏板中間，打開與肩同寬。', '打開安全卡榫，吐氣，用腳跟把踏板推出去。', '推到腿快伸直時停，膝蓋留一點點彎度。', '吸氣，慢慢彎膝把踏板放回來，到膝蓋靠近胸口、但腰還貼著椅背為止。'],
    tips: ['下放時腰和屁股不能離開椅背，這是最重要的。', '腳跟出力，整個腳掌踩穩踏板。', '結束後記得把安全卡榫扣回去再起身。'],
    bad: ['放太低、屁股捲起來離開椅子：腰容易受傷。', '膝蓋完全打直鎖死。', '膝蓋往內夾。']
  };

  M.pulldown = {
    name: '滑輪下拉', area: '背部兩側（讓上半身變倒三角）',
    f: [
      { t: 182, aN: { k: [94, 13], b: -1 }, lN: [90, 0, 90], an: ['H', 95, 101] },
      { t: 190, aN: { k: [99, 61], b: -1 }, lN: [90, 0, 90], an: ['H', 95, 101] }
    ],
    lb: ['① 坐好，雙手握住上方的橫桿，手臂伸直', '② 手肘往下往後拉，把橫桿拉到鎖骨前面'],
    scene: function () { return floor() + rc(70, 103, 42, 6, GEAR) + ln([92, 109], [92, GROUND], GEAR, 4) + rc(120, 86, 18, 6, GEAR) + ln([176, 0], [176, GROUND], GEAR, 6) + ln([176, 4], [94, 4], GEAR, 4); },
    gear: function (j) { return ln([j.WN[0], 4], j.WN, '#bfb2a9', 1.5) + ln([j.WN[0] - 16, j.WN[1]], [j.WN[0] + 16, j.WN[1]], DB, 4); },
    focus: function (j) { return focus(add(j.N, 14, j.t + 180)); },
    how: ['坐上座椅，把大腿卡在護墊下面，固定身體。', '站起來抓住橫桿再坐下，雙手比肩膀寬一點，手臂伸直。', '吐氣，想像手肘往下、往後口袋塞，把橫桿拉到鎖骨前面。', '胸口微微挺起去迎接橫桿，背夾一下。', '吸氣，慢慢讓橫桿回到上方，手臂伸直。'],
    tips: ['身體可以稍微往後傾一點點，但不要整個躺下去。', '用背出力，手只是勾住橫桿。', '肩膀往下沉，不要聳肩。'],
    bad: ['身體往後倒很多，用體重去拉：重量太重了。', '把橫桿拉到脖子後面：容易傷肩膀，要拉在前面。', '放回去太快，被重量拉起來。']
  };

  M.shoulder = {
    name: '坐姿肩推', area: '肩膀',
    f: [
      { t: 180, aN: [14, 178], lN: [90, 0, 90], an: ['H', 90, 101] },
      { t: 180, aN: [178, 180], lN: [90, 0, 90], an: ['H', 90, 101] }
    ],
    lb: ['① 坐直靠好，手在肩膀旁邊', '② 往上推到手臂快伸直'],
    scene: function () { return floor() + rc(66, 103, 44, 6, GEAR) + rc(76, 46, 7, 58, GEAR, 3) + ln([88, 109], [88, GROUND], GEAR, 4); },
    gear: function (j) { return dumb(j.WN, 90); },
    focus: function (j) { return focus(j.N); },
    how: ['坐在有椅背的椅子上，背貼好椅背，雙腳踩穩。', '雙手握住把手或啞鈴，放在肩膀兩側、大約耳朵高度。', '吐氣，往上推到手臂快要伸直。', '吸氣，慢慢放回肩膀旁邊。'],
    tips: ['肚子微微出力，背貼住椅背，不要拱腰。', '推到最上面時手臂不用完全打直鎖死。', '用機器版本比較穩，先從機器開始。'],
    bad: ['腰往前拱、肋骨往前頂：重量太重了。', '聳肩縮脖子。', '放下時太快、手肘掉到肩膀以下太多。']
  };

  M.lunge = {
    name: '後退式弓箭步', area: '大腿、屁股',
    f: [
      { t: 180, aN: [0, 0], lN: { k: [112, GROUND - 1], b: 1, f: 90 }, lF: { k: [110, GROUND - 1], b: 1, f: 90 }, an: ['H', 110, 68] },
      { t: 180, aN: [0, 0], lN: { k: [128, GROUND - 1], b: 1, f: 90 }, lF: { k: [68, 121], b: 1, f: 40 }, an: ['H', 106, 97] }
    ],
    lb: ['① 雙手拿啞鈴，雙腳併攏站直', '② 一腳往後退一大步，蹲到後膝快碰地'],
    scene: function () { return floor(); },
    gear: function (j) { return dumb(j.WN, 90); },
    focus: function (j) { return focus(mid(j.H, j.KN)) + focus(j.H); },
    how: ['雙手各拿一顆啞鈴垂在身體兩側，雙腳與骨盆同寬站好。', '一腳往後退一大步，用腳尖著地。', '身體往下沉，兩個膝蓋都彎到大約 90 度，後腳膝蓋快碰到地但不碰。', '用前腳腳跟出力站起來，把後腳收回原位。', '做完一邊的次數再換腳。'],
    tips: ['身體保持直立，重心放在前腳。', '前腳膝蓋大約在腳踝正上方。', '站不穩可以先不拿啞鈴，或一手扶牆。往後退比往前跨對膝蓋友善。'],
    bad: ['前腳膝蓋往內倒。', '步伐太小，前腳膝蓋衝過腳尖太多。', '上半身往前倒。']
  };

  M.plank = {
    name: '棒式', area: '肚子（核心）',
    f: [
      { t: 112, aN: [0, 90], lN: [-60, -95, -10], an: ['EN', 132, GROUND - 3] },
      { t: 101, aN: [0, 90], lN: [-79, -79, 8], an: ['EN', 132, GROUND - 3] }
    ],
    lb: ['① 手肘放在肩膀正下方，膝蓋跪地準備', '② 膝蓋離地，身體從頭到腳成一直線，撐住'],
    hold: 2600, move: 900,
    scene: function () { return floor(); },
    focus: function (j) { return focus(mid(j.H, j.N)); },
    how: ['趴在地上，手肘放在肩膀正下方，前臂平放。', '腳尖踩地，把膝蓋和肚子抬離地面。', '頭、背、屁股、腳跟成一直線，像一塊木板。', '肚子收緊、屁股微微夾緊，正常呼吸，撐到規定秒數。'],
    tips: ['撐不住時，先改成膝蓋跪地的版本。', '眼睛看地板，脖子自然延伸。', '寧可秒數短一點，也要姿勢正確。'],
    bad: ['塌腰（肚子往下掉）：腰會痠，馬上休息。', '屁股翹太高：變得太輕鬆，練不到肚子。', '憋氣。']
  };

  M.sideplank = {
    name: '側棒式', area: '側腰',
    f: [
      { t: 117, aN: [0, 90], aF: [140, 175], lN: [-87, -88, -2], lF: [-87, -88, -2], an: ['EN', 140, GROUND - 3] },
      { t: 104, aN: [0, 90], aF: [180, 180], lN: [-76, -76, -2], lF: [-76, -76, -2], an: ['EN', 140, GROUND - 3] }
    ],
    lb: ['① 側躺，手肘撐在肩膀正下方', '② 屁股抬起來，身體成一直線，撐住'],
    hold: 2600, move: 900,
    scene: function () { return floor(); },
    focus: function (j) { return focus(mid(j.H, j.N)); },
    how: ['側躺，下面那隻手的手肘放在肩膀正下方。', '雙腳伸直疊在一起（太難就把膝蓋彎起來、用膝蓋撐）。', '把屁股抬離地面，讓頭、身體、腳成一直線。', '上面那隻手可以叉腰或舉向天花板，撐到規定秒數再換邊。'],
    tips: ['屁股往前推一點，不要往後翹。', '正常呼吸，側腰要有出力的感覺。'],
    bad: ['屁股往下掉：撐不住就改用膝蓋撐。', '肩膀往耳朵方向縮：手肘要在肩膀正下方。']
  };

  M.bridge = {
    name: '臀橋', area: '屁股',
    f: [
      { t: -90, aN: [88, 90], lN: { k: [142, GROUND - 1], b: 1, f: 90 }, an: ['H', 110, 124] },
      { t: -64, aN: [80, 92], lN: { k: [142, GROUND - 1], b: 1, f: 90 }, an: ['H', 107, 104] }
    ],
    lb: ['① 躺平，膝蓋彎曲，腳掌踩地', '② 屁股抬高、夾緊，停 1 秒再放下'],
    hold: 700,
    scene: function () { return floor(); },
    focus: function (j) { return focus(j.H); },
    how: ['躺在地上，膝蓋彎曲，腳掌平踩地面，雙手放在身體兩側。', '吐氣，腳跟出力，把屁股抬起來。', '抬到肩膀、屁股、膝蓋成一直線，用力夾緊屁股停 1 秒。', '慢慢放下，屁股輕碰地面就再抬起來。'],
    tips: ['這個動作在熱身和每天的伸展都會做，在床上或瑜珈墊上都可以。', '感覺應該在屁股，不是在腰。'],
    bad: ['抬太高、腰往上拱：抬到一直線就好。', '用腳尖出力：腳跟踩地。']
  };

  M.catcow = {
    name: '貓牛式', area: '背和脊椎（放鬆熱身）',
    f: [
      { t: 106, c: -5, hd: -55, aN: [0, 0], lN: [0, -90, -92], an: ['H', 76, 99] },
      { t: 106, c: 5, hd: 45, aN: [0, 0], lN: [0, -90, -92], an: ['H', 76, 99] }
    ],
    lb: ['① 貓：吐氣，背往上拱、低頭', '② 牛：吸氣，背往下凹、抬頭看前方'],
    move: 1500,
    scene: function () { return floor(); },
    focus: function (j) { return focus(mid(j.H, j.N)); },
    how: ['雙手撐地在肩膀正下方，膝蓋跪地在屁股正下方，像四隻腳的小動物。', '吐氣，把背往天花板拱起來，低頭看肚子（貓）。', '吸氣，讓背慢慢往下凹，屁股翹起、抬頭看前方（牛）。', '跟著呼吸慢慢來回，一來一回算 1 下。'],
    tips: ['動作要慢、要順，配合呼吸。', '手臂保持伸直，動的是背。'],
    bad: ['動作太快太大力。', '只動脖子，背沒有動。']
  };

  M.hipflexor = {
    name: '弓箭步髖屈肌伸展', area: '大腿前側上方（久坐會變緊的地方）',
    f: [
      { t: 180, aN: { k: [101, 92], b: 1 }, lN: { k: [128, GROUND - 1], b: 1, f: 90 }, lF: [-12, -90, -92], an: ['H', 92, 99] },
      { t: 182, aN: { k: [109, 94], b: 1 }, lN: { k: [128, GROUND - 1], b: 1, f: 90 }, lF: [-27, -90, -92], an: ['H', 101, 101] }
    ],
    lb: ['① 單膝跪地，前腳踩地', '② 夾緊屁股，骨盆慢慢往前推，大腿前側有拉緊感'],
    hold: 1800, move: 1400,
    scene: function () { return floor(); },
    focus: function (j) { return focus(mid(j.H, j.KF)); },
    how: ['單膝跪地（膝蓋下可以墊毛巾），前腳踩在前面，兩個膝蓋都彎 90 度。', '雙手扠腰，上半身直立。', '夾緊後腳那邊的屁股，骨盆慢慢往前推。', '後腳的大腿前側上方會覺得被拉開，停在這裡 30 秒。', '換另一腳再做 30 秒。'],
    tips: ['往前推一點點就有感覺，不用推很遠。', '肚子微微收緊，腰不要往後凹。', '如果在辦公室，可以改成站姿：一腳往後退一步，一樣夾屁股往前推。'],
    bad: ['腰往後凹、肚子往前挺：這樣拉不到該拉的地方。', '前腳膝蓋往內倒。']
  };

  M.sit = {
    name: '坐姿調整', area: '久坐的姿勢',
    f: [
      { t: 196, c: -4, hd: -45, aN: { k: [112, 92], b: 1 }, lN: [98, 25, 90], an: ['H', 90, 97] },
      { t: 180, c: 0, hd: 0, aN: { k: [106, 92], b: 1 }, lN: [90, 0, 90], an: ['H', 79, 100] }
    ],
    lb: ['✗ 屁股滑到椅子前面、駝背、頭往前伸', '✓ 屁股坐滿椅子、背坐直、雙腳平踩地面'],
    hold: 1600, move: 1300,
    scene: function () { return floor() + rc(64, 103, 46, 6, GEAR) + rc(62, 50, 6, 58, GEAR, 3) + ln([86, 109], [86, GROUND], GEAR, 4); },
    how: ['屁股往後坐，坐滿整張椅子，讓背靠到椅背。', '背自然坐直，肩膀放鬆往下。', '電腦螢幕調到眼睛平視的高度。', '雙腳平踩地面，膝蓋大約 90 度（腳踩不到地就墊個箱子）。'],
    tips: ['每坐 45–60 分鐘就站起來走 3 分鐘。', '常常提醒自己就好，不用一直僵硬地挺著。'],
    bad: ['屁股滑到椅子前緣、整個人陷下去。', '頭往前伸去看螢幕。', '翹腳。']
  };

  M.stair = {
    name: '踩階梯機', area: '屁股、大腿、心肺',
    f: [
      { t: 176, aN: { k: [114, 72], b: 1 }, lN: { k: [114, 112], b: 1, f: 90 }, lF: { k: [92, 126], b: 1, f: 90 }, an: ['H', 92, 66] },
      { t: 176, aN: { k: [114, 72], b: 1 }, lN: { k: [92, 126], b: 1, f: 90 }, lF: { k: [114, 112], b: 1, f: 90 }, an: ['H', 92, 66] }
    ],
    lb: ['① 一腳踩上一階，身體直立', '② 換腳往上踩，手只輕放在扶手上'],
    hold: 150, move: 700,
    scene: function () {
      return floor() + rc(76, 127, 104, 5, '#e7ddd6', 1) + rc(102, 113, 78, 14, '#ddd1c8', 1) + rc(130, 99, 50, 14, '#d4c6bc', 1) +
        ln([114, 72], [172, 58], GEAR, 4) + ln([172, 58], [180, 132], GEAR, 4);
    },
    focus: function (j) { return focus(j.H); },
    how: ['站上機器，手輕輕放在扶手上（或不扶）。', '身體站直，像平常爬樓梯一樣一步一步往上踩。', '前 3 分鐘慢速熱身，中間維持「還能講短句、但會喘」的速度。', '最後 2 分鐘放慢收操，總共 25 分鐘。'],
    tips: ['整個腳掌踩在階梯上，用腳跟出力。', '覺得變輕鬆了，就把速度調高一級，不用拉長時間。', '時間不夠的日子可以縮到 15 分鐘。'],
    bad: ['雙手撐著扶手、身體掛在上面：消耗會少很多，也容易駝背。', '彎腰駝背看腳下。', '只用腳尖踩。']
  };

  M.walk = {
    name: '跑步機快走（或飛輪）', area: '暖身、心肺',
    f: [
      { t: 178, aN: [-22, -8], aF: [22, 40], lN: { k: [116, GROUND - 1], b: 1, f: 100 }, lF: { k: [86, GROUND - 3], b: 1, f: 60 }, an: ['H', 100, 69] },
      { t: 178, aN: [22, 40], aF: [-22, -8], lN: { k: [86, GROUND - 3], b: 1, f: 60 }, lF: { k: [116, GROUND - 1], b: 1, f: 100 }, an: ['H', 100, 69] }
    ],
    lb: ['① 大步往前走，手自然擺動', '② 換腳，保持「有點喘但能講話」的速度'],
    hold: 80, move: 650,
    scene: function () { return rc(30, GROUND + 1, 150, 6, '#ddd1c8', 3) + ln([168, 60], [172, GROUND], GEAR, 4) + rc(150, 56, 24, 6, GEAR); },
    how: ['在跑步機上用比平常快的速度走 5 分鐘，或騎飛輪 5 分鐘。', '走到身體開始發熱、有一點點喘就可以。'],
    tips: ['這是熱身，讓身體暖起來，之後做重訓比較不容易受傷。', '跑步機可以調一點坡度，效果更好。'],
    bad: ['一開始就走太快、喘到不能講話。', '雙手抓著扶手走。']
  };

  // ── 健身房的機器（v2.5.0）──────────────────────────
  M.glutekick = {
    name: '臀部後踢機', area: '屁股',
    f: [
      { t: 128, aN: [30, 92], lN: [42, -8, 90], lF: [4, 0, 90], an: ['AF', 92, GROUND] },
      { t: 128, aN: [30, 92], lN: [-62, -78, -8], lF: [4, 0, 90], an: ['AF', 92, GROUND] }
    ],
    lb: ['① 胸口和前臂靠在墊子上，一腳踩在後面的踏板', '② 用屁股出力，把踏板往後上方推，腿快伸直'],
    hold: 500,
    scene: function () { return floor() + rc(118, 56, 34, 7, GEAR) + ln([140, 63], [140, GROUND], GEAR, 5) + rc(126, 76, 30, 6, GEAR); },
    gear: function (j) { var c = add(j.AN, 3, j.saN + 90); return ln(add(c, 9, j.saN + 90 + 90), add(c, 9, j.saN + 90 - 90), DB, 4); },
    focus: function (j) { return focus(j.H); },
    how: ['調好胸墊高度，站上機器，胸口和兩隻前臂靠在前面的墊子上，雙手握把手。', '一隻腳站穩，另一隻腳的腳掌踩在後面的踏板上。', '吐氣，用屁股出力把踏板往後、往上推，推到腿快伸直。', '在最後面夾緊屁股停 1 秒，再慢慢放回來。做完一邊再換腳。'],
    tips: ['動的只有那隻腳，上半身靠著墊子不動。', '感覺應該在屁股，不是在腰。', '重量先輕，動作做慢比推很重有效。'],
    bad: ['腰往下凹、用腰去甩：重量太重了。', '踢太快、放回來時砰一聲。', '站著的那隻腳膝蓋鎖死：微微彎著比較穩。']
  };

  M.abcrunch = {
    name: '腹部捲曲機', area: '肚子',
    f: [
      { t: 180, c: 0, aN: [100, 185], lN: [90, 0, 90], an: ['H', 88, 101] },
      { t: 135, c: 5, hd: 25, aN: [55, 140], lN: [90, 0, 90], an: ['H', 88, 101] }
    ],
    lb: ['① 坐好，雙手握住肩膀上方的把手', '② 吐氣，用肚子把上半身往前捲下去'],
    scene: function () { return floor() + rc(62, 103, 46, 6, GEAR) + rc(60, 46, 7, 60, GEAR, 3) + ln([84, 109], [84, GROUND], GEAR, 4) + rc(118, 116, 12, 12, GEAR, 3); },
    focus: function (j) { return focus(mid(j.H, j.N)); },
    how: ['調好座椅高度，坐下後背靠好，腳勾在下面的墊子後面。', '雙手握住肩膀兩側上方的把手，手肘放在手臂墊上。', '吐氣，用肚子出力，把上半身往前、往下捲，像要把肋骨靠近肚臍。', '捲到底停 1 秒，再吸氣慢慢回到原位。'],
    tips: ['想像肚子在「捲」，不是手在「拉」。', '回來時慢慢的，不要讓重量把你拉回去。', '脖子放鬆，眼睛看前下方。'],
    bad: ['用手臂把把手往下拉：重量減輕，改用肚子出力。', '動作太快、借彈力。', '憋氣。']
  };

  M.chestpress = {
    name: '坐姿胸推機', area: '胸口、手臂後側',
    f: [
      { t: 180, aN: [-40, 90], lN: [90, 0, 90], an: ['H', 84, 101] },
      { t: 180, aN: [86, 88], lN: [90, 0, 90], an: ['H', 84, 101] }
    ],
    lb: ['① 背靠好，雙手握把手在胸口兩側', '② 吐氣往前推，推到手臂快伸直'],
    scene: function () { return floor() + rc(60, 103, 46, 6, GEAR) + rc(58, 46, 7, 60, GEAR, 3) + ln([82, 109], [82, GROUND], GEAR, 4) + ln([176, 30], [176, GROUND], GEAR, 6); },
    gear: function (j) { return ln([j.WN[0], j.WN[1] - 6], [j.WN[0], j.WN[1] + 6], DB, 4) + ln(j.WN, [176, j.WN[1] - 8], '#bfb2a9', 1.5); },
    focus: function (j) { return focus(add(j.N, 12, j.t + 180)); },
    how: ['調整座椅，讓把手在胸口高度（斜推就調到胸口上方、肩推調到肩膀上方）。', '背和頭靠好椅背，雙腳踩穩地面，握住把手。', '吐氣，把把手往前推，推到手臂快伸直。', '吸氣，慢慢收回到胸口兩側。'],
    tips: ['肩膀往下、往後靠緊椅背，不要聳肩。', '推到最前面手肘留一點彎，不要鎖死。', '這台 Multi-Press 可以做胸推、斜推、肩推三種，調座椅和把手位置就好。'],
    bad: ['背離開椅背、身體往前衝。', '收回來太快、重量片砰一聲。', '手肘張太開（和肩膀一直線）：容易傷肩膀。']
  };

  M.dbrow = {
    name: '單手啞鈴划船', area: '上背、手臂',
    f: [
      { t: 98, aN: [0, 0], aF: [12, 2], lN: [6, -2, 90], lF: [-12, -90, -92], an: ['AN', 112, GROUND] },
      { t: 98, aN: [-58, 4], aF: [12, 2], lN: [6, -2, 90], lF: [-12, -90, -92], an: ['AN', 112, GROUND] }
    ],
    lb: ['① 一手一膝撐在椅子上，另一手拿啞鈴垂直往下', '② 手肘往後上方拉，把啞鈴拉到腰旁邊'],
    scene: function () { return floor() + rc(52, 98, 96, 7, GEAR) + ln([70, 105], [70, GROUND], GEAR, 4) + ln([130, 105], [130, GROUND], GEAR, 4); },
    gear: function (j) { return dumb(j.WN, 90); },
    focus: function (j) { return focus(mid(j.N, j.H)); },
    how: ['左手和左膝撐在平椅上，右腳站在地上，背打平。', '右手拿一顆啞鈴，手臂自然垂直往下。', '吐氣，手肘貼著身體往後上方拉，把啞鈴拉到腰旁邊。', '停 1 秒、夾一下背，再慢慢放下。做完一邊再換手。'],
    tips: ['想像「手肘往後拉」，手只是掛鉤。', '背保持平的，像一張桌子。', '健身房沒有划船機時，用這個代替。'],
    bad: ['身體跟著轉、用甩的。', '聳肩。', '駝背圓背。']
  };

  // 正面圖（坐在機器上，看得到兩腿打開或夾起來）
  function frontSeat(p, opt) {
    var cx = 100, hipY = 96, s = p.s || 0, tw = p.tw || 0;
    var out = floor() + rc(70, 96, 60, 8, GEAR) + ln([100, 104], [100, GROUND], GEAR, 4) + rc(80, 40, 40, 58, '#ece3dc', 6);
    var kx = 12 + 26 * s, ky = 110;
    var LK = [cx - kx, ky], RK = [cx + kx, ky], LF = [cx - 8 - 18 * s, 130], RF = [cx + 8 + 18 * s, 130];
    var HL = [cx - 9, hipY], HR = [cx + 9, hipY];
    if (opt.pad === 'out') out += rc(LK[0] - 13, ky - 9, 6, 18, GEAR, 2) + rc(RK[0] + 7, ky - 9, 6, 18, GEAR, 2);
    if (opt.pad === 'in') out += rc(LK[0] + 7, ky - 9, 6, 18, GEAR, 2) + rc(RK[0] - 13, ky - 9, 6, 18, GEAR, 2);
    if (opt.focus === 'out') out += focus([cx - 20 - 14 * s, hipY + 4]) + focus([cx + 20 + 14 * s, hipY + 4]);
    if (opt.focus === 'in') out += focus([cx - 6 - 12 * s, 104]) + focus([cx + 6 + 12 * s, 104]);
    if (opt.focus === 'waist') out += focus([cx - 14, 78]) + focus([cx + 14, 78]);
    out += pl([HL, LK, LF], INK) + pl([HR, RK, RF], INK);
    // 上半身：tw = 轉身（-1～1），肩膀那條線變短、往一邊偏，看起來像轉過去
    var sw = 18 * Math.cos(tw * 1.1), sx = cx + 8 * Math.sin(tw * 1.1);
    var SL = [sx - sw, 56], SR = [sx + sw, 56], N = [sx, 54];
    out += '<path d="M' + cx + ',' + hipY + ' L' + f1(sx) + ',58" stroke="' + INK + '" stroke-width="16" stroke-linecap="round"/>';
    out += ln(SL, SR, INK, 6) + ci([cx + 3 * Math.sin(tw), 40], 8, INK) + ln([cx, 46], N, INK, 5);
    if (opt.arms === 'pad') {
      var pa = [sx - sw - 4, 66], pb = [sx + sw + 4, 66];
      out += ln(pa, pb, GEAR, 7) + pl([SL, [SL[0] - 4, 66], [sx - 4, 68]], INK, 4) + pl([SR, [SR[0] + 4, 66], [sx + 4, 68]], INK, 4);
    } else {
      out += pl([SL, [SL[0] - 6, 76], [cx - 28, 92]], INK, 4) + pl([SR, [SR[0] + 6, 76], [cx + 28, 92]], INK, 4) +
        ci([cx - 28, 92], 3, DB) + ci([cx + 28, 92], 3, DB);
    }
    return out;
  }

  M.abductor = {
    name: '大腿外展機', area: '屁股側邊、大腿外側',
    view: 'front', scene: function () { return ''; }, draw: function (p) { return frontSeat(p, { pad: 'out', focus: 'out' }); },
    f: [{ s: 0 }, { s: 1 }],
    lb: ['① 坐好，墊子靠在膝蓋外側，雙腿併攏', '② 膝蓋往外推開，停 1 秒再慢慢合起來'],
    hold: 600,
    how: ['調好起始角度，坐下背靠好，雙腳踩在踏板上，墊子貼在膝蓋外側。', '手握兩邊的把手。', '吐氣，用屁股側邊出力，把膝蓋往外推開。', '推到最開停 1 秒，再慢慢合回來，不要讓重量片碰在一起。'],
    tips: ['身體坐穩靠著椅背，不要前後晃。', '上半身微微往前傾，屁股的感覺會更明顯。', '回來時要慢，大約數 2–3 秒。'],
    bad: ['用甩的、腳一下打開一下砰回來。', '屁股離開座椅。']
  };

  M.adductor = {
    name: '大腿內收機', area: '大腿內側',
    view: 'front', scene: function () { return ''; }, draw: function (p) { return frontSeat(p, { pad: 'in', focus: 'in' }); },
    f: [{ s: 1 }, { s: 0 }],
    lb: ['① 坐好，墊子靠在膝蓋內側，雙腿打開', '② 膝蓋往內夾，停 1 秒再慢慢打開'],
    hold: 600,
    how: ['調好起始角度（打開到舒服、不會拉痛的寬度），坐下背靠好，墊子貼在膝蓋內側。', '手握兩邊的把手。', '吐氣，用大腿內側出力，把膝蓋往中間夾。', '夾到底停 1 秒，再慢慢打開回去。'],
    tips: ['起始角度不要開太大，覺得大腿內側被拉痛就調小。', '回來時要慢，大約數 2–3 秒。'],
    bad: ['開太大、一放手被重量拉開。', '身體往前彎去借力。']
  };

  M.rotary = {
    name: '旋轉軀幹機', area: '側腰、肚子',
    view: 'front', scene: function () { return ''; }, draw: function (p) { return frontSeat(p, { arms: 'pad', focus: 'waist' }); },
    f: [{ tw: 0 }, { tw: 1 }],
    move: 1300, hold: 400,
    lb: ['① 坐好（或跪好），胸口靠在胸墊，手抱住把手', '② 用側腰慢慢把身體轉向一邊，再慢慢轉回來'],
    how: ['選好要轉的方向，坐上機器，腿夾住下面的墊子固定下半身。', '胸口靠在胸墊上，雙手握住把手。', '吐氣，用側腰出力，慢慢把上半身轉向一邊，轉到舒服的角度就好。', '再慢慢轉回中間。做完一邊的次數，換方向再做。'],
    tips: ['下半身固定，只有上半身轉。', '速度放慢，越慢越有效、也越安全。', '腰有舊傷的話，重量先放最輕，或跳過這台。'],
    bad: ['用甩的、轉很快。', '轉太大角度、轉到腰不舒服。']
  };

  // 名稱對照：計畫和 App 裡出現的動作名稱 → 圖解
  var RULES = [
    [/後踢|Glute/i, 'glutekick'], [/捲曲|捲腹|Crunch/i, 'abcrunch'], [/旋轉軀幹|轉體|Rotary/i, 'rotary'],
    [/外展|Abductor/i, 'abductor'], [/內收|Adductor/i, 'adductor'], [/胸推|推胸|Chest/i, 'chestpress'], [/啞鈴划船|單手划船/, 'dbrow'],
    [/側棒/, 'sideplank'], [/棒式/, 'plank'], [/死蟲/, 'deadbug'], [/貓牛/, 'catcow'],
    [/羅馬尼亞|硬舉/, 'rdl'], [/划船/, 'row'], [/臥推/, 'incline'], [/腿後勾/, 'legcurl'],
    [/臀推/, 'hipthrust'], [/腿推/, 'legpress'], [/下拉/, 'pulldown'], [/肩推/, 'shoulder'],
    [/髖屈|伸展/, 'hipflexor'], [/弓箭步/, 'lunge'], [/臀橋/, 'bridge'],
    [/高腳杯|啞鈴深蹲/, 'goblet'], [/深蹲/, 'bwsquat'], [/階梯/, 'stair'], [/快走|跑步機|飛輪/, 'walk'], [/坐姿調整|坐姿時|坐正/, 'sit']
  ];
  var BY_ID = { A1: 'goblet', A2: 'rdl', A3: 'row', A4: 'incline', A5: 'legcurl', A6: 'deadbug', B1: 'hipthrust', B2: 'legpress', B3: 'pulldown', B4: 'shoulder', B5: 'lunge', B6: 'plank', B7: 'sideplank' };
  function keyFor(name, id) {
    var s = String(name || '');
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(s)) return RULES[i][1];
    return BY_ID[id] || '';
  }

  // ── 畫面 ───────────────────────────────────────────
  function frameSvg(m, P) {
    if (m.draw) return m.draw(P);
    var j = solve(P);
    return (m.focus ? m.focus(j) : '') + body(j) + (m.gear ? m.gear(j) : '');
  }
  function svgWrap(inner, cls) {
    return '<svg class="' + (cls || 'mv-svg') + '" viewBox="0 0 200 150" role="img" aria-hidden="true">' + inner + '</svg>';
  }
  function seqOf(m) { return m.seq || m.f.map(function (_, i) { return i; }); }

  var cur = null, raf = 0, t0 = 0, last = 0, paused = false, pushed = false, backing = false, pendPush = false;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  function poseAt(m, ms) {
    var seq = seqOf(m), hold = m.hold || 550, mv = m.move || 1100, seg = hold + mv, n = seq.length;
    var tt = ms % (seg * n), k = Math.floor(tt / seg), lt = tt - k * seg;
    var a = seq[k], b = seq[(k + 1) % n];
    if (lt < hold) return { p: m.f[a], lb: a };
    var f = ease((lt - hold) / mv);
    return { p: lerpPose(m.f[a], m.f[b], f), lb: f < 0.5 ? a : b };
  }
  function tick(ts) {
    if (!cur) return;
    raf = requestAnimationFrame(tick);
    if (ts - last < 33) return; // 約每秒 30 張，省電
    last = ts;
    var r = poseAt(cur.m, ts - t0);
    cur.fig.innerHTML = frameSvg(cur.m, r.p);
    if (cur.lbIdx !== r.lb) { cur.lbIdx = r.lb; cur.cap.textContent = cur.m.lb[r.lb] || ''; }
  }
  function startAnim() {
    cancelAnimationFrame(raf);
    if (!cur || paused || reduce.matches || document.hidden) return;
    last = 0; t0 = performance.now() - (cur.elapsed || 0);
    raf = requestAnimationFrame(tick);
  }
  function stopAnim() { cancelAnimationFrame(raf); raf = 0; if (cur) cur.elapsed = performance.now() - t0; }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stopAnim(); else startAnim(); });

  function list(title, arr) {
    return '<h4>' + title + '</h4><ol>' + arr.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>';
  }
  function ulist(title, arr, cls) {
    return '<h4>' + title + '</h4><ul class="' + (cls || '') + '">' + arr.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>';
  }

  function staticFrames(m) {
    var seen = {}, out = '';
    seqOf(m).forEach(function (i) {
      if (seen[i]) return; seen[i] = 1;
      out += '<figure class="mv-st">' + svgWrap((m.scene ? m.scene() : floor()) + frameSvg(m, m.f[i]), 'mv-svg sm') + '<figcaption>' + (m.lb[i] || '') + '</figcaption></figure>';
    });
    return out;
  }

  function open(key, title) {
    var m = M[key]; if (!m) return;
    var had = !!document.getElementById('mvBack');
    close(true);
    var box = document.createElement('div');
    box.className = 'mv-back'; box.id = 'mvBack';
    var still = reduce.matches;
    var h = '<div class="mv-sheet" role="dialog" aria-modal="true" aria-label="' + m.name + ' 動作圖解">' +
      '<div class="mv-head"><div><b>' + (title || m.name) + '</b><div class="muted">練到：' + m.area + '</div></div>' +
      '<button class="mv-x" data-mv="close" aria-label="關閉">&#x2715;&#xFE0E;</button></div>';
    if (still) {
      h += '<div class="mv-stills">' + staticFrames(m) + '</div><p class="muted mv-note">手機開啟了「減少動態效果」，所以改用分解圖。</p>';
    } else {
      h += '<div class="mv-stage">' + svgWrap((m.scene ? m.scene() : floor()) + '<g id="mvFig"></g>') + '</div>' +
        '<div class="row between mv-ctl"><div class="mv-cap" id="mvCap"></div><button class="btn small line" data-mv="pause" id="mvPause">暫停</button></div>';
    }
    h += '<p class="mv-legend"><span class="mv-dot"></span>粉紅色圈圈＝主要出力的地方。深色是靠近你的手腳，淺色是另一邊。</p>';
    h += '<div class="mv-txt">' + list('怎麼做', m.how) + ulist('要注意', m.tips, 'ok') + ulist('常見錯誤', m.bad, 'bad') +
      '<p class="muted">有痛感（不是肌肉痠）就停下來，降低重量或改用機器版本。</p></div>' +
      '<button class="btn big ghost" data-mv="close">看懂了</button></div>';
    box.innerHTML = h;
    document.body.appendChild(box);
    document.documentElement.classList.add('mv-open');
    box.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-mv]') : null;
      if (e.target === box || (a && a.getAttribute('data-mv') === 'close')) { close(); return; }
      if (a && a.getAttribute('data-mv') === 'pause') {
        paused = !paused; a.textContent = paused ? '播放' : '暫停';
        if (paused) stopAnim(); else startAnim();
      }
    });
    paused = false;
    if (!still) {
      cur = { m: m, fig: document.getElementById('mvFig'), cap: document.getElementById('mvCap'), lbIdx: -1, elapsed: 0 };
      var r = poseAt(m, 0); cur.fig.innerHTML = frameSvg(m, r.p); cur.cap.textContent = m.lb[r.lb]; cur.lbIdx = r.lb;
      startAnim();
    }
    // 讓 iPhone／LINE 的「返回」先關掉視窗，而不是離開 App
    if (!had) { if (backing) pendPush = true; else pushMv(); }
  }
  function close(silent) {
    var b = document.getElementById('mvBack');
    stopAnim(); cur = null;
    if (b) b.parentNode.removeChild(b);
    document.documentElement.classList.remove('mv-open');
    pendPush = false;
    if (pushed && !silent) { pushed = false; backing = true; try { history.back(); } catch (e) { backing = false; } }
  }
  function pushMv() { try { history.pushState({ mv: 1 }, ''); pushed = true; } catch (e) { pushed = false; } }
  window.addEventListener('popstate', function () {
    if (backing) { backing = false; if (pendPush && document.getElementById('mvBack')) { pendPush = false; pushMv(); } return; }
    if (document.getElementById('mvBack')) { pushed = false; close(true); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.getElementById('mvBack')) close(); });

  // 給主程式用的按鈕
  function btn(name, id, label) {
    var k = keyFor(name, id);
    if (!k) return '';
    return '<button class="mv-btn" type="button" data-move="' + k + '" data-title="' + String(name || '').replace(/[&<>"']/g, '') + '">&#9654;&#xFE0E; ' + (label || '看動作') + '</button>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-move]') : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    open(b.getAttribute('data-move'), b.getAttribute('data-title'));
  });

  window.MOVES = { open: open, close: close, btn: btn, keyFor: keyFor, list: M, _solve: solve, _frame: frameSvg, _wrap: svgWrap, _floor: floor };
})();
