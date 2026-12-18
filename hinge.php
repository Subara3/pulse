<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('hinge');

$pageName = 'hinge';
$pageTitle = 'HINGE - PULSE';
$pageDesc = '角どうしでつながった四角い板が画面いっぱいに並び、となりと逆向きに回って、板のあいだのひし形の穴が開いたり閉じたりし、開く波や輪が板の上をゆっくり渡っていく。押すとまわりの板が水色になって大きく開き、そこから輪が広がって、なぞると開いた穴が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/hinge.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-open">OPEN</label><input type="range" id="k-open" min="0" max="100" value="50"></div>
  <div class="ctl-btns"><button type="button" id="k-still">STILL</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 板は格子に 1 枚ずつ。u は「どれだけ開くか」の波、v はその速さ、e は触った名残（水色） */
  var L = 40, NX = 0, NY = 0, OX = 0, OY = 0;
  var u, v, e, th;
  var speed = 0.45, base = 0.38;
  var t = 0, nextDrop = 1.2;
  var LEVELS = 14, ALEV = 8;
  var bucket = [], abucket = [];
  var fillN = [], strokeN = [], fillA = [], strokeA = [];

  for (var q = 0; q < LEVELS; q++) {
    var s = q / (LEVELS - 1);
    fillN.push(P.rgba(P.ramp(0.08 + s * 0.3), 1));
    strokeN.push(P.rgba(P.line, 0.22 + s * 0.6));
  }
  for (q = 0; q < ALEV; q++) {
    var sa = (q + 1) / ALEV;
    fillA.push(P.rgba(P.mix(P.ramp(0.18), P.accent, 0.15 + sa * 0.45), 1));
    strokeA.push(P.rgba(P.mix(P.line, P.accent, 0.4 + sa * 0.4), 0.6 + sa * 0.4));
  }

  function alloc() {
    L = Math.max(24, Math.min(52, Math.sqrt(W * H) / 26));
    NX = Math.ceil(W / L) + 3;
    NY = Math.ceil(H / L) + 3;
    OX = (W - (NX - 1) * L) / 2;
    OY = (H - (NY - 1) * L) / 2;
    u = new Float32Array(NX * NY);
    v = new Float32Array(NX * NY);
    e = new Float32Array(NX * NY);
    th = new Float32Array(NX * NY);
    bucket = []; abucket = [];
    for (var i = 0; i < LEVELS; i++) bucket.push([]);
    for (i = 0; i < ALEV; i++) abucket.push([]);
    /* 最初から輪がいくつか走っているようにしておく */
    for (i = 0; i < 3; i++) kick(Math.random() * W, Math.random() * H, 2.5, 2.6, false);
  }

  /* 開く向きの一押し。輪は波が勝手に作る */
  function kick(x, y, power, rad, mark) {
    var ci = (x - OX) / L, cj = (y - OY) / L;
    for (var j = Math.max(0, Math.floor(cj - rad)); j <= Math.min(NY - 1, Math.ceil(cj + rad)); j++) {
      for (var i = Math.max(0, Math.floor(ci - rad)); i <= Math.min(NX - 1, Math.ceil(ci + rad)); i++) {
        var d = Math.hypot(i - ci, j - cj) / rad;
        if (d >= 1) continue;
        var w = (Math.cos(d * Math.PI) + 1) * 0.5, k = j * NX + i;
        v[k] += power * w;
        if (mark) e[k] = Math.max(e[k], w);
      }
    }
  }

  /* 押さえているあいだ: 指のまわりの板を大きく開いた形へ引き寄せる */
  function hold(x, y, dt) {
    var ci = (x - OX) / L, cj = (y - OY) / L, rad = 2.4;
    var a = Math.min(1, dt * 14);
    for (var j = Math.max(0, Math.floor(cj - rad)); j <= Math.min(NY - 1, Math.ceil(cj + rad)); j++) {
      for (var i = Math.max(0, Math.floor(ci - rad)); i <= Math.min(NX - 1, Math.ceil(ci + rad)); i++) {
        var d = Math.hypot(i - ci, j - cj) / rad;
        if (d >= 1) continue;
        var w = (Math.cos(d * Math.PI) + 1) * 0.5, k = j * NX + i;
        u[k] += (1.7 - u[k]) * a * w;
        v[k] *= 1 - a * w * 0.5;
        e[k] = Math.max(e[k], w);
      }
    }
  }

  function step(h) {
    var c2 = 22, kap = 0.35, gam = 0.55, i, j, k;
    for (j = 0; j < NY; j++) {
      for (i = 0; i < NX; i++) {
        k = j * NX + i;
        var c = u[k];
        var l = (i > 0 ? u[k - 1] : c) + (i < NX - 1 ? u[k + 1] : c) + (j > 0 ? u[k - NX] : c) + (j < NY - 1 ? u[k + NX] : c) - 4 * c;
        v[k] += (c2 * l - kap * c - gam * v[k]) * h;
      }
    }
    for (k = 0; k < u.length; k++) {
      u[k] += v[k] * h;
      if (u[k] > 2.2) u[k] = 2.2; else if (u[k] < -2.2) u[k] = -2.2;
    }
  }

  /* 放っておいても動く、ゆっくりした開閉の波（向きの違う 3 本を重ねる） */
  function ambient(i, j) {
    return 0.36 * Math.sin(i * 0.31 + j * 0.12 - t * 0.55)
         + 0.30 * Math.sin(-i * 0.09 + j * 0.27 - t * 0.43 + 1.7)
         + 0.24 * Math.sin((i + j) * 0.19 + Math.sin(t * 0.07) * 3 - t * 0.31);
  }

  function draw(dt) {
    ctx.fillStyle = P.rgba(P.deep, 1);
    ctx.fillRect(0, 0, W, H);
    P.grid(ctx, W, H, { step: Math.round(L / 2), major: 2, alpha: 0.9 });

    var i, j, k, n;
    for (n = 0; n < LEVELS; n++) bucket[n].length = 0;
    for (n = 0; n < ALEV; n++) abucket[n].length = 0;
    var fade = Math.exp(-dt * 0.6);
    for (j = 0; j < NY; j++) {
      for (i = 0; i < NX; i++) {
        k = j * NX + i;
        var a = base + 0.34 * (ambient(i, j) + u[k]);
        if (a < 0.0) a = 0.0; else if (a > 0.78) a = 0.78;
        th[k] = a;
        e[k] *= fade;
        if (e[k] > 0.06) abucket[Math.min(ALEV - 1, (e[k] * ALEV) | 0)].push(k);
        else bucket[Math.min(LEVELS - 1, Math.round(a / 0.78 * (LEVELS - 1)))].push(k);
      }
    }
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    for (n = 0; n < LEVELS; n++) paint(bucket[n], fillN[n], strokeN[n]);
    for (n = 0; n < ALEV; n++) paint(abucket[n], fillA[n], strokeA[n]);
  }

  /* 板 1 枚: 中心は格子に固定。となりと逆向きに θ 回し、角が触れ合う大きさにする */
  function paint(list, fs, ss) {
    if (!list.length) return;
    ctx.beginPath();
    for (var m = 0; m < list.length; m++) {
      var k = list[m], i = k % NX, j = (k / NX) | 0;
      var a = th[k], sg = ((i + j) & 1) ? 1 : -1;
      var hs = L / (Math.cos(a) + Math.sin(a)) * 0.5;
      var r = a * sg, cs = Math.cos(r) * hs, sn = Math.sin(r) * hs;
      var cx = OX + i * L, cy = OY + j * L;
      ctx.moveTo(cx + cs - sn, cy + sn + cs);
      ctx.lineTo(cx - cs - sn, cy - sn + cs);
      ctx.lineTo(cx - cs + sn, cy - sn - cs);
      ctx.lineTo(cx + cs + sn, cy + sn - cs);
      ctx.closePath();
    }
    ctx.fillStyle = fs;
    ctx.fill();
    ctx.strokeStyle = ss;
    ctx.stroke();
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  var pid = null, px = 0, py = 0;
  canvas.addEventListener('pointerdown', function (ev) {
    if (pid !== null) return;
    pid = ev.pointerId; px = ev.clientX; py = ev.clientY;
    kick(px, py, 9, 3.2, true);
    hold(px, py, 0.05);
    SFX.play('ripple');
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (ev.pointerId !== pid) return;
    var x = ev.clientX, y = ev.clientY, dist = Math.hypot(x - px, y - py);
    if (dist < 2) return;
    /* 速くなぞっても跡が途切れないよう、あいだを埋める */
    var nstep = Math.ceil(dist / (L * 0.5));
    for (var s2 = 1; s2 <= nstep; s2++) hold(px + (x - px) * s2 / nstep, py + (y - py) * s2 / nstep, 0.03);
    px = x; py = y;
    SFX.play('move', 130);
  });
  function up(ev) {
    if (ev.pointerId !== pid) return;
    pid = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kSpeed = document.getElementById('k-speed'), kOpen = document.getElementById('k-open');
  function readCtl() {
    speed = 0.25 + kSpeed.value / 100 * 1.6;
    base = 0.18 + kOpen.value / 100 * 0.4;
  }
  kSpeed.addEventListener('input', readCtl);
  kOpen.addEventListener('input', readCtl);
  document.getElementById('k-still').addEventListener('click', function () {
    u.fill(0); v.fill(0); e.fill(0);
    SFX.play('click');
  });
  /* 共有リンクから開いたとき、復元された値を拾う */
  readCtl();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    var sdt = dt * speed;
    t += sdt;
    nextDrop -= sdt;
    if (nextDrop <= 0) {
      nextDrop = 2.2 + Math.random() * 2.6;
      kick(Math.random() * W, Math.random() * H, 3 + Math.random() * 2, 2.6, false);
    }
    if (pid !== null) hold(px, py, dt);
    var sub = Math.max(1, Math.ceil(sdt / 0.012));
    for (var s3 = 0; s3 < sub; s3++) step(sdt / sub);
    draw(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
