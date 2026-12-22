<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('quasicrystal');

$pageName = 'quasicrystal';
$pageTitle = 'QUASICRYSTAL - PULSE';
$pageDesc = '向きの違う7組の縞を重ねると、明るい点が七回対称の形に並ぶ。模様は中心から外へゆっくり動き続けるが、同じ並びはくり返さない。触るとそのまわりの点が大きく明るくなり、模様の並びがずれる。なぞった跡も同じように光る。';
$pageCanonical = 'https://pulse.subara3.com/quasicrystal.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-fold">FOLD</label><input type="range" id="k-fold" min="5" max="11" step="1" value="7"></div>
  <div class="ctl-row"><label for="k-pace">PACE</label><input type="range" id="k-pace" min="0" max="100" value="35"></div>
  <div class="ctl-btns"><button type="button" class="active" data-look="lines">LINES</button><button type="button" data-look="light">LIGHT</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 平面波 N 本の和。位相はどの波も同じだけ進むので、Σcos(k·x) と Σsin(k·x) を格子ごとに
     先に足しておけば、毎フレームは 2 つの和を混ぜるだけで済む */
  var S = 2.5, NX, NY, N = 7, SC, SS, VIG, F, img, buf, bctx;
  var look = 'lines', pace = 0.35, phase = 0;
  var ripples = [];

  function alloc() {
    S = Math.max(2.5, Math.sqrt(W * H / 500000));   /* とても大きな画面では格子の数に上限を置く */
    NX = Math.ceil(W / S) + 2; NY = Math.ceil(H / S) + 2;
    F = new Float32Array(NX * NY);
    img = new ImageData(NX, NY);
    buf = document.createElement('canvas');
    buf.width = NX; buf.height = NY;
    bctx = buf.getContext('2d');
    waves();
  }
  function waves() {
    SC = new Float32Array(NX * NY); SS = new Float32Array(NX * NY);
    VIG = new Float32Array(NX * NY);
    var k = 2 * Math.PI / (44 / S);
    var cx = NX / 2, cy = NY / 2, R2 = cx * cx + cy * cy;
    var kx = [], ky = [];
    for (var n = 0; n < N; n++) { var a = Math.PI * n / N; kx.push(Math.cos(a) * k); ky.push(Math.sin(a) * k); }
    for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
      var p = j * NX + i, dx = i - cx, dy = j - cy, c = 0, s = 0;
      for (n = 0; n < N; n++) {
        var th = kx[n] * dx + ky[n] * dy;
        c += Math.cos(th); s += Math.sin(th);
      }
      SC[p] = c; SS[p] = s;
      VIG[p] = 1 - 0.6 * (dx * dx + dy * dy) / R2;
    }
  }
  /* 輪の中心からの距離 → ずらした位相の cos / sin と色づき。0.125 格子ごと */
  var RC = new Float32Array(289), RSN = new Float32Array(289), RT = new Float32Array(289);

  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function field() { return fieldIn(SC, SS, F, TINT, NX, NY, RC, RSN, RT); }
  function fieldIn(SC, SS, F, TINT, NX, NY, RC, RSN, RT) {
    var len = NX * NY, cp = Math.cos(phase), sp = Math.sin(phase);
    for (var k = 0; k < len; k++) F[k] = SC[k] * cp - SS[k] * sp;
    if (!ripples.length) return;
    /* 輪の通るところだけ、位相を少しずらして計算し直す */
    for (var r = 0; r < ripples.length; r++) {
      var rp = ripples[r], gx = rp.x / S, gy = rp.y / S, R = rp.r / S, wdt = 12;
      var x0 = Math.max(0, Math.floor(gx - R - wdt * 3)), x1 = Math.min(NX - 1, Math.ceil(gx + R + wdt * 3));
      var y0 = Math.max(0, Math.floor(gy - R - wdt * 3)), y1 = Math.min(NY - 1, Math.ceil(gy + R + wdt * 3));
      for (var q = 0; q < 289; q++) {
        var d = q / 8, del = rp.a * Math.exp(-d * d / (wdt * wdt));
        RC[q] = Math.cos(phase + del); RSN[q] = Math.sin(phase + del);
        RT[q] = Math.abs(del) < 0.02 ? -1 : Math.min(1, Math.abs(del) * 0.75);
      }
      var R2 = R * R, far = (R + wdt * 3) * (R + wdt * 3);
      for (var j = y0; j < y1; j++) for (var i = x0; i < x1; i++) {
        /* 輪の内側はまるごと位相をずらし、外側へなだらかに戻す */
        var ex = i - gx, ey = j - gy, d2 = ex * ex + ey * ey;
        if (d2 > far) continue;
        q = d2 <= R2 ? 0 : ((Math.sqrt(d2) - R) * 8 + 0.5) | 0;
        if (RT[q] < 0) continue;
        var kk = j * NX + i;
        F[kk] = SC[kk] * RC[q] - SS[kk] * RSN[q];
        if (TINT[kk] < RT[q]) TINT[kk] = RT[q];
      }
    }
  }
  var TINT = null;

  var BG = P.bg, DEEP = P.deep, LN = P.line, ST = P.steel, AC = P.accent;
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function shade() { return shadeIn(F, TINT, VIG, NX, NY, img, look, N, BG, DEEP, LN, ST, AC); }
  function shadeIn(F, TINT, VIG, NX, NY, img, look, N, BG, DEEP, LN, ST, AC) {
    var d = img.data;
    var inv = 1 / N;
    for (var j = 0; j < NY; j++) {
      for (var i = 0; i < NX; i++) {
        var k = j * NX + i, o = k * 4, f = F[k];
        var gx = (i > 0 && i < NX - 1) ? (F[k + 1] - F[k - 1]) * 0.5 : 0;
        var gy = (j > 0 && j < NY - 1) ? (F[k + NX] - F[k - NX]) * 0.5 : 0;
        var g = Math.sqrt(gx * gx + gy * gy) + 0.05;
        var u = f * inv;
        var vig = VIG[k];
        var r, gg, b, t;
        if (look === 'lines') {
          /* 高い山だけが光の点になる。点は七回対称の花の形に並んで、ゆっくり流れる */
          /* 触ったところは、点が大きく明るくふくらむ */
          var tn = TINT[k];
          t = (u - 0.16 + tn * 0.36) * (1.45 + tn * 1.2);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          t = t * t * Math.max(vig, tn);
          var lo = t < 0.5 ? t * 2 : 1, up = t < 0.5 ? 0 : (t - 0.5) * 2;
          r = BG[0] + (ST[0] - BG[0]) * lo + (LN[0] - ST[0]) * up;
          gg = BG[1] + (ST[1] - BG[1]) * lo + (LN[1] - ST[1]) * up;
          b = BG[2] + (ST[2] - BG[2]) * lo + (LN[2] - ST[2]) * up;
          /* 高さ 0 の細い鋼の線で、花のつながりを下書きのように見せる */
          var a0 = 1 - Math.abs(f) / g / 0.6;
          if (a0 > 0) { a0 *= 0.42 * vig; r += (ST[0] - r) * a0; gg += (ST[1] - gg) * a0; b += (ST[2] - b) * a0; }
          if (u < -0.25) { var dk = Math.min(1, (-u - 0.25) * 1.6) * 0.6; r += (DEEP[0] - r) * dk; gg += (DEEP[1] - gg) * dk; b += (DEEP[2] - b) * dk; }
          if (tn > 0) { var ta = tn * (0.1 + t * 0.55); r += (AC[0] - r) * ta; gg += (AC[1] - gg) * ta; b += (AC[2] - b) * ta; }
        } else {
          t = Math.max(0, (u + 0.15) / 1.15);
          t = t * t * vig;
          r = BG[0] + (ST[0] - BG[0]) * Math.min(1, t * 2) + (LN[0] - ST[0]) * Math.max(0, t * 2 - 1) * 0.8;
          gg = BG[1] + (ST[1] - BG[1]) * Math.min(1, t * 2) + (LN[1] - ST[1]) * Math.max(0, t * 2 - 1) * 0.8;
          b = BG[2] + (ST[2] - BG[2]) * Math.min(1, t * 2) + (LN[2] - ST[2]) * Math.max(0, t * 2 - 1) * 0.8;
          var tn2 = TINT[k];
          if (tn2 > 0) { r += (AC[0] - r) * tn2 * 0.5; gg += (AC[1] - gg) * tn2 * 0.5; b += (AC[2] - b) * tn2 * 0.5; }
        }
        d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
  }
  /* 色づきを引く。触ってしばらくのあいだだけ動かす */
  var tinted = 0;
  function cool(T, d) { for (var k = 0, n = T.length; k < n; k++) if (T[k] > 0) T[k] = Math.max(0, T[k] - d); }
  function blit() {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(buf, 0, 0, NX * S, NY * S);
  }

  /* ---------------------------------------------------------- 操作 */
  function ripple(x, y, a) {
    ripples.push({ x: x, y: y, r: a > 2 ? 70 : 34, v: a > 2 ? 70 : 20, a: a, life: 1 });
    if (ripples.length > 18) ripples.shift();
  }
  var down = false, last = null;
  canvas.addEventListener('pointerdown', function (e) {
    down = true; last = { x: e.clientX, y: e.clientY };
    ripple(last.x, last.y, 3.0);
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!down) return;
    var p = { x: e.clientX, y: e.clientY };
    if (Math.hypot(p.x - last.x, p.y - last.y) < 34) return;
    last = p;
    ripple(p.x, p.y, 1.9);
    SFX.play('move', 220);
  });
  function up() { down = false; }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kf = document.getElementById('k-fold'), kp = document.getElementById('k-pace');
  kf.addEventListener('input', function () {
    var n = +this.value;
    if (n !== N) { N = n; waves(); SFX.play('tick', 120); }
  });
  kp.addEventListener('input', function () { pace = this.value / 100; });
  document.querySelectorAll('[data-look]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-look]').forEach(function (o) { o.classList.toggle('active', o === b); });
      look = b.dataset.look;
      SFX.play('toggle');
    });
  });
  N = +kf.value; pace = kp.value / 100;

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); TINT = new Float32Array(NX * NY); });

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now(), chime = 0, odd = false;
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    phase -= dt * (0.06 + pace * 0.5);
    for (var n = ripples.length - 1; n >= 0; n--) {
      var rp = ripples[n];
      rp.r += dt * rp.v;
      rp.a *= Math.pow(rp.v > 40 ? 0.3 : 0.55, dt);
      if (rp.a < 0.05) ripples.splice(n, 1);
    }
    /* 色づきは少しずつ引いていく */
    if (ripples.length) tinted = 1.6;
    if (tinted > 0) { tinted -= dt; cool(TINT, dt * 0.7); }
    /* 模様の動きはゆっくりなので、場の計算は 1 フレームおきで足りる */
    odd = !odd;
    if (odd) { field(); shade(); }
    blit();
    chime += dt;
    if (chime > 7.2) { chime = 0; SFX.play('ripple', 4000); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
