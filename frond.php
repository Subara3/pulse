<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('frond');

$pageName = 'frond';
$pageTitle = 'FROND - PULSE';
$pageDesc = '渦巻きに巻いたシダの芽が何本も伸びる。葉の1枚1枚もまた小さく巻いたまま、根元から先へ少しずつほどけて開き、開ききると薄れて同じ場所からまた巻いた芽が出る。押すとまわりの葉が水色になって巻き戻り、なぞると指の跡に沿って葉が巻いて、しばらくするとまたほどける。';
$pageCanonical = 'https://pulse.subara3.com/frond.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-pace">PACE</label><input type="range" id="k-pace" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="40"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, M = 1, ctx;

  /* 段ごとの形: 節の数・節の縮み・巻いたときの曲がり・開いたときの反り */
  var SEG = [30, 14, 6];
  var Q = [0.92, 0.88, 0.85];
  var TIGHT = [0.5, 0.75, 1.0];
  var BEND = [0.012, 0.03, 0.05];
  var RK = [0.8, 1, 1];          /* 触られたときに巻き戻る強さ（茎は控えめ） */
  var CH = [0.42, 0.38];          /* 子の葉の長さ（親に対する比） */
  var SPREAD = [1.05, 0.95];
  var OPENW = 0.35;               /* ほどける境目の幅 */

  var fronds = [];
  var dist = [];                  /* 触った跡: {x, y, r, s, peak, age, hold, held} */
  var pace = 0.45, wind = 0.4, time = 0;
  var activeId = null, held = null, lastX = 0, lastY = 0;

  /* 線をまとめて引くための箱: 段 3 つ × 水色の強さ 4 段 */
  var buckets = [];
  for (var b = 0; b < 12; b++) buckets.push([]);

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }

  var T_HOLD = 9, T_FADE = 5;
  function growTime() { return 34 - pace * 22; }

  function makeFrond(slot, init) {
    var f = { slot: slot };
    if (slot.edge === 'B') {
      f.x = (slot.k + 0.5 + rnd(-0.3, 0.3)) / slot.n * W;
      f.y = H + 8;
      f.ang = -Math.PI / 2 + (W / 2 - f.x) / W * 0.6 + rnd(-0.18, 0.18);
      f.len = Math.min(H * rnd(0.62, 0.98), W * rnd(1.4, 2.0));
    } else {
      var left = slot.edge === 'L';
      f.x = left ? -8 : W + 8;
      f.y = H * rnd(0.25, 0.8);
      var a = rnd(-0.75, -0.25);
      f.ang = left ? a : Math.PI - a;
      f.len = Math.min(H * 0.8, W * rnd(0.35, 0.55));
    }
    f.side = Math.random() < 0.5 ? -1 : 1;
    f.ph = rnd(0, 100);
    f.speed = rnd(0.85, 1.15);
    f.stage = 0; f.u = 0; f.t = 0; f.alpha = 1;
    if (init) {
      var r = Math.random();
      if (r < 0.7) { f.stage = 0; f.u = rnd(0.05, 0.95); }
      else if (r < 0.92) { f.stage = 1; f.u = 1; f.t = rnd(0, T_HOLD); }
      else { f.stage = 0; f.u = rnd(0, 0.2); }
    } else {
      f.alpha = 0;
    }
    return f;
  }

  function build() {
    M = Math.min(W, H);
    fronds = [];
    var n = Math.max(5, Math.min(10, Math.round(W / 150)));
    for (var k = 0; k < n; k++) fronds.push(makeFrond({ edge: 'B', k: k, n: n }, true));
    fronds.push(makeFrond({ edge: 'L' }, true));
    fronds.push(makeFrond({ edge: 'R' }, true));
    dist = [];
  }

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; build(); });

  /* 触った跡が作る「巻き戻りの強さ」 */
  function field(x, y) {
    var s = 0;
    for (var i = 0; i < dist.length; i++) {
      var d = dist[i], dx = x - d.x, dy = y - d.y, dd = dx * dx + dy * dy, r2 = d.r * d.r;
      if (dd < r2) { var k = 1 - dd / r2; s += d.s * k * k; }
    }
    return s > 1 ? 1 : s;
  }

  /* 1 本の茎を、根元から先へ節ごとに曲げながらたどる。節から子の葉を出す */
  var sway = 0;
  function branch(lv, x, y, ang, len, u, side, rec0) {
    var N = SEG[lv], q = Q[lv], tight = TIGHT[lv];
    var seg = len * (1 - q) / (1 - Math.pow(q, N));
    var pts = [x, y], recMax = rec0;
    for (var i = 0; i < N; i++) {
      var f = i / N;
      var o = smooth((u * (1 + OPENW) - f) / OPENW);
      var rec = lv === 0 ? field(x, y) : rec0;
      if (rec > recMax) recMax = rec;
      var c = Math.max(1 - o, rec * RK[lv]);
      ang += side * (BEND[lv] * (1 - c) + c * tight) + sway * o * f * (lv === 0 ? 1 : 0.6);
      if (lv < 2 && i >= (lv === 0 ? 2 : 1) && i < N - 1 && (lv === 0 || i % 2 === 1)) {
        var prof = lv === 0 ? Math.min(1, f * 6) * Math.pow(1 - f, 0.8) : Math.min(1, f * 4) * (1 - f);
        var oo = o * (1 - rec * 0.5);
        var cl = len * CH[lv] * prof * (0.3 + 0.7 * oo);
        if (cl > (lv === 0 ? 3 : 6)) {
          var cu = clamp01((o - 0.15) / 0.85);
          var a = SPREAD[lv] * (0.45 + 0.55 * oo);
          var rl = rec, rr = rec;
          if (dist.length) {
            /* 葉の中ほども見る。根元が遠くても、葉の体が指にかかっていれば巻く */
            rl = Math.max(rec, field(x + Math.cos(ang - a) * cl * 0.45, y + Math.sin(ang - a) * cl * 0.45));
            rr = Math.max(rec, field(x + Math.cos(ang + a) * cl * 0.45, y + Math.sin(ang + a) * cl * 0.45));
          }
          branch(lv + 1, x, y, ang - a, cl, cu, 1, rl);
          branch(lv + 1, x, y, ang + a, cl, cu, -1, rr);
        }
      }
      x += Math.cos(ang) * seg;
      y += Math.sin(ang) * seg;
      pts.push(x, y);
      seg *= q;
    }
    var bk = buckets[lv * 4 + Math.min(3, Math.floor(recMax * 4))];
    bk.push(pts);
  }

  var LW = [1.7, 1.05, 0.7];
  function drawFrond(f, dep) {
    for (var b = 0; b < 12; b++) buckets[b].length = 0;
    var u = f.u, sc = 0.3 + 0.7 * (1 - Math.pow(1 - u, 2));
    sway = wind * 0.012 * (Math.sin(time * 0.35 + f.ph) * 0.65 + Math.sin(time * 0.9 + f.ph * 2) * 0.35);
    branch(0, f.x, f.y, f.ang, f.len * sc, u, f.side, 0);
    var base = P.mix(P.steel, P.line, 0.35 + 0.65 * dep);
    for (var lv = 0; lv < 3; lv++) {
      for (var t = 0; t < 4; t++) {
        var list = buckets[lv * 4 + t];
        if (!list.length) continue;
        var col = t === 0 ? base : P.mix(base, P.accent, 0.35 + t * 0.2);
        var al = (lv === 2 ? 0.55 : lv === 1 ? 0.75 : 0.9) * f.alpha * (0.55 + 0.45 * dep);
        ctx.strokeStyle = P.rgba(col, al);
        ctx.lineWidth = LW[lv] * (0.6 + 0.6 * dep);
        ctx.beginPath();
        for (var k = 0; k < list.length; k++) {
          var p = list[k];
          ctx.moveTo(p[0], p[1]);
          for (var j = 2; j < p.length; j += 2) ctx.lineTo(p[j], p[j + 1]);
        }
        ctx.stroke();
      }
    }
  }

  /* ---------------------------------------------------------- 操作 */
  function addDist(x, y, r, peak, isHeld) {
    var d = { x: x, y: y, r: r, s: 0, peak: peak, age: 0, hold: 0.4, held: isHeld };
    dist.push(d);
    if (dist.length > 60) dist.splice(0, dist.length - 60);
    return d;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId;
    lastX = e.clientX; lastY = e.clientY;
    held = addDist(lastX, lastY, M * 0.22, 1, true);
    held.s = 0.35;
    SFX.play('tick');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId) return;
    var x = e.clientX, y = e.clientY, dd = Math.hypot(x - lastX, y - lastY);
    if (held) { held.x = x; held.y = y; }
    if (dd < 16) return;
    var n = Math.ceil(dd / 22);
    for (var i = 1; i <= n; i++) {
      var d = addDist(lastX + (x - lastX) * i / n, lastY + (y - lastY) * i / n, M * 0.13, 0.85, false);
      d.s = 0.3;
    }
    lastX = x; lastY = y;
    SFX.play('move', 150);
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null;
    if (held) { held.held = false; held = null; }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readPace() { pace = document.getElementById('k-pace').value / 100; }
  function readWind() { wind = document.getElementById('k-wind').value / 100; }
  document.getElementById('k-pace').addEventListener('input', readPace);
  document.getElementById('k-wind').addEventListener('input', readWind);
  readPace(); readWind();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    time += dt;

    for (var i = dist.length - 1; i >= 0; i--) {
      var d = dist[i];
      d.age += dt;
      if (d.held || d.age < d.hold) d.s += (d.peak - d.s) * Math.min(1, dt * 12);
      else d.s -= dt / 3.5 * d.peak;
      if (d.s <= 0 && !d.held) dist.splice(i, 1);
    }

    var gt = growTime();
    for (var k = 0; k < fronds.length; k++) {
      var f = fronds[k];
      if (f.stage === 0) {
        f.u += dt / gt * f.speed;
        if (f.alpha < 1) f.alpha = Math.min(1, f.alpha + dt / 2);
        if (f.u >= 1) { f.u = 1; f.stage = 1; f.t = 0; SFX.play('grow', 2500); }
      } else if (f.stage === 1) {
        f.t += dt;
        if (f.t > T_HOLD) { f.stage = 2; f.t = 0; }
      } else {
        f.t += dt;
        f.alpha = 1 - f.t / T_FADE;
        if (f.alpha <= 0) fronds[k] = makeFrond(f.slot, false);
      }
    }

    P.fill(ctx, W, H);
    P.grid(ctx, W, H, { alpha: 0.6 });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var order = fronds.slice().sort(function (a, b) { return a.len - b.len; });
    var lo = order[0].len, hi = order[order.length - 1].len;
    for (var m = 0; m < order.length; m++) {
      drawFrond(order[m], hi > lo ? (order[m].len - lo) / (hi - lo) : 1);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
