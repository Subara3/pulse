<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('stadium');

$pageName = 'stadium';
$pageTitle = 'STADIUM - PULSE';
$pageDesc = '上から見た楕円の客席で、観客が順に立ち上がっては座り、その波が客席をぐるりと回っていく。押すとそこの観客が水色になって立ち上がり、そこから両側へ波が走り出して、なぞると指の下の観客が次々に立つ。';
$pageCanonical = 'https://pulse.subara3.com/stadium.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-fans">FANS</label><input type="range" id="k-fans" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;
  var TAU = Math.PI * 2;

  /* ---------------------------------------------------------- 状態
     客席は「列（ring）× 席（周方向）」の格子。席の番号は周方向に巻き戻る。
     各観客は 立つまでの気持ち(urge) / 立ってからの時間(ph) / 水色の名残(cy) を持つ。 */
  var NR = 0, NC = 0, N = 0;
  var sx, sy, urge, ph, thr, cy, lean;
  var cx = 0, cyy = 0, rx = 0, ry = 0, rise = 0, U0 = 0.5, rowGap = 6;
  var aisle = 15;
  var T_UP = 1.15;                 /* 立っている時間 */
  var speedK = 1, fans = 0.5;
  var spawnT = 3;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* 客席の (列の高さ u, 角度 θ) を画面の点にする。外の列ほど段が上がって見える */
  function mapX(u, th) { return cx + rx * u * Math.cos(th); }
  function mapY(u, th) { return cyy + ry * u * Math.sin(th) - rise * (u - U0) / (1 - U0); }

  function build() {
    cx = W / 2;
    rise = Math.min(W, H) * 0.07;
    rx = W * 0.47;
    ry = H * 0.43;
    cyy = H / 2 + rise * 0.45;
    var per = Math.PI * (rx + ry);
    NC = Math.max(160, Math.min(400, Math.round(per / 7.5)));
    NC -= NC % aisle;
    var band = Math.min(rx, ry) * (1 - U0);
    NR = Math.max(12, Math.min(26, Math.round(band / 6.5)));
    rowGap = band / NR;
    N = NR * NC;
    sx = new Float32Array(N); sy = new Float32Array(N);
    urge = new Float32Array(N); ph = new Float32Array(N);
    thr = new Float32Array(N); cy = new Float32Array(N); lean = new Float32Array(N);
    for (var r = 0; r < NR; r++) {
      var u = U0 + (1 - U0) * (r + 0.5) / NR;
      for (var c = 0; c < NC; c++) {
        var k = r * NC + c, th = c / NC * TAU;
        sx[k] = mapX(u, th); sy[k] = mapY(u, th);
        ph[k] = 99;                          /* 座っている */
        thr[k] = rnd(1.8, 2.4);              /* 立ち上がりやすさは人それぞれ */
        lean[k] = rnd(-0.25, 0.25);
      }
    }
    /* 開いた瞬間から波が回っているように、2 か所に波を置いておく */
    seedWave(Math.floor(NC * 0.15), 1);
    seedWave(Math.floor(NC * 0.62), 1);
  }

  /* 列全体にまたがる波の帯を置く。dir の向きに進むよう、後ろ側は座り終えた状態にしておく */
  function seedWave(c0, dir) {
    for (var r = 0; r < NR; r++) {
      for (var j = 0; j < 70; j++) {
        var c = ((c0 - dir * j) % NC + NC) % NC, k = r * NC + c;
        var t = j * 0.07 + rnd(-0.04, 0.04);
        ph[k] = t;
      }
    }
  }

  function height(p) {
    if (p < 0 || p >= T_UP) return 0;
    var s = Math.sin(Math.PI * p / T_UP);
    return s * s * (3 - 2 * s);
  }

  /* ---------------------------------------------------------- 進める */
  /* 見る範囲: 左右 6 席 × 前後 2 列。重みは「席方向 × 列方向」に分けて、行ごとに畳み込む。
     後ろ（番号の小さい側）を強く見るので、波は時計回りに速く、反時計回りにはゆっくり進む */
  var FC = [], GR = [0.45, 0.8, 1, 0.8, 0.45], GAIN = 7;
  for (var dc0 = -6; dc0 <= 6; dc0++) FC.push((dc0 < 0 ? 1 : dc0 > 0 ? 0.5 : 0.9) * Math.exp(-Math.abs(dc0) / 2.8));
  var hBuf, hRow, cRow;
  function step(dt) {
    if (!hBuf || hBuf.length !== N) { hBuf = new Float32Array(N); hRow = new Float32Array(N); cRow = new Float32Array(N); }
    var k, r, c, d;
    for (k = 0; k < N; k++) hBuf[k] = height(ph[k]);
    /* 席方向に畳み込む */
    for (r = 0; r < NR; r++) {
      var base = r * NC;
      for (c = 0; c < NC; c++) {
        var acc = 0, mx = 0;
        for (d = -6; d <= 6; d++) {
          var cc = c + d; if (cc < 0) cc += NC; else if (cc >= NC) cc -= NC;
          var hv = hBuf[base + cc];
          if (hv > 0.02) {
            acc += hv * FC[d + 6];
            if (hv > 0.3 && cy[base + cc] > mx) mx = cy[base + cc];
          }
        }
        hRow[base + c] = acc; cRow[base + c] = mx;
      }
    }
    var refr = 3.6;
    for (r = 0; r < NR; r++) {
      /* 端の列は見る相手が少ないので、そのぶん重みを足して同じ速さで進ませる */
      var gs = 0;
      for (d = -2; d <= 2; d++) if (r + d >= 0 && r + d < NR) gs += GR[d + 2];
      var norm = 3.5 / gs;
      for (c = 0; c < NC; c++) {
        k = r * NC + c;
        if (ph[k] < T_UP + refr) { ph[k] += dt; cy[k] *= Math.exp(-dt * 0.25); continue; }
        var sum = 0, best = 0;
        for (d = -2; d <= 2; d++) {
          var rr = r + d;
          if (rr < 0 || rr >= NR) continue;
          var o = rr * NC + c;
          sum += hRow[o] * GR[d + 2];
          if (cRow[o] > best) best = cRow[o];
        }
        urge[k] = urge[k] * Math.exp(-dt * 1.5) + sum * norm * dt * GAIN;
        if (urge[k] > thr[k]) {
          urge[k] = 0; ph[k] = 0;
          cy[k] = best * 0.985;              /* 水色の波は少しずつ白に戻りながら回る */
        } else cy[k] *= Math.exp(-dt * 0.8);
      }
    }
    /* ときどきどこかの一団が立ち上がる */
    spawnT -= dt * (0.25 + fans * 1.6);
    if (spawnT <= 0) {
      spawnT = rnd(6, 11);
      var busy = 0;
      for (k = 0; k < N; k += 7) if (ph[k] < T_UP) busy++;
      if (busy < N / 7 * 0.12) {
        var c0 = Math.floor(Math.random() * NC), rr = Math.floor(rnd(0, NR * 0.6));
        burst(c0, rr, 5, Math.floor(NR * 0.5), 0);
        if (Math.random() < 0.5) SFX.play('spawn');
      }
    }
    /* 落ち着きのない観客がときどき一人で立つ（波にはならない） */
    var fid = Math.floor(N * dt * 0.004 + Math.random());
    for (var i = 0; i < fid; i++) {
      k = Math.floor(Math.random() * N);
      if (ph[k] > T_UP + refr) { ph[k] = T_UP * 0.35; urge[k] = 0; }
    }
  }

  function burst(c0, r0, wc, wr, tint) {
    for (var r = Math.max(0, r0); r < Math.min(NR, r0 + wr); r++) {
      for (var j = -wc; j <= wc; j++) {
        var k = r * NC + ((c0 + j) % NC + NC) % NC;
        if (ph[k] > T_UP * 0.5) { ph[k] = T_UP * rnd(0.05, 0.25); urge[k] = 0; }
        if (tint) cy[k] = Math.max(cy[k], tint);
      }
    }
  }

  /* ---------------------------------------------------------- 描く */
  var buckets = [[], [], [], [], [], []];
  function drawField() {
    var g = ctx;
    g.lineWidth = 1;
    /* 客席の外周と内周 */
    g.strokeStyle = P.rgba(P.steel, 0.55);
    ellipseAt(U0 - 0.015); ellipseAt(1.02);
    g.strokeStyle = P.rgba(P.steel, 0.25);
    ellipseAt(1.05);
    /* 通路: 区画ごとの放射線 */
    g.strokeStyle = P.rgba(P.steel, 0.16);
    g.beginPath();
    for (var c = 0; c < NC; c += aisle) {
      var th = (c - 0.5) / NC * TAU;
      g.moveTo(mapX(U0, th), mapY(U0, th)); g.lineTo(mapX(1.02, th), mapY(1.02, th));
    }
    g.stroke();
    /* ピッチ: 内周の内側に線だけで引く */
    var ax = rx * U0 * 0.74, ay = ry * U0 * 0.66, py = cyy;
    /* 縦長の画面ではピッチも縦にする */
    var tall = ay > ax, fx = tall ? ay : ax, fy = tall ? ax : ay;
    g.save();
    g.translate(cx, py);
    if (tall) g.rotate(Math.PI / 2);
    g.strokeStyle = P.rgba(P.steel, 0.42);
    g.beginPath();
    g.rect(-fx, -fy, fx * 2, fy * 2);
    g.moveTo(0, -fy); g.lineTo(0, fy);
    g.stroke();
    g.beginPath(); g.arc(0, 0, Math.min(fx, fy) * 0.2, 0, TAU); g.stroke();
    var bw = fx * 0.16, bh = fy * 0.5;
    g.beginPath();
    g.rect(-fx, -bh, bw, bh * 2); g.rect(fx - bw, -bh, bw, bh * 2);
    g.rect(-fx, -bh * 0.45, bw * 0.4, bh * 0.9); g.rect(fx - bw * 0.4, -bh * 0.45, bw * 0.4, bh * 0.9);
    g.stroke();
    /* 芝の刈り目 */
    g.fillStyle = P.rgba(P.steel, 0.045);
    for (var i = 0; i < 10; i += 2) g.fillRect(-fx + fx * 0.2 * i, -fy, fx * 0.2, fy * 2);
    g.restore();
  }
  function ellipseAt(u) {
    ctx.beginPath();
    for (var i = 0; i <= 96; i++) {
      var th = i / 96 * TAU, x = mapX(u, th), y = mapY(u, th);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }

  function render() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.5 });
    drawField();
    var k, i;
    for (i = 0; i < buckets.length; i++) buckets[i].length = 0;
    /* 座っている人は点 */
    ctx.fillStyle = P.rgba(P.steel, 0.6);
    ctx.beginPath();
    for (var r = 0; r < NR; r++) {
      for (var c = 0; c < NC; c++) {
        if (c % aisle === 0) continue;
        k = r * NC + c;
        var h = hBuf ? hBuf[k] : 0;
        if (h > 0.08) {
          var b = cy[k] > 0.25 ? 4 + (h > 0.5 ? 1 : 0) : Math.min(3, Math.floor(h * 4));
          buckets[b].push(k);
        } else ctx.rect(sx[k] - 0.8, sy[k] - 0.8, 1.6, 1.6);
      }
    }
    ctx.fill();
    /* 立っている人は縦の線。高いほど白く、上で腕を開く */
    var L = rowGap * 2.1;
    ctx.lineCap = 'round';
    for (i = 0; i < buckets.length; i++) {
      var list = buckets[i];
      if (!list.length) continue;
      var col = i >= 4 ? P.accent : P.line;
      var a = i >= 4 ? (i === 5 ? 0.95 : 0.65) : 0.35 + i * 0.2;
      ctx.strokeStyle = P.rgba(col, a);
      ctx.lineWidth = i >= 4 || i >= 2 ? 1.3 : 1;
      ctx.beginPath();
      for (var n = 0; n < list.length; n++) {
        k = list[n];
        var hh = hBuf[k], x = sx[k], y = sy[k], top = y - L * hh, lx = lean[k] * L * hh;
        ctx.moveTo(x, y); ctx.lineTo(x + lx, top);
        if (hh > 0.55) {
          var arm = L * 0.38 * (hh - 0.55) / 0.45;
          ctx.moveTo(x + lx * 0.75, top + L * 0.22); ctx.lineTo(x + lx - arm * 0.7, top - arm * 0.6);
          ctx.moveTo(x + lx * 0.75, top + L * 0.22); ctx.lineTo(x + lx + arm * 0.7, top - arm * 0.6);
        }
      }
      ctx.stroke();
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; build(); });

  /* ---------------------------------------------------------- 操作 */
  var down = false, last = null;
  /* 指のいちばん近くの席。客席の外を触っても、近い席から波が立つ */
  function nearest(x, y) {
    var bi = 0, bd = 1e18;
    for (var k = 0; k < N; k++) {
      var dx = sx[k] - x, dy = sy[k] - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; bi = k; }
    }
    return bi;
  }
  function touch(x, y, R, tint) {
    var k0 = nearest(x, y), ox = sx[k0], oy = sy[k0];
    var R2 = R * R, R3 = R2 * 3.2;
    for (var k = 0; k < N; k++) {
      var dx = sx[k] - ox, dy = sy[k] - oy, d = dx * dx + dy * dy;
      if (d < R2) {
        if (ph[k] > T_UP * 0.45) { ph[k] = T_UP * rnd(0.22, 0.3); urge[k] = 0; }
        cy[k] = Math.max(cy[k], tint * (1 - 0.3 * d / R2));
      } else if (d < R3 && ph[k] > T_UP) {
        urge[k] += thr[k] * 0.55;            /* まわりの人もすぐに続く */
      }
    }
  }
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true; last = { x: e.clientX, y: e.clientY };
    touch(last.x, last.y, Math.max(26, Math.min(W, H) * 0.075), 1);
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var p = { x: e.clientX, y: e.clientY }, dist = Math.hypot(p.x - last.x, p.y - last.y);
    if (dist < 8) return;
    var n = Math.ceil(dist / 16), R = Math.max(18, Math.min(W, H) * 0.045);
    for (var i = 1; i <= n; i++) touch(last.x + (p.x - last.x) * i / n, last.y + (p.y - last.y) * i / n, R, 0.9);
    last = p;
    SFX.play('move', 140);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kSpeed = document.getElementById('k-speed'), kFans = document.getElementById('k-fans');
  kSpeed.addEventListener('input', function () { speedK = 0.4 + this.value / 100 * 1.3; });
  kFans.addEventListener('input', function () { fans = this.value / 100; });
  /* 共有リンクから開いたとき、復元された値を拾う */
  speedK = 0.4 + kSpeed.value / 100 * 1.3;
  fans = kFans.value / 100;

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    step(dt * speedK);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
