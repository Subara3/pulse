<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('mosaic');

$pageName = 'mosaic';
$pageTitle = 'MOSAIC - PULSE';
$pageDesc = '小さな四角い石が、いくつかの曲線に沿って何列にも並んで床を埋めている。曲線がゆっくり動くと石の列も一緒に曲がり、ところどころで丸い列の模様が並べ直される。押すとまわりの石が水色に光って指を囲む輪の列に並び直し、なぞると指の跡に沿って石の列ができる。';
$pageCanonical = 'https://pulse.subara3.com/mosaic.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-size">SIZE</label><input type="range" id="k-size" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-drift">DRIFT</label><input type="range" id="k-drift" min="0" max="100" value="45"></div>
  <div class="ctl-btns"><button type="button" class="active" data-mode="rings">RINGS</button><button type="button" data-mode="waves">WAVES</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;
  var TAU = Math.PI * 2;

  /* ---------------------------------------------------------- 状態 */
  /* 石（テッセラ）は型付き配列で持つ */
  var S = 16;              /* 列の間隔 = 石 1 個ぶん */
  var CAP = 0, N = 0;
  var TX, TY, TA, TZ, TS, TG, TF, TD, TO, TAge, TNX, TNY, TRow;
  /* 近所探し用のハッシュ */
  var HC = 0, HR = 0, head, next;
  /* 曲線（ガイド）: type 0 = 円（r=0 なら点）, 1 = 折れ線, 2 = 画面の縁 */
  var guides = [];
  var mode = 'rings', sizeK = 0.45, drift = 0.45;
  var clock = 0, autoT = 3;
  /* evalAt の結果 */
  var eD = 0, eNX = 0, eNY = 1, eG = null;

  /* ---------------------------------------------------------- 曲線までの距離 */
  function evalAt(x, y) {
    var best = Infinity;
    for (var k = 0; k < guides.length; k++) {
      var g = guides[k];
      if (g.type === 0) {
        var dx = x - g.x, dy = y - g.y, h = Math.sqrt(dx * dx + dy * dy);
        var raw = Math.abs(h - g.r), eff = raw * g.w + g.off;
        if (eff < best) {
          best = eff; eD = raw; eG = g;
          if (h < 1e-6) { eNX = 1; eNY = 0; }
          else { var sg = h >= g.r ? 1 : -1; eNX = dx / h * sg; eNY = dy / h * sg; }
        }
      } else if (g.type === 1) {
        var pts = g.pts, n = pts.length;
        if (n < 4) continue;
        var bx = Math.max(g.x0 - x, 0, x - g.x1), by = Math.max(g.y0 - y, 0, y - g.y1);
        if (Math.sqrt(bx * bx + by * by) * g.w + g.off >= best) continue;
        var md = Infinity, mx = 0, my = 0;
        for (var i = 0; i + 3 < n; i += 2) {
          var ax = pts[i], ay = pts[i + 1], ex = pts[i + 2] - ax, ey = pts[i + 3] - ay;
          var ll = ex * ex + ey * ey, t = ll > 0 ? ((x - ax) * ex + (y - ay) * ey) / ll : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          var qx = x - ax - ex * t, qy = y - ay - ey * t, q = qx * qx + qy * qy;
          if (q < md) { md = q; mx = qx; my = qy; }
        }
        md = Math.sqrt(md);
        var ef = md * g.w + g.off;
        if (ef < best) {
          best = ef; eD = md; eG = g;
          if (md < 1e-6) { eNX = 0; eNY = 1; } else { eNX = mx / md; eNY = my / md; }
        }
      } else {
        var l = x, r = W - x, tp = y, bt = H - y, m = Math.min(l, r, tp, bt);
        var e2 = m * g.w + g.off;
        if (e2 < best) {
          best = e2; eD = m; eG = g;
          if (m === l) { eNX = 1; eNY = 0; } else if (m === r) { eNX = -1; eNY = 0; }
          else if (m === tp) { eNX = 0; eNY = 1; } else { eNX = 0; eNY = -1; }
        }
      }
    }
  }
  /* 距離 d に一番近い列の中心（曲線そのものは目地になる） */
  /* 光るのは指のまわりだけ。指から離れるほど弱い */
  function glowAt(g, d) { var k = 1 - d / (S * (g.type === 0 ? 7 : 4)); return k > 0 ? g.glow * Math.min(1, k * 1.6) : 0; }
  function level(d) { return S * (Math.max(0, Math.round(d / S - 0.5)) + 0.5); }

  /* ---------------------------------------------------------- 曲線を用意する */
  function polyBox(g) {
    var p = g.pts, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < p.length; i += 2) {
      if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
      if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
    }
    g.x0 = x0; g.y0 = y0; g.x1 = x1; g.y1 = y1;
  }
  function baseGuides() {
    guides = [{ type: 2, w: 2.4, off: 0, base: true }];
    var M = Math.min(W, H);
    if (mode === 'rings') {
      var n = Math.max(3, Math.min(6, Math.round(W * H / (M * M) * 2.2)));
      for (var i = 0; i < n; i++) {
        guides.push({
          type: 0, base: true, w: 1, off: 0,
          ox: W * (0.15 + 0.7 * Math.random()), oy: H * (0.15 + 0.7 * Math.random()),
          ax: W * (0.06 + 0.08 * Math.random()), ay: H * (0.06 + 0.08 * Math.random()),
          fx: 0.05 + Math.random() * 0.05, fy: 0.05 + Math.random() * 0.05, ph: Math.random() * TAU,
          r0: M * (0.04 + 0.14 * Math.random()), x: 0, y: 0, r: 0
        });
      }
    } else {
      var rows = Math.max(2, Math.round(H / M * 2.2) + 1);
      for (var j = 0; j < rows; j++) {
        guides.push({
          type: 1, base: true, w: 1, off: 0, wave: true,
          yc: H * (j + 0.5) / rows, amp: H / rows * (0.25 + 0.15 * Math.random()),
          k: TAU / (W * (0.55 + 0.4 * Math.random())), ph: Math.random() * TAU,
          sp: (Math.random() < 0.5 ? -1 : 1) * (0.018 + Math.random() * 0.012), pts: []
        });
      }
    }
    moveGuides(0);
  }
  function moveGuides(dt) {
    var sp = 0.25 + drift * 1.5;
    clock += dt * sp;
    for (var i = 0; i < guides.length; i++) {
      var g = guides[i];
      if (!g.base) continue;
      if (g.type === 0) {
        g.x = g.ox + g.ax * Math.sin(clock * g.fx * TAU + g.ph);
        g.y = g.oy + g.ay * Math.sin(clock * g.fy * TAU + g.ph * 1.7);
        g.r = g.r0 * (0.75 + 0.25 * Math.sin(clock * 0.07 * TAU + g.ph * 2.3));
      } else if (g.wave) {
        var p = g.pts, n = 0, st = Math.max(12, W / 40);
        p.length = 0;
        for (var x = -st; x <= W + st; x += st) {
          p[n++] = x;
          p[n++] = g.yc + g.amp * Math.sin(g.k * x + g.ph + clock * g.sp * TAU)
                 + g.amp * 0.35 * Math.sin(g.k * 2.3 * x - clock * 0.012 * TAU + g.ph);
        }
        polyBox(g);
      }
    }
  }

  /* ---------------------------------------------------------- 石の出し入れ */
  function alloc() {
    var want = 7000 - sizeK * 5000;
    S = Math.max(9, Math.min(30, Math.sqrt(W * H / want)));
    CAP = Math.ceil(W * H / (S * S) * 1.8) + 400;
    TX = new Float32Array(CAP); TY = new Float32Array(CAP); TA = new Float32Array(CAP);
    TZ = new Float32Array(CAP); TS = new Float32Array(CAP); TG = new Float32Array(CAP);
    TF = new Float32Array(CAP); TD = new Uint8Array(CAP); TO = new Float32Array(CAP);
    TAge = new Float32Array(CAP); TNX = new Float32Array(CAP); TNY = new Float32Array(CAP);
    TRow = new Int16Array(CAP);
    next = new Int32Array(CAP);
    HC = Math.ceil(W / S) + 3; HR = Math.ceil(H / S) + 3;
    head = new Int32Array(HC * HR);
    N = 0;
    baseGuides();
    autoT = 2 + Math.random() * 2;
    /* 最初から床を埋めておく */
    rebuild();
    var st = S * 0.45;
    for (var y = -S * 0.5; y < H + S * 0.5; y += st) {
      for (var x = -S * 0.5; x < W + S * 0.5; x += st) {
        trySpawn(x + (Math.random() - 0.5) * st, y + (Math.random() - 0.5) * st, 1);
      }
    }
    for (var it = 0; it < 12; it++) { rebuild(); relax(0.04); compact(); }
    for (var i = 0; i < N; i++) TAge[i] = 5 + Math.random() * 5;
  }
  function cellOf(x, y) {
    var cx = Math.floor(x / S) + 1, cy = Math.floor(y / S) + 1;
    if (cx < 0) cx = 0; else if (cx >= HC) cx = HC - 1;
    if (cy < 0) cy = 0; else if (cy >= HR) cy = HR - 1;
    return cy * HC + cx;
  }
  function rebuild() {
    head.fill(-1);
    for (var i = 0; i < N; i++) { var c = cellOf(TX[i], TY[i]); next[i] = head[c]; head[c] = i; }
  }
  function trySpawn(x, y, f0) {
    if (N >= CAP) return false;
    evalAt(x, y);
    var L = level(eD);
    x -= eNX * (eD - L); y -= eNY * (eD - L);
    if (x < -S || x > W + S || y < -S || y > H + S) return false;
    var lim = S * 0.8, lim2 = lim * lim;
    var cx = Math.floor(x / S) + 1, cy = Math.floor(y / S) + 1;
    for (var yy = cy - 1; yy <= cy + 1; yy++) {
      if (yy < 0 || yy >= HR) continue;
      for (var xx = cx - 1; xx <= cx + 1; xx++) {
        if (xx < 0 || xx >= HC) continue;
        for (var j = head[yy * HC + xx]; j >= 0; j = next[j]) {
          var dx = TX[j] - x, dy = TY[j] - y;
          if (dx * dx + dy * dy < lim2) return false;
        }
      }
    }
    var i = N++;
    TX[i] = x; TY[i] = y;
    TA[i] = Math.atan2(eNY, eNX) + (Math.random() - 0.5) * 0.1;
    TZ[i] = 0.78 + Math.random() * 0.1;
    TS[i] = Math.random();
    TG[i] = eG && eG.glow > 0 ? glowAt(eG, eD) : 0;
    TF[i] = f0; TD[i] = 0; TO[i] = 0; TAge[i] = 0;
    TNX[i] = eNX; TNY[i] = eNY; TRow[i] = Math.round(L / S - 0.5);
    var c = cellOf(x, y); next[i] = head[c]; head[c] = i;
    return true;
  }
  function compact() {
    var j = 0;
    for (var i = 0; i < N; i++) {
      if (TD[i] && TF[i] <= 0) continue;
      if (TX[i] < -S * 1.5 || TX[i] > W + S * 1.5 || TY[i] < -S * 1.5 || TY[i] > H + S * 1.5) continue;
      if (j !== i) {
        TX[j] = TX[i]; TY[j] = TY[i]; TA[j] = TA[i]; TZ[j] = TZ[i]; TS[j] = TS[i]; TG[j] = TG[i];
        TF[j] = TF[i]; TD[j] = TD[i]; TO[j] = TO[i]; TAge[j] = TAge[i]; TNX[j] = TNX[i]; TNY[j] = TNY[i];
        TRow[j] = TRow[i];
      }
      j++;
    }
    N = j;
  }

  /* ---------------------------------------------------------- 石を列に寄せる */
  function relax(dt) {
    var same = S * 0.55, push = S * 0.98, ov = S * 0.6;
    for (var i = 0; i < N; i++) {
      var x = TX[i], y = TY[i];
      evalAt(x, y);
      var nx = eNX, ny = eNY, L = level(eD);
      TNX[i] = nx; TNY[i] = ny; TRow[i] = Math.round(L / S - 0.5);
      if (eG && eG.glow > 0) { var gl = glowAt(eG, eD); if (gl > TG[i]) TG[i] = gl; }
      /* 列の中心へ */
      var kn = Math.min(1, (6 + TG[i] * 10) * dt);
      var mvx = -nx * (eD - L) * kn, mvy = -ny * (eD - L) * kn;
      /* 同じ列の隣とは石 1 個ぶん離れる */
      var tx = -ny, ty = nx, fu = 0, over = false;
      var cx = Math.floor(x / S) + 1, cy = Math.floor(y / S) + 1;
      for (var yy = cy - 1; yy <= cy + 1; yy++) {
        if (yy < 0 || yy >= HR) continue;
        for (var xx = cx - 1; xx <= cx + 1; xx++) {
          if (xx < 0 || xx >= HC) continue;
          for (var j = head[yy * HC + xx]; j >= 0; j = next[j]) {
            if (j === i || TD[j]) continue;
            var dx = TX[j] - x, dy = TY[j] - y;
            var u = dx * tx + dy * ty, v = dx * nx + dy * ny;
            var au = u < 0 ? -u : u, av = v < 0 ? -v : v;
            if (av < same && au < push) fu += (u < 0 ? 1 : -1) * (push - au);
            if (au < ov && av < ov && TAge[i] <= TAge[j]) over = true;
          }
        }
      }
      var kt = Math.min(1, 4 * dt);
      mvx += tx * fu * 0.5 * kt; mvy += ty * fu * 0.5 * kt;
      TX[i] = x + mvx; TY[i] = y + mvy;
      /* 向きは列に沿わせる（正方形なので 90 度ごとに同じ） */
      var want = Math.atan2(ny, nx), da = want - TA[i];
      da = da - Math.round(da / (Math.PI / 2)) * (Math.PI / 2);
      TA[i] += da * Math.min(1, 5 * dt);
      /* 重なったままの若い石は外す */
      TO[i] = over ? TO[i] + dt : Math.max(0, TO[i] - dt * 2);
      if (TO[i] > 0.45) TD[i] = 1;
      if (TD[i]) TF[i] -= dt * 4; else if (TF[i] < 1) TF[i] = Math.min(1, TF[i] + dt * 3);
      TG[i] = Math.max(0, TG[i] - dt * 0.35);
      TAge[i] += dt;
    }
  }

  /* ---------------------------------------------------------- 自動で並べ直す */
  function autoRosette() {
    var M = Math.min(W, H);
    guides.push({
      type: 0, w: 1, off: S * 4, r: Math.random() < 0.5 ? 0 : M * (0.03 + Math.random() * 0.05),
      x: W * (0.1 + 0.8 * Math.random()), y: H * (0.1 + 0.8 * Math.random()),
      auto: true, t: 0, T: 16 + Math.random() * 6, R: M * (0.12 + Math.random() * 0.1), glow: 0
    });
    SFX.play('grow', 3000);
  }
  function updateGuides(dt) {
    moveGuides(dt);
    autoT -= dt * (0.4 + drift * 1.2);
    if (autoT <= 0) { autoRosette(); autoT = 6 + Math.random() * 4; }
    for (var i = guides.length - 1; i >= 0; i--) {
      var g = guides[i];
      if (g.auto) {
        g.t += dt;
        var k = g.t / g.T;
        if (k >= 1) { guides.splice(i, 1); continue; }
        /* ふくらんで、しばらく保って、しぼむ */
        var e = k < 0.3 ? k / 0.3 : k > 0.7 ? (1 - k) / 0.3 : 1;
        e = e * e * (3 - 2 * e);
        g.off = S * 4 - (g.R + S * 4) * e;
      } else if (g.user) {
        if (g.held) {
          g.glow = 1;
          if (g.type === 0) g.off = Math.max(-g.Rmax, g.off - dt * S * 3);
        } else {
          g.glow = Math.max(0, g.glow - dt * 0.5);
          g.t += dt;
          if (g.t > 5) g.off += dt * S * (1 + (g.t - 5) * 0.8);
          if (g.off > Math.max(W, H)) { guides.splice(i, 1); continue; }
        }
      }
    }
  }

  /* ---------------------------------------------------------- 描く */
  var NB = 8, NG = 4, bucket = [], bcol = [], gcol = [];
  for (var b = 0; b < NB + NG; b++) bucket.push([]);
  for (var b2 = 0; b2 < NB; b2++) bcol.push(P.rgba(P.ramp(0.42 + 0.56 * b2 / (NB - 1))));
  for (var b3 = 0; b3 < NG; b3++) gcol.push(P.rgba(P.rampAccent(0.36 + 0.26 * b3 / (NG - 1))));
  function draw() {
    P.fill(ctx, W, H);
    for (var b = 0; b < bucket.length; b++) bucket[b].length = 0;
    for (var i = 0; i < N; i++) {
      if (TG[i] > 0.06) bucket[NB + Math.min(NG - 1, Math.floor(TG[i] * NG))].push(i);
      else {
        var k = Math.floor(TS[i] * 5) + (TRow[i] === 0 ? 3 : 0);
        bucket[k > NB - 1 ? NB - 1 : k].push(i);
      }
    }
    for (var bb = 0; bb < bucket.length; bb++) {
      var list = bucket[bb];
      if (!list.length) continue;
      ctx.fillStyle = bb < NB ? bcol[bb] : gcol[bb - NB];
      ctx.beginPath();
      for (var n = 0; n < list.length; n++) {
        var j = list[n], f = TF[j];
        if (f <= 0) continue;
        f = f < 1 ? f * f * (3 - 2 * f) : 1;
        var h = S * TZ[j] * 0.5 * f, a = TA[j];
        var c = Math.cos(a) * h, s = Math.sin(a) * h, x = TX[j], y = TY[j];
        ctx.moveTo(x + c - s, y + s + c);
        ctx.lineTo(x - c - s, y - s + c);
        ctx.lineTo(x - c + s, y - s - c);
        ctx.lineTo(x + c + s, y + s - c);   /* 塗るだけなので閉じなくてよい。closePath() は長いパスで極端に遅い */
      }
      ctx.fill();
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  var down = false, pid = null, hold = null, trail = null, lastP = null;
  function userCount() {
    var n = 0, oldest = -1;
    for (var i = 0; i < guides.length; i++) if (guides[i].user) { n++; if (oldest < 0) oldest = i; }
    if (n > 10 && oldest >= 0) guides.splice(oldest, 1);
  }
  canvas.addEventListener('pointerdown', function (e) {
    down = true; pid = e.pointerId;
    var x = e.clientX, y = e.clientY;
    /* 指のまわりはすぐに指を囲む輪の列になる */
    hold = { type: 0, user: true, held: true, w: 1, x: x, y: y, r: 0, off: -S * 4.5, Rmax: S * 9, glow: 1, t: 0 };
    guides.push(hold);
    trail = null; lastP = { x: x, y: y };
    userCount();
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!down || e.pointerId !== pid) return;
    var x = e.clientX, y = e.clientY;
    if (Math.hypot(x - lastP.x, y - lastP.y) < S * 0.7) return;
    if (!trail || trail.pts.length > 160) {
      if (hold && hold.held && !trail) { hold.held = false; }
      var st = trail ? [trail.pts[trail.pts.length - 2], trail.pts[trail.pts.length - 1]] : [lastP.x, lastP.y];
      if (trail) trail.held = false;
      trail = { type: 1, user: true, held: true, w: 1, off: -S * 1.5, glow: 1, t: 0, pts: st };
      guides.push(trail);
      userCount();
    }
    trail.pts.push(x, y);
    polyBox(trail);
    lastP = { x: x, y: y };
    SFX.play('move', 140);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    down = false; pid = null;
    if (hold) hold.held = false;
    if (trail) trail.held = false;
    hold = null; trail = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-size').addEventListener('change', function () { sizeK = this.value / 100; alloc(); SFX.play('click'); });
  document.getElementById('k-drift').addEventListener('input', function () { drift = this.value / 100; });
  document.querySelectorAll('[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-mode]').forEach(function (o) { o.classList.toggle('active', o === b); });
      mode = b.dataset.mode;
      var keep = guides.filter(function (g) { return !g.base; });
      baseGuides();
      guides = guides.concat(keep);
      SFX.play('toggle');
    });
  });
  /* 共有リンクから開いたとき、復元された値を拾う */
  (function () {
    var s0 = document.getElementById('k-size').value / 100;
    drift = document.getElementById('k-drift').value / 100;
    var act = document.querySelector('[data-mode].active');
    var m0 = act ? act.dataset.mode : 'rings';
    if (s0 !== sizeK || m0 !== mode) { sizeK = s0; mode = m0; alloc(); }
  })();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    updateGuides(dt);
    rebuild();
    relax(dt);
    compact();
    rebuild();
    /* すき間に石を置いていく（1 フレームに置く数は少しだけ） */
    var placed = 0, tries = Math.min(600, Math.ceil(W * H / (S * S) * 0.08));
    for (var t = 0; t < tries && placed < 24; t++) {
      if (trySpawn(Math.random() * (W + S) - S * 0.5, Math.random() * (H + S) - S * 0.5, 0)) placed++;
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
