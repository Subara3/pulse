<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('startrail');

$pageName = 'startrail';
$pageTitle = 'STAR TRAIL - PULSE';
$pageDesc = '夜空の星が空の一点を中心にゆっくり回り、通った跡が何重もの円の弧になって山の上に重なっていく。押すとまわりの星が水色に光ってそこから流れ星が飛び、なぞると空全体が指の動いた向きに引きずられて、すべての光の跡が同じ形に曲がる。';
$pageCanonical = 'https://pulse.subara3.com/startrail.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-trail">TRAIL</label><input type="range" id="k-trail" min="0" max="100" value="55"></div>
  <div class="ctl-row"><label for="k-stars">STARS</label><input type="range" id="k-stars" min="0" max="100" value="60"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 星は「天の極からの距離 r と角度 phi」だけを持つ。
     空全体の回転 th と、指で引きずったずれ (px, py) の履歴を K 個とっておき、
     星の跡は「その履歴を自分の r, phi で写した折れ線」として毎フレーム描き直す。
     なので指で空を揺らすと、すべての星の跡が同じ形に曲がる。 */
  var K = 40;
  var hTh = new Float64Array(K), hPx = new Float64Array(K), hPy = new Float64Array(K);
  var cT = new Float64Array(K + 2), sT = new Float64Array(K + 2), qx = new Float64Array(K + 2), qy = new Float64Array(K + 2);
  var N = 0, sr, sphi, scos, ssin, smag, sglow, stw;
  var CX = 0, CY = 0, RMAX = 1, HOR = 0;
  var ridge = [], pines = [];
  var th = 0, px = 0, py = 0, lastPx = 0, lastPy = 0, acc = 0;
  var speed = 0.06, step = 0.22, density = 0.6, clock = 0;
  var meteors = [], meteorT = 3;
  var held = false, activeId = null, fx = 0, fy = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function build() {
    CX = W * 0.56; CY = H * (W > H ? 0.3 : 0.34);
    HOR = H * (W > H ? 0.9 : 0.9);
    var far = 0;
    [[0, 0], [W, 0], [0, H], [W, H]].forEach(function (c) { far = Math.max(far, Math.hypot(c[0] - CX, c[1] - CY)); });
    RMAX = far + Math.min(W, H) * 0.4;
    /* 画面に見える数が density で決まるように、円全体の数を面積比で増やす */
    var visible = Math.max(300, Math.min(900, W * H / 2300)) * (0.35 + density * 0.9);
    N = Math.round(Math.min(2600, visible * Math.PI * RMAX * RMAX / (W * H)));
    sr = new Float32Array(N); sphi = new Float32Array(N); scos = new Float32Array(N); ssin = new Float32Array(N);
    smag = new Uint8Array(N); sglow = new Float32Array(N); stw = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      sr[i] = RMAX * Math.sqrt(Math.random()) + 2;
      sphi[i] = Math.random() * Math.PI * 2;
      scos[i] = Math.cos(sphi[i]); ssin[i] = Math.sin(sphi[i]);
      var m = Math.random();
      smag[i] = m < 0.06 ? 0 : m < 0.3 ? 1 : 2;   /* 0 明るい / 1 中 / 2 暗い */
      stw[i] = Math.random() * 6.283;
    }
    /* 尾根と針葉樹のシルエット */
    ridge = [];
    var a1 = rnd(0, 6), a2 = rnd(0, 6), n = 64;
    for (var j = 0; j <= n; j++) {
      var x = j / n;
      ridge.push(HOR - H * (0.035 + 0.03 * Math.sin(x * 5.1 + a1) + 0.018 * Math.sin(x * 13.7 + a2) + 0.008 * Math.sin(x * 31 + a1 * 2)));
    }
    pines = [];
    var count = Math.round(W / 26);
    for (var p = 0; p < count; p++) {
      var x2 = Math.random() * W;
      pines.push({ x: x2, y: ridgeY(x2) + 2, h: rnd(10, 34) * Math.min(1, H / 700 + 0.4) });
    }
    /* 履歴: 開いた瞬間から跡が出ているように、過去の回転で埋めておく */
    for (var k = 0; k < K; k++) { hTh[k] = th - (K - k) * step * speed; hPx[k] = px; hPy[k] = py; }
    lastPx = px; lastPy = py; acc = 0;
  }
  function ridgeY(x) {
    var f = Math.max(0, Math.min(1, x / W)) * (ridge.length - 1), i = Math.min(ridge.length - 2, Math.floor(f)), t = f - i;
    return ridge[i] * (1 - t) + ridge[i + 1] * t;
  }

  /* 状態をすべて宣言してから呼ぶ */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; build(); });

  function pushSample() {
    for (var k = 0; k < K - 1; k++) { hTh[k] = hTh[k + 1]; hPx[k] = hPx[k + 1]; hPy[k] = hPy[k + 1]; }
    hTh[K - 1] = th; hPx[K - 1] = px; hPy[K - 1] = py;
    lastPx = px; lastPy = py;
  }

  function headXY(i) {
    var c = Math.cos(th), s = Math.sin(th);
    return [CX + px + sr[i] * (scos[i] * c - ssin[i] * s), CY + py + sr[i] * (ssin[i] * c + scos[i] * s)];
  }

  function light(x, y, R, amt) {
    var c = Math.cos(th), s = Math.sin(th);
    for (var i = 0; i < N; i++) {
      var hx = CX + px + sr[i] * (scos[i] * c - ssin[i] * s), hy = CY + py + sr[i] * (ssin[i] * c + scos[i] * s);
      var dx = hx - x, dy = hy - y;
      if (dx > R || dx < -R || dy > R || dy < -R) continue;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < R) { var g = (1 - d / R) * amt; if (g > sglow[i]) sglow[i] = g; }
    }
  }

  function meteor(x, y, cyan) {
    var a = Math.atan2(y - CY, x - CX) + rnd(-0.9, 0.9) + (cyan ? 0 : Math.PI * 0.15);
    var v = rnd(380, 560) * Math.min(1.4, Math.max(0.7, Math.min(W, H) / 700));
    meteors.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rnd(0.7, 1.1), cyan: cyan });
  }

  /* ---------------------------------------------------------- 描く */
  var G = 4, WID = [1.5, 1.0, 0.7], BASE = [0.95, 0.62, 0.36];
  function draw() {
    P.fill(ctx, W, H, 1);
    /* 地平線の近くだけ、空をわずかに明るく */
    var sky = ctx.createLinearGradient(0, HOR - H * 0.45, 0, HOR);
    sky.addColorStop(0, P.rgba(P.steel, 0));
    sky.addColorStop(1, P.rgba(P.steel, 0.16));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HOR);
    P.grid(ctx, W, H, { alpha: 0.5 });

    /* 履歴の各点での回転とずれ。最後の 1 つは「いま」。いちばん古い点は時間に合わせて少しずつ詰める */
    var M = K + 1, frac = Math.min(1, acc / step);
    for (var k = 0; k < K; k++) { cT[k] = Math.cos(hTh[k]); sT[k] = Math.sin(hTh[k]); qx[k] = hPx[k]; qy[k] = hPy[k]; }
    var t0 = hTh[0] + (hTh[1] - hTh[0]) * frac;
    cT[0] = Math.cos(t0); sT[0] = Math.sin(t0);
    qx[0] = hPx[0] + (hPx[1] - hPx[0]) * frac; qy[0] = hPy[0] + (hPy[1] - hPy[0]) * frac;
    cT[K] = Math.cos(th); sT[K] = Math.sin(th); qx[K] = px; qy[K] = py;

    var mx = 60, x0 = -mx, x1 = W + mx, y0 = -mx, y1 = HOR + mx;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var cls = 0; cls < 3; cls++) {
      ctx.lineWidth = WID[cls];
      for (var g = 0; g < G; g++) {
        var ka = Math.floor(g * (M - 1) / G), kb = Math.floor((g + 1) * (M - 1) / G);
        var f = (g + 1) / G;
        ctx.strokeStyle = P.rgba(P.line, BASE[cls] * (0.08 + 0.92 * f * f));
        ctx.beginPath();
        for (var i = 0; i < N; i++) {
          if (smag[i] !== cls) continue;
          var r = sr[i], c = scos[i], s = ssin[i];
          var hx = CX + px + r * (c * cT[K] - s * sT[K]), hy = CY + py + r * (s * cT[K] + c * sT[K]);
          var tx = CX + qx[0] + r * (c * cT[0] - s * sT[0]), ty = CY + qy[0] + r * (s * cT[0] + c * sT[0]);
          if ((hx < x0 || hx > x1 || hy < y0 || hy > y1) && (tx < x0 || tx > x1 || ty < y0 || ty > y1)) continue;
          for (var k2 = ka; k2 <= kb; k2++) {
            var X = CX + qx[k2] + r * (c * cT[k2] - s * sT[k2]), Y = CY + qy[k2] + r * (s * cT[k2] + c * sT[k2]);
            if (k2 === ka) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
          }
        }
        ctx.stroke();
      }
    }
    /* 星の頭: 明るい星だけ、ゆっくり瞬く小さな点 */
    for (var b = 0; b < N; b++) {
      if (smag[b] === 2) continue;
      var h = headXY(b);
      if (h[0] < -4 || h[0] > W + 4 || h[1] < -4 || h[1] > HOR) continue;
      var tw = 0.75 + 0.25 * Math.sin(clock * 1.3 + stw[b]);
      ctx.fillStyle = P.rgba(P.line, (smag[b] === 0 ? 0.95 : 0.6) * tw);
      var z = smag[b] === 0 ? 1.7 : 1.1;
      ctx.fillRect(h[0] - z, h[1] - z, z * 2, z * 2);
    }
    /* 触った星: 跡ごと水色に */
    ctx.lineWidth = 1.6;
    for (var q = 0; q < N; q++) {
      var gl = sglow[q];
      if (gl < 0.03) continue;
      var rr = sr[q], cc = scos[q], ss = ssin[q];
      ctx.strokeStyle = P.rgba(P.accent, Math.min(1, gl) * 0.85);
      ctx.beginPath();
      var from = Math.floor(K * (1 - Math.min(1, gl) * 0.8));
      for (var k3 = from; k3 <= K; k3++) {
        var X3 = CX + qx[k3] + rr * (cc * cT[k3] - ss * sT[k3]), Y3 = CY + qy[k3] + rr * (ss * cT[k3] + cc * sT[k3]);
        if (k3 === from) ctx.moveTo(X3, Y3); else ctx.lineTo(X3, Y3);
      }
      ctx.stroke();
      var hh = headXY(q);
      ctx.fillStyle = P.rgba(P.accent, Math.min(1, gl));
      ctx.beginPath(); ctx.arc(hh[0], hh[1], 1.5 + gl * 2.2, 0, 6.2832); ctx.fill();
    }
    /* 天の極 */
    ctx.fillStyle = P.rgba(P.line, 0.9);
    ctx.beginPath(); ctx.arc(CX + px, CY + py, 2.2, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = P.rgba(P.line, 0.18); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(CX + px, CY + py, 9, 0, 6.2832); ctx.stroke();

    /* 流れ星 */
    for (var m = meteors.length - 1; m >= 0; m--) {
      var e = meteors[m], a = 1 - e.t / e.life;
      if (a <= 0) { meteors.splice(m, 1); continue; }
      var len = 0.16 * Math.min(1, e.t * 6);
      var col = e.cyan ? P.accent : P.line;
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = P.rgba(col, a * 0.9);
      ctx.beginPath(); ctx.moveTo(e.x - e.vx * len, e.y - e.vy * len); ctx.lineTo(e.x, e.y); ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = P.rgba(col, a * 0.35);
      ctx.beginPath(); ctx.moveTo(e.x - e.vx * len * 2.4, e.y - e.vy * len * 2.4); ctx.lineTo(e.x - e.vx * len, e.y - e.vy * len); ctx.stroke();
    }

    /* 山と木のシルエット */
    ctx.fillStyle = P.hex(P.deep);
    ctx.beginPath(); ctx.moveTo(0, H);
    for (var j = 0; j < ridge.length; j++) ctx.lineTo(j / (ridge.length - 1) * W, ridge[j]);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    for (var p = 0; p < pines.length; p++) {
      var pn = pines[p], wv = pn.h * 0.22;
      ctx.moveTo(pn.x - wv, pn.y); ctx.lineTo(pn.x, pn.y - pn.h); ctx.lineTo(pn.x + wv, pn.y); ctx.closePath();
    }
    ctx.fill();
    ctx.strokeStyle = P.rgba(P.steel, 0.55); ctx.lineWidth = 1;
    ctx.beginPath();
    for (var j2 = 0; j2 < ridge.length; j2++) {
      var xx = j2 / (ridge.length - 1) * W;
      if (j2 === 0) ctx.moveTo(xx, ridge[j2]); else ctx.lineTo(xx, ridge[j2]);
    }
    ctx.stroke();
  }

  /* ---------------------------------------------------------- 操作 */
  var LR = 0;
  canvas.addEventListener('pointerdown', function (e) {
    if (held) return;
    held = true; activeId = e.pointerId; fx = e.clientX; fy = e.clientY;
    LR = Math.max(90, Math.min(W, H) * 0.2);
    light(fx, fy, LR, 1.2);
    if (fy < HOR) meteor(fx, fy, true);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!held || e.pointerId !== activeId) return;
    var dx = e.clientX - fx, dy = e.clientY - fy;
    fx = e.clientX; fy = e.clientY;
    /* 空を指の動きに合わせて引きずる。行きすぎないよう、遠くなるほど重くする */
    var lim = Math.min(W, H) * 0.35, d = Math.hypot(px, py), k = 0.6 * Math.max(0.15, 1 - d / lim);
    px += dx * k; py += dy * k;
    light(fx, fy, LR * 0.8, 0.9);
    if (Math.abs(dx) + Math.abs(dy) > 1) SFX.play('move', 140);
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    held = false; activeId = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readSpeed() { speed = 0.015 + document.getElementById('k-speed').value / 100 * 0.11; }
  function readTrail() { step = 0.06 + document.getElementById('k-trail').value / 100 * 0.3; }
  document.getElementById('k-speed').addEventListener('input', readSpeed);
  document.getElementById('k-trail').addEventListener('input', readTrail);
  document.getElementById('k-stars').addEventListener('input', function () { density = this.value / 100; build(); });
  /* 共有リンクから開いたとき、復元された値を拾う */
  readSpeed(); readTrail();
  var d0 = document.getElementById('k-stars').value / 100;
  if (d0 !== density) { density = d0; build(); }

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now; clock += dt;
    th += speed * dt;
    if (!held) { var ease = Math.exp(-dt * 0.7); px *= ease; py *= ease; }
    acc += dt;
    if (acc >= step || Math.hypot(px - lastPx, py - lastPy) > 10) { acc = Math.max(0, acc - step); if (acc > step) acc = 0; pushSample(); }
    for (var i = 0; i < N; i++) if (sglow[i] > 0) sglow[i] = Math.max(0, sglow[i] - dt * 0.28);
    for (var m = 0; m < meteors.length; m++) { var e = meteors[m]; e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; }
    meteorT -= dt;
    if (meteorT <= 0) {
      meteorT = rnd(5, 10);
      meteor(rnd(W * 0.1, W * 0.9), rnd(H * 0.05, HOR * 0.6), false);
      SFX.play('tick', 3000);
    }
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
