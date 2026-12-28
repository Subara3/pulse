<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('cubes');

$pageName = 'cubes';
$pageTitle = 'CUBES - PULSE';
$pageDesc = '段々に積まれた立方体の上を、何十個もの立方体が1個ずつ転がっていく。別の場所に着くとそこに積まれ、山と谷の形が少しずつ変わる。押すとまわりの柱が水色になって持ち上がり、立方体が転がって集まってきて、なぞると持ち上がった山が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/cubes.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-relief">RELIEF</label><input type="range" id="k-relief" min="0" max="100" value="55"></div>
  <div class="ctl-row"><label for="k-crowd">CROWD</label><input type="range" id="k-crowd" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 斜め上から見た格子。行 d = i + j（奥から手前）、横 u = i - j。
     セルの番号は d * NC + m で、u = 2m + (d の偶奇) */
  var S = 30, A = 26, B = 15;             /* 立方体の一辺と、画面での半幅・半高 */
  var NR = 0, NC = 0, N = 0, TOPR = 0;
  var h, tgt, lift, lv, heat, fresh, busy, X, Y, FR, FL, BL, BR, head;
  var movers = [], spare = 0;
  var T0 = Math.random() * 900, clock = 0, sinceTgt = 9;
  var speed = 1, relief = 1, crowd = 0.5;
  var down = false, pid = null, fx = 0, fy = 0, lx = 0, ly = 0, fc = -1, bump = 0;

  /* 面の濃さ。上の面がいちばん明るく、左の面、右の面の順に暗い。heat で水色に寄る */
  var LV = 48, HT = 6, TONE = [];
  function buildTones() {
    TONE = [];
    for (var q = 0; q <= HT; q++) {
      for (var i = 0; i < LV; i++) {
        var t = i / (LV - 1), c = t < 0.12 ? P.mix(P.deep, P.bg, t / 0.12) : P.ramp((t - 0.12) / 0.88);
        var k = t < 0.12 ? P.mix(P.deep, P.bg, t / 0.12) : P.rampAccent((t - 0.12) / 0.88 * 0.95);
        TONE.push(P.rgba(P.mix(c, k, q / HT), 1));
      }
    }
  }
  function tone(t, q) {
    var i = (t * (LV - 1) + 0.5) | 0, k = (q * HT + 0.5) | 0;
    return TONE[(k > HT ? HT : k < 0 ? 0 : k) * LV + (i < 0 ? 0 : i >= LV ? LV - 1 : i)];
  }

  function alloc() {
    S = Math.max(25, Math.min(90, Math.sqrt(W * H) / 31));
    A = S * 0.8660254; B = S * 0.5;
    TOPR = 9;
    NR = Math.ceil(H / B) + TOPR + 15;
    NC = Math.ceil(W / (2 * A)) + 3;
    N = NR * NC;
    h = new Int16Array(N); tgt = new Float32Array(N); lift = new Float32Array(N); lv = new Float32Array(N);
    heat = new Float32Array(N); fresh = new Float32Array(N); busy = new Uint8Array(N); X = new Float32Array(N); Y = new Float32Array(N);
    FR = new Int32Array(N); FL = new Int32Array(N); BL = new Int32Array(N); BR = new Int32Array(N);
    head = new Array(N);
    for (var d = 0; d < NR; d++) {
      var o = d & 1;
      for (var m = 0; m < NC; m++) {
        var k = d * NC + m, r = o ? m + 1 : m, l = o ? m : m - 1;
        X[k] = (2 * m + o - 1) * A; Y[k] = (d - TOPR) * B;
        FR[k] = d + 1 < NR && r < NC ? k - m + NC + r : -1;
        FL[k] = d + 1 < NR && l >= 0 ? k - m + NC + l : -1;
        BR[k] = d > 0 && r < NC ? k - m - NC + r : -1;
        BL[k] = d > 0 && l >= 0 ? k - m - NC + l : -1;
      }
    }
    movers = []; spare = 0; fc = -1; down = false; pid = null; bump = 0;
    retarget();
    for (var i = 0; i < N; i++) h[i] = Math.round(tgt[i]);
    smooth();
    /* 開いた時点で、もう何十個か転がっているようにする */
    for (var w = 0; w < 90; w++) step(1 / 30);
  }

  /* 地形の目標。ゆっくり動く大きなうねりを足し合わせる。積まれた立方体はこれを追いかけて移動する */
  function retarget() {
    var t = T0 + clock, g = 1 / (15 * Math.max(0.55, Math.min(1, Math.sqrt(Math.min(W / A, H / B) / 46)))), am = 2.7 * relief;
    for (var k = 0; k < N; k++) {
      var x = X[k] / A * g, y = Y[k] / B * g;
      tgt[k] = am * (Math.sin(x * 1.05 + y * 0.5 + t * 0.008)
             + Math.sin(y * 1.15 - x * 0.45 - t * 0.011 + 1.7)
             + 0.75 * Math.sin(x * 1.9 - y * 1.5 + 0.9 * Math.sin(y * 0.8 + t * 0.01) + 4)) * 0.8;
    }
    if (bump > 0.02 && fc >= 0) {
      var R = 5.2;
      for (var c = 0; c < N; c++) {
        var q = dist2(c, fc) / (R * R);
        if (q < 6) tgt[c] += bump * (6 * Math.exp(-q) - 1.4 * Math.exp(-q * 0.4));
      }
    }
  }
  /* 立方体の数は変わらないので、目標の平均をいつも実際の平均にそろえる */
  function level() {
    var a = 0, b = movers.length, k;
    for (k = 0; k < N; k++) { a += tgt[k]; b += h[k]; }
    a = (b - a) / N;
    for (k = 0; k < N; k++) tgt[k] += a;
  }
  /* 床の上での距離（立方体何個ぶんか）の 2 乗 */
  function dist2(a, b) {
    var u = (X[a] - X[b]) / A, v = (Y[a] - Y[b]) / B;
    return (u * u + v * v) * 0.5;
  }

  /* ---------------------------------------------------------- 転がる立方体
     1 歩は、となりの柱との境目の辺を軸にした回転。同じ高さなら 90 度、1 段の上り下りなら 180 度 */
  /* となりとの段差はいつも 1 段まで。だから柱が立ったり穴があいたりせず、どこへでも転がっていける */
  function canLose(k) {
    var z = h[k], a = FR[k], b = FL[k], c = BL[k], d = BR[k];
    return !((a >= 0 && h[a] > z) || (b >= 0 && h[b] > z) || (c >= 0 && h[c] > z) || (d >= 0 && h[d] > z));
  }
  function canGain(k) {
    var z = h[k], a = FR[k], b = FL[k], c = BL[k], d = BR[k];
    return !((a >= 0 && h[a] < z) || (b >= 0 && h[b] < z) || (c >= 0 && h[c] < z) || (d >= 0 && h[d] < z));
  }
  function smooth() {
    for (var p = 0, moved = true; p < 40 && moved; p++) {
      moved = false;
      for (var k = 0; k < N; k++) {
        var lo = 1e9, a = FR[k], b = FL[k], c = BL[k], d = BR[k];
        if (a >= 0) lo = Math.min(lo, h[a]); if (b >= 0) lo = Math.min(lo, h[b]);
        if (c >= 0) lo = Math.min(lo, h[c]); if (d >= 0) lo = Math.min(lo, h[d]);
        if (h[k] > lo + 1) { h[k] = lo + 1; moved = true; }
      }
    }
  }
  function release(k) {
    h[k]--; busy[k] = 1;
    movers.push({ c: k, n: -1, goal: -1, dir: 0, up: 0, th: 0, t: 0, dur: 1, steps: 0, min: 3 + Math.random() * 6, prev: -1, wait: 0, heat: heat[k] });
  }
  function pickGoal(m) {
    var best = -1, bs = 1e9;
    for (var q = 0; q < 26; q++) {
      var k = (Math.random() * N) | 0, need = tgt[k] - h[k];
      if (need < 0.2 || busy[k] || !canGain(k)) continue;
      var s = Math.sqrt(dist2(k, m.c)) - need * 3;
      if (down && fc >= 0) s += Math.min(12, Math.sqrt(dist2(k, fc))) * 0.8;
      if (s < bs) { bs = s; best = k; }
    }
    m.goal = best;
  }
  function planStep(m) {
    var c = m.c;
    if (canGain(c) && (m.steps > 60 || (m.steps >= m.min && h[c] < tgt[c] - 0.2))) { h[c]++; busy[c] = 0; fresh[c] = 1; heat[c] = Math.max(heat[c], m.heat); return false; }
    if (m.goal < 0 || h[m.goal] > tgt[m.goal] - 0.2 || !canGain(m.goal) || m.goal === c || Math.random() < 0.04) pickGoal(m);
    var bd = 1e9, bn = -1, bdir = 0;
    for (var q = 0; q < 4; q++) {
      var n = q === 0 ? FR[c] : q === 1 ? FL[c] : q === 2 ? BL[c] : BR[c];
      if (n < 0 || busy[n] || n === m.prev) continue;
      var dz = h[n] - h[c];
      if (dz > 1 || dz < -1) continue;
      var s = (m.goal >= 0 ? Math.sqrt(dist2(n, m.goal)) : 0) + Math.random() * 0.9 + Math.abs(dz) * 0.25;
      if (s < bd) { bd = s; bn = n; bdir = q; }
    }
    if (bn < 0) { m.prev = -1; m.wait = 0.15 + Math.random() * 0.2; m.steps += 3; return true; }
    m.n = bn; m.dir = bdir; m.up = h[bn] - h[c]; m.t = 0; m.steps++;
    m.dur = m.up === 0 ? 0.36 : 0.58;
    busy[bn] = 1;
    return true;
  }
  function moveAll(dt) {
    for (var i = movers.length - 1; i >= 0; i--) {
      var m = movers[i], fast = 1;
      if (m.wait > 0) { m.wait -= dt; continue; }
      if (fc >= 0 && bump > 0.3 && dist2(m.c, fc) < 80) fast = 1.7;
      if (m.n < 0) {
        if (!planStep(m)) { movers[i] = movers[movers.length - 1]; movers.pop(); }
        continue;
      }
      m.t += dt * fast / m.dur;
      m.heat = Math.max(m.heat - dt * 0.25, heat[m.n]);
      if (m.t >= 1) {
        busy[m.c] = 0; m.prev = m.c; m.c = m.n; m.n = -1;
                if (m.steps % 2) SFX.play('tick', 1700);
        if (!planStep(m)) { movers[i] = movers[movers.length - 1]; movers.pop(); }
      }
    }
    /* 目標より高い柱の、いちばん上の 1 個が動き出す */
    var cap = N * (0.015 + crowd * 0.07) * (1 + bump * 0.4);
    spare = Math.min(12, spare + dt * cap * 0.8);
    while (spare > 1) {
      spare--;
      if (movers.length >= cap) continue;
      /* 2 個に 1 個は、ちょうどいい高さの柱からも動き出す。動きが一か所に固まらない */
      var need = Math.random() < 0.5 ? -0.3 : 0.3;
      for (var q = 0; q < 30; q++) {
        var k = (Math.random() * N) | 0;
        if (busy[k] || h[k] < tgt[k] + need || !canLose(k)) continue;
        release(k); break;
      }
    }
  }

  /* ---------------------------------------------------------- 柱の上下: となりへ伝わるばね */
  var acc = 0;
  function spring(dt) {
    acc += dt;
    while (acc > 1 / 60) {
      acc -= 1 / 60;
      var R2 = 1 / 15, on = down && fc >= 0;
      for (var k = 0; k < N; k++) {
        var a = FR[k], b = FL[k], c = BL[k], d = BR[k], z = lift[k];
        var lap = (a < 0 ? 0 : lift[a] - z) + (b < 0 ? 0 : lift[b] - z) + (c < 0 ? 0 : lift[c] - z) + (d < 0 ? 0 : lift[d] - z);
        var goal = 0;
        if (on) {
          var q = dist2(k, fc) * R2;
          if (q < 5) {
            var g = Math.exp(-q);
            goal = 3.4 * g;
            if (g > heat[k]) heat[k] += (g - heat[k]) * 0.35;
          }
        }
        lv[k] += lap * 0.055 + (goal - z) * (goal > 0.1 ? 0.035 : 0.006);
        lv[k] *= goal > 0.1 ? 0.86 : 0.968;
        heat[k] *= 0.989; fresh[k] *= 0.985;
      }
      for (var j = 0; j < N; j++) lift[j] += lv[j] * 0.6;
    }
  }

  function step(dt) {
    clock += dt * speed; sinceTgt += dt;
    bump += ((down ? 1 : 0) - bump) * (1 - Math.exp(-dt * (down ? 5 : 0.35)));
    if (sinceTgt > 0.12) { sinceTgt = 0; retarget(); level(); }
    spring(dt);
    moveAll(dt * speed);
  }

  /* ---------------------------------------------------------- 描く */
  var LT = 0.33, LL = 0.19, LR = 0.07;    /* 上・左・右の面の明るさ */
  function quad(x0, y0, x1, y1, x2, y2, x3, y3) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x0, y0);
  }
  var EDGE = P.rgba(P.line, 0.62), SEAM = P.rgba(P.line, 0.16), SHADE = P.rgba(P.deep, 0.42), RIM = P.rgba(P.line, 0.9);

  function drawCell(k) {
    var x = X[k], z = h[k] + lift[k], y = Y[k] - z * S;
    if (y - B > H || y + B + 9 * S < 0) return;
    var a = FL[k], b = FR[k], q = heat[k], dk = Math.max(-0.17, Math.min(0.3, z * 0.04));
    if (z - h[k] < 0.03 && z > h[k] - 0.03) z = h[k];
    var za = a < 0 ? z : h[a] + lift[a], zb = b < 0 ? z : h[b] + lift[b];
    var n, i, len;
    if (za < z - 0.01) {
      len = (z - za) * S;
      ctx.fillStyle = tone(LL + dk * 0.7 + q * 0.12, q);
      quad(x - A, y, x, y + B, x, y + B + len, x - A, y + len); ctx.fill();
      ctx.strokeStyle = SEAM; ctx.beginPath(); ctx.moveTo(x, y + B); ctx.lineTo(x, y + B + len);
      for (i = 1; i < z - za - 0.05; i++) { ctx.moveTo(x - A, y + i * S); ctx.lineTo(x, y + B + i * S); }
      ctx.stroke();
    }
    if (zb < z - 0.01) {
      len = (z - zb) * S;
      ctx.fillStyle = tone(LR + dk * 0.5, q * 0.8);
      quad(x, y + B, x + A, y, x + A, y + len, x, y + B + len); ctx.fill();
      ctx.strokeStyle = SEAM; ctx.beginPath(); ctx.moveTo(x + A, y); ctx.lineTo(x + A, y + len);
      for (i = 1; i < z - zb - 0.05; i++) { ctx.moveTo(x, y + B + i * S); ctx.lineTo(x + A, y + i * S); }
      ctx.stroke();
    }
    ctx.fillStyle = tone(LT + dk * 1.25 + fresh[k] * 0.4 + q * 0.22, q);
    quad(x - A, y, x, y - B, x + A, y, x, y + B); ctx.fill();
    /* 左奥の柱のほうが高ければ、その影が上の面に落ちる */
    n = BL[k];
    if (n >= 0) {
      var up = h[n] + lift[n] - z;
      if (up > 0.15) {
        var w = Math.min(0.85, up * 0.42);
        ctx.fillStyle = SHADE;
        quad(x - A, y, x, y - B, x + A * w, y - B + B * w, x - A + A * w, y + B * w); ctx.fill();
      }
    }
    /* 段の縁だけ白い線をはっきり引く */
    if (za < z - 0.5 || zb < z - 0.5) {
      ctx.strokeStyle = q > 0.3 ? RIM : EDGE;
      ctx.beginPath();
      if (za < z - 0.5) { ctx.moveTo(x - A, y); ctx.lineTo(x, y + B); } else ctx.moveTo(x, y + B);
      if (zb < z - 0.5) ctx.lineTo(x + A, y);
      ctx.stroke();
    }
  }

  /* 回っている立方体。軸は動く向き（i か j）と高さの面の中。奥行きの向きには傾かない */
  var px = new Float32Array(8), py = new Float32Array(8);
  function drawMover(m) {
    var c = m.c, n = m.n, z = h[c] + lift[c], x0 = X[c], y0 = Y[c], i;
    var sgn = m.dir < 2 ? 1 : -1, alongI = m.dir === 0 || m.dir === 2;
    var th = 0, pz = 0, pa = 0.5;
    if (n >= 0) {
      var t = m.t; t = t * t * (3 - 2 * t);
      z += (lift[n] - lift[c]) * t;
      th = t * (m.up === 0 ? 1 : 2) * Math.PI / 2;
      pz = m.up > 0 ? 1 : 0;
    }
    var cs = Math.cos(th), sn = Math.sin(th);
    /* 角の並び: bit0 = 進む向き, bit1 = 横, bit2 = 高さ */
    for (i = 0; i < 8; i++) {
      var a = (i & 1 ? 0.5 : -0.5) - pa, b = (i & 2 ? 0.5 : -0.5), v = (i & 4 ? 1 : 0) - pz;
      var a2 = a * cs + v * sn + pa, v2 = -a * sn + v * cs + pz;
      a2 *= sgn;
      var I = alongI ? a2 : b, J = alongI ? b : a2;
      px[i] = x0 + (I - J) * A; py[i] = y0 + (I + J) * B - (z + v2) * S;
    }
    var q = Math.max(m.heat, heat[c]);
    ctx.strokeStyle = q > 0.3 ? RIM : P_MOV;
    /* 進む向きの 2 面 */
    face(alongI, cs * sgn, -sn, 1, 3, 7, 5, q);
    face(alongI, -cs * sgn, sn, 0, 2, 6, 4, q);
    /* 上下だった 2 面 */
    face(alongI, sn * sgn, cs, 4, 5, 7, 6, q);
    face(alongI, -sn * sgn, -cs, 0, 1, 3, 2, q);
    /* 横の面。手前側だけ見える */
    ctx.fillStyle = tone(alongI ? 0.5 : 0.26, q);
    quad(px[2], py[2], px[3], py[3], px[7], py[7], px[6], py[6]); ctx.fill(); ctx.stroke();
  }
  var P_MOV = P.rgba(P.line, 0.8);
  function face(alongI, na, nz, a, b, c, d, q) {
    if (na + nz <= 0.001) return;            /* 見る向きは (1,1,1)。裏を向いた面は描かない */
    var s = Math.max(0, na), t = Math.max(0, nz), w = s * s + t * t;
    var l = (s * s * (alongI ? 0.26 : 0.5) + t * t * 0.88) / w;
    ctx.fillStyle = tone(l, q);
    quad(px[a], py[a], px[b], py[b], px[c], py[c], px[d], py[d]); ctx.fill(); ctx.stroke();
  }
  function frontOf(m) {
    /* 重なりの順。軸の向こう側へ回りきるまでは手前の柱のあとに描く */
    if (m.n < 0) return m.c;
    var t = m.t * m.t * (3 - 2 * m.t), f = Math.max(m.c, m.n);
    if (m.up === 0) return f;
    if (m.up < 0) return t < 0.5 ? f : m.n;
    return t < 0.5 ? m.c : f;
  }

  function draw() {
    P.fill(ctx, W, H, 1);
    ctx.lineWidth = Math.max(1, S / 30); ctx.lineJoin = 'round';
    var i, m, k;
    for (i = 0; i < movers.length; i++) { m = movers[i]; k = frontOf(m); if (head[k]) head[k].push(m); else head[k] = [m]; }
    for (k = 0; k < N; k++) {
      drawCell(k);
      if (head[k]) { for (i = 0; i < head[k].length; i++) drawMover(head[k][i]); head[k] = null; }
    }
  }

  buildTones();
  ctx = P.fit(canvas, function (w, h0) { W = w; H = h0; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  function pick(x, y) {
    /* 見えている上の面のうち、指にいちばん近い柱。手で持ち上げたぶん（lift）は数えない */
    var best = -1, bd = 1e9;
    for (var k = 0; k < N; k++) {
      var dx = (X[k] - x) / A, dy = (Y[k] - h[k] * S - y) / B, d = dx * dx + dy * dy;
      if (d <= bd) { bd = d; best = k; }
    }
    return best;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId; down = true;
    fx = e.clientX; fy = e.clientY;
    fc = pick(fx, fy);
    for (var k = 0; k < N; k++) {
      var g = Math.exp(-dist2(k, fc) / 12);
      if (g > 0.02) { lv[k] += g * 0.45; heat[k] = Math.max(heat[k], g); }
    }
    sinceTgt = 9;
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (Math.hypot(e.clientX - fx, e.clientY - fy) < 4) return;
    fx = e.clientX; fy = e.clientY;
    fc = pick(fx, fy);
    SFX.play('move', 140);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false;
    SFX.play('ripple');
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kS = document.getElementById('k-speed'), kR = document.getElementById('k-relief'), kC = document.getElementById('k-crowd');
  function read() { speed = 0.35 + kS.value / 100 * 1.6; relief = 0.35 + kR.value / 100 * 1.2; crowd = kC.value / 100; }
  [kS, kR, kC].forEach(function (el) { el.addEventListener('input', read); });
  read();   /* 共有リンクから開いたとき、復元された値を拾う */

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    step(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
